/**
 * Copyright 2023 Google LLC
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *       http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */
import { Obsidian } from './obsidian';
import { Log } from './logger';
import {
  ContactCreationError,
  ContactParsingError,
  ContactRetrievalError,
  ContactSearchError,
  GooglePeopleApiError,
} from './errors';
import { Settings } from './settings';

const settings = new Settings();

const UPDATE_FIELDS =
  'names,emailAddresses,phoneNumbers,urls,organizations,userDefined';

const LOCK_WAIT_MS = 30 * 1000;

// Google limits a property to 9 KB, about 250 file IDs.
const MAX_FAILED_NOTES = 200;

let searchIsWarm = false;

function onOpen(): void {
  settings.init();

  const ui = SpreadsheetApp.getUi();
  ui.createMenu('Contact Sync')
    .addItem('Process Single Contact', 'showProcessSingleContactDialog')
    .addToUi();
}

/**
 * Shows a dialog to process a single contact by file ID.
 * This function is called from the spreadsheet menu.
 */
function showProcessSingleContactDialog(): void {
  const ui = SpreadsheetApp.getUi();
  const response = ui.prompt(
    'Process Single Contact',
    'Enter the file ID of the contact to process:',
    ui.ButtonSet.OK_CANCEL
  );

  if (response.getSelectedButton() === ui.Button.OK) {
    const fileId = response.getResponseText().trim();
    if (fileId) {
      try {
        processSingleContact(fileId);
        ui.alert('Success', 'Contact processed successfully!', ui.ButtonSet.OK);
      } catch (error: any) {
        ui.alert(
          'Error',
          `Failed to process contact: ${error.message}`,
          ui.ButtonSet.OK
        );
      }
    } else {
      ui.alert('Error', 'Please enter a valid file ID', ui.ButtonSet.OK);
    }
  }
}

/**
 * Main entry point for the application.
 * Processes Obsidian contact files and synchronizes them with Google Contacts.
 *
 * The function:
 * 1. Replaces the trigger of the previous batch by one for the next batch
 * 2. Resets properties if requested, then turns RESET off
 * 3. Resumes the unfinished listing, or starts a pass: the notes that failed
 *    in the last one, then the files modified since
 * 4. Processes one batch
 * 5. Removes the trigger if the pass is finished
 *
 * @throws {Error} If any critical operation fails
 */
function main(): void {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(LOCK_WAIT_MS)) {
    Log.info('Another sync is running. Skipping this run.');
    return;
  }
  try {
    const properties: GoogleAppsScript.Properties.Properties =
      PropertiesService.getUserProperties();

    cleanupExistingTrigger(properties);

    if (settings.getBoolean('RESET')) {
      properties.deleteAllProperties();
      settings.setSetting('RESET', 'No');
      Log.info('Properties reset.');
    }

    const folderId = settings.get('FOLDER');
    if (!folderId) {
      throw new Error(
        'FOLDER property is not set or is invalid. Please set it in the Settings sheet.'
      );
    }

    // Scheduled before the work, so a crash or a timeout does not end the pass.
    scheduleNextRun(properties);

    let files = resumeListing(properties);
    let retries: string[] = [];
    if (!files) {
      properties.setProperty('passStartDate', new Date().toISOString());
      retries = readFailedNotes(properties);
      const lastRunDate = properties.getProperty('lastRunDate');
      // A whole day, because Drive can receive a note long after it was edited.
      const lastDate = new Date(lastRunDate || 0).toISOString().split('T')[0];
      files = DriveApp.getFolderById(folderId).searchFiles(
        `modifiedDate > '${lastDate}'`
      );
    }

    processFiles(files, retries, properties);
  } catch (error: any) {
    Log.error(`Error in main execution: ${error.message}`);
    throw error;
  } finally {
    lock.releaseLock();
  }
}

/**
 * Continues the listing an earlier run left unfinished.
 *
 * @param properties - The user properties service
 * @returns The file iterator, or null if there is none or Google no longer accepts it
 */
function resumeListing(
  properties: GoogleAppsScript.Properties.Properties
): GoogleAppsScript.Drive.FileIterator | null {
  const lastToken = properties.getProperty('lastToken');
  if (!lastToken) return null;
  try {
    const files = DriveApp.continueFileIterator(lastToken);
    // An expired token is only rejected on first use.
    files.hasNext();
    return files;
  } catch (error: any) {
    Log.info(`Saved position rejected: ${error.message}. Listing files again.`);
    properties.deleteProperty('lastToken');
    return null;
  }
}

/**
 * Cleans up any existing trigger for the main function.
 *
 * @param properties - The user properties service
 */
function cleanupExistingTrigger(
  properties: GoogleAppsScript.Properties.Properties
): void {
  const lastTrigger = properties.getProperty('last_triggerId');
  if (lastTrigger) {
    ScriptApp.getProjectTriggers().forEach(trigger => {
      if (trigger.getUniqueId() === lastTrigger) {
        ScriptApp.deleteTrigger(trigger);
      }
    });
    properties.deleteProperty('last_triggerId');
  }
}

/**
 * Processes one batch: first the notes to retry, then the listed files.
 *
 * A note that fails does not stop the batch. Google refusing requests does, and
 * the next run starts again from the refused note.
 *
 * @param files - The file iterator
 * @param retries - The IDs of the notes that failed in an earlier pass
 * @param properties - The user properties service
 */
function processFiles(
  files: GoogleAppsScript.Drive.FileIterator,
  retries: string[],
  properties: GoogleAppsScript.Properties.Properties
): void {
  const batchSize = settings.getNumber('BATCH_SIZE') || 20;
  let count = 0;
  let isRefused = false;

  for (const fileId of retries.slice(0, batchSize)) {
    isRefused = !trySync(
      fileId,
      () => DriveApp.getFileById(fileId),
      properties
    );
    if (isRefused) break;
    count++;
  }
  while (!isRefused && count < batchSize && files.hasNext()) {
    properties.setProperty('lastToken', files.getContinuationToken());
    const file = files.next();
    isRefused = !trySync(file.getId(), () => file, properties);
    if (!isRefused) count++;
  }
  Log.info(`Processed ${count} files`);

  if (isRefused) {
    Log.info('Google refuses requests for now. Resuming in the next run.');
  } else if (files.hasNext()) {
    properties.setProperty('lastToken', files.getContinuationToken());
  } else {
    finishPass(properties);
    return;
  }
  cleanupExistingTrigger(properties);
  scheduleNextRun(properties);
}

function finishPass(properties: GoogleAppsScript.Properties.Properties): void {
  const passStartDate = properties.getProperty('passStartDate');
  if (readFailedNotes(properties).length >= MAX_FAILED_NOTES) {
    Log.error(
      `At least ${MAX_FAILED_NOTES} notes failed. The next pass goes through the same period again.`
    );
  } else if (passStartDate) {
    properties.setProperty('lastRunDate', passStartDate);
  }
  properties.deleteProperty('passStartDate');
  properties.deleteProperty('lastToken');
  cleanupExistingTrigger(properties);
}

/**
 * Syncs a note, and remembers it for the next pass if it fails for a reason
 * that editing the note would not solve.
 *
 * @returns False if Google refuses requests, whatever the note
 */
function trySync(
  fileId: string,
  openFile: () => GoogleAppsScript.Drive.File,
  properties: GoogleAppsScript.Properties.Properties
): boolean {
  let shouldRetry = false;
  try {
    const file = openFile();
    if (!file.isTrashed()) syncFile(file);
  } catch (error: any) {
    Log.error(error.message);
    if (isRefusal(error)) return false;
    shouldRetry =
      !(error instanceof ContactParsingError) &&
      !/No item with the given ID/i.test(error.message);
  }
  setFailed(properties, fileId, shouldRetry);
  return true;
}

function isRefusal(error: any): boolean {
  if (error instanceof ContactParsingError) return false;
  return (
    [429, 503].includes(error.statusCode) ||
    /quota|rate limit|too many|unavailable/i.test(error.message)
  );
}

function readFailedNotes(
  properties: GoogleAppsScript.Properties.Properties
): string[] {
  return JSON.parse(properties.getProperty('failedNotes') || '[]');
}

function setFailed(
  properties: GoogleAppsScript.Properties.Properties,
  fileId: string,
  hasFailed: boolean
): void {
  const before = readFailedNotes(properties);
  const after = before.filter(id => id !== fileId);
  if (hasFailed && after.length < MAX_FAILED_NOTES) after.push(fileId);
  if (after.join() === before.join()) return;
  if (after.length > 0) {
    properties.setProperty('failedNotes', JSON.stringify(after));
  } else {
    properties.deleteProperty('failedNotes');
  }
}

function syncFile(file: GoogleAppsScript.Drive.File): void {
  Log.info(`Processing file: ${file.getName()}`);
  const o = new Obsidian.Contact(file);
  const g = findGoogleContact(o);
  if (g) {
    merge(o, g);
  } else {
    createGoogleContact(o);
  }
}

/**
 * Schedules the next run of the main function.
 *
 * @param properties - The user properties service
 */
function scheduleNextRun(
  properties: GoogleAppsScript.Properties.Properties
): void {
  const delayMs = settings.getNumber('TRIGGER_DELAY_MS') || 10 * 60 * 1000;
  const trigger = ScriptApp.newTrigger('main')
    .timeBased()
    .after(delayMs)
    .create();

  properties.setProperty('last_triggerId', trigger.getUniqueId());
  Log.info(`Scheduled next run in ${delayMs}ms`);
}

/**
 * Creates a new contact in Google Contacts.
 *
 * @param o - The Obsidian contact to create
 * @throws {ContactCreationError} If the contact creation fails
 */
function createGoogleContact(o: Obsidian.Contact): void {
  const peopleService = People.People;
  if (!peopleService) {
    throw new Error('People service is not available');
  }
  const groupMember = People.newContactGroupMembership();
  groupMember.contactGroupId = 'contactGroups/myContacts';
  const membership = People.newMembership();
  membership.contactGroupMembership = groupMember;
  const contact: GoogleAppsScript.People.Schema.Person = {
    memberships: [membership],
  };
  mergeFields(o, contact);

  try {
    o.id = peopleService.createContact(contact).resourceName;
  } catch (error: any) {
    throw new ContactCreationError(
      `Failed to create contact for ${o.name}: ${error.message}`,
      error.details?.code
    );
  }
  Log.debug(settings, 'Google Contact created: ' + o.id);
  o.update();
  o.save();
}

/**
 * Merges an Obsidian contact with a Google Contact, and saves both.
 *
 * The merge strategy:
 * 1. Always uses the Obsidian name
 * 2. Combines the emails and phones of both sides
 * 3. Uses the Obsidian value of the other fields, or Google's if the note has none
 *
 * Google is updated first, so a failed update leaves the note as it was.
 *
 * @param o - The Obsidian contact
 * @param g - The Google Contact
 * @throws {GooglePeopleApiError} If the Google Contact cannot be updated
 */
function merge(
  o: Obsidian.Contact,
  g: GoogleAppsScript.People.Schema.Person
): void {
  const before = JSON.stringify(g);
  mergeFields(o, g);

  if (JSON.stringify(g) !== before) updateGoogleContact(g);

  o.id = g.resourceName;
  o.update();
  o.save();
}

function mergeFields(
  o: Obsidian.Contact,
  g: GoogleAppsScript.People.Schema.Person
): void {
  mergeName(o, g);
  mergeLinkedIn(o, g);
  mergeManager(o, g);
  mergeCompany(o, g);
  mergeEmails(o, g);
  mergePhones(o, g);
}

function updateGoogleContact(g: GoogleAppsScript.People.Schema.Person): void {
  try {
    People.People!.updateContact(g, g.resourceName!, {
      updatePersonFields: UPDATE_FIELDS,
    });
    Log.debug(settings, 'Google Contact updated: ' + g.resourceName);
  } catch (error: any) {
    throw new GooglePeopleApiError(
      `Failed to update contact ${g.resourceName}: ${error.message}`,
      'updateContact',
      error.details?.code
    );
  }
}

/**
 * Merges the name from the Obsidian contact to the Google Contact.
 *
 * @param o - The Obsidian contact
 * @param g - The Google Contact
 */
function mergeName(
  o: Obsidian.Contact,
  g: GoogleAppsScript.People.Schema.Person
): void {
  if (!isSameName(g.names?.[0]?.displayName, o.name)) {
    g.names = [{ givenName: o.name }];
  }
}

function isSameName(a: string | undefined, b: string | undefined): boolean {
  const normalize = (name = '') =>
    name
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/\s+/g, ' ')
      .trim()
      .toLowerCase();
  return normalize(a) === normalize(b);
}

/**
 * Merges the LinkedIn URL between the Obsidian contact and Google Contact.
 *
 * @param o - The Obsidian contact
 * @param g - The Google Contact
 */
function mergeLinkedIn(
  o: Obsidian.Contact,
  g: GoogleAppsScript.People.Schema.Person
): void {
  const gLinkedin = g.urls?.find(u => u.type?.toLowerCase() === 'linkedin');
  if (!o.linkedin) {
    if (gLinkedin) o.linkedin = gLinkedin.value;
  } else if (gLinkedin) {
    gLinkedin.value = o.linkedin;
  } else {
    g.urls = [...(g.urls || []), { type: 'linkedin', value: o.linkedin }];
  }
}

/**
 * Merges the manager information between the Obsidian contact and Google Contact.
 *
 * @param o - The Obsidian contact
 * @param g - The Google Contact
 */
function mergeManager(
  o: Obsidian.Contact,
  g: GoogleAppsScript.People.Schema.Person
): void {
  const gManager = g.userDefined?.find(
    field => field.key?.toLowerCase() === 'manager'
  );
  if (!o.manager) {
    if (gManager) o.manager = gManager.value;
  } else if (gManager) {
    gManager.value = o.manager;
  } else {
    g.userDefined = [
      ...(g.userDefined || []),
      { key: 'manager', value: o.manager },
    ];
  }
}

/**
 * Merges the company information between the Obsidian contact and Google Contact.
 *
 * @param o - The Obsidian contact
 * @param g - The Google Contact
 */
function mergeCompany(
  o: Obsidian.Contact,
  g: GoogleAppsScript.People.Schema.Person
): void {
  const gCompany =
    g.organizations?.find(org => org.current) ?? g.organizations?.[0];
  if ((o.company?.length || o.role || o.team) && !gCompany) {
    g.organizations = g.organizations || [];
    g.organizations.push({
      name: o.company?.join(', '),
      title: o.role,
      department: o.team,
      current: true,
    });
  } else if (gCompany) {
    if (o.company?.length) {
      gCompany.name = o.company.join(', ');
    } else if (gCompany.name) {
      o.company = [gCompany.name];
    }
    if (o.role) {
      gCompany.title = o.role;
    } else if (gCompany.title) {
      o.role = gCompany.title;
    }
    if (o.team) {
      gCompany.department = o.team;
    } else if (gCompany.department) {
      o.team = gCompany.department;
    }
  }
}

/**
 * Combines the email addresses of both sides.
 *
 * @param o - The Obsidian contact
 * @param g - The Google Contact
 */
function mergeEmails(
  o: Obsidian.Contact,
  g: GoogleAppsScript.People.Schema.Person
): void {
  repairGoogleEmails(g);
  const missing = findMissing(o.emails, g.emailAddresses, email =>
    email.trim().toLowerCase()
  );
  if (missing.inGoogle.length > 0) {
    g.emailAddresses = [
      ...(g.emailAddresses || []),
      ...missing.inGoogle.map(value => ({ value })),
    ];
  }
  if (missing.inNote.length > 0) {
    o.emails = [...(o.emails || []), ...missing.inNote];
  }
}

/**
 * Repairs addresses an older version saved as "a@x.commailto:a@x.com", so they
 * are not taken for another address of the person.
 */
function repairGoogleEmails(g: GoogleAppsScript.People.Schema.Person): void {
  const entries = g.emailAddresses || [];
  if (!entries.some(entry => entry.value?.includes('mailto:'))) return;
  const seen = new Set<string>();
  g.emailAddresses = entries
    .map(entry =>
      entry.value?.includes('mailto:')
        ? { ...entry, value: Obsidian.extractEmail(entry.value) }
        : entry
    )
    .filter(entry => {
      const key = entry.value?.trim().toLowerCase();
      if (!key || seen.has(key)) return false;
      seen.add(key);
      return true;
    });
}

/**
 * Combines the phone numbers of both sides.
 *
 * @param o - The Obsidian contact
 * @param g - The Google Contact
 */
function mergePhones(
  o: Obsidian.Contact,
  g: GoogleAppsScript.People.Schema.Person
): void {
  // The last 9 digits are the same in 06 39 98 44 67 and +33 6 39 98 44 67.
  const missing = findMissing(o.phone, g.phoneNumbers, phone =>
    phone.replace(/\D/g, '').slice(-9)
  );
  if (missing.inGoogle.length > 0) {
    g.phoneNumbers = [
      ...(g.phoneNumbers || []),
      ...missing.inGoogle.map(value => ({ value })),
    ];
  }
  if (missing.inNote.length > 0) {
    o.phone = [...(o.phone || []), ...missing.inNote];
  }
}

function findMissing(
  noteValues: string[] = [],
  googleEntries: { value?: string }[] = [],
  toKey: (value: string) => string
): { inGoogle: string[]; inNote: string[] } {
  const googleValues = googleEntries.flatMap(entry => entry.value || []);
  const missingFrom = (known: string[], values: string[]) => {
    const seen = new Set(known.map(toKey));
    return values.filter(value => {
      const key = toKey(value);
      if (!key || seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  };
  return {
    inGoogle: missingFrom(googleValues, noteValues),
    inNote: missingFrom(noteValues, googleValues),
  };
}

/**
 * Finds the Google Contact of a note by its stored ID, then by exact email,
 * then by name if only one contact has it. An email belongs to one person, so it
 * is enough even when the names differ.
 *
 * @param o - The Obsidian contact
 * @returns The found Google Contact or null if not found
 * @throws {ContactRetrievalError} If the lookup fails
 * @throws {ContactParsingError} If the stored ID is somebody else's
 * @throws {ContactSearchError} If the search fails
 */
function findGoogleContact(
  o: Obsidian.Contact
): GoogleAppsScript.People.Schema.Person | null {
  if (o.id) {
    const contact = getGoogleContact(
      o.id.startsWith('people/') ? o.id : `people/${o.id}`
    );
    if (contact) {
      assertSamePerson(o, contact);
      return contact;
    }
    Log.info(`Stale contact ID ${o.id}. Falling back to email/name search.`);
  }

  const email = o.emails?.[0];
  if (email) {
    const matches = searchGoogleContacts(email).filter(person =>
      hasEmail(person, email)
    );
    const match =
      matches.find(person =>
        isSameName(person.names?.[0]?.displayName, o.name)
      ) ?? matches[0];
    if (match) return getGoogleContact(match.resourceName!);
  }

  const namesakes = searchGoogleContacts(o.name).filter(person =>
    isSameName(person.names?.[0]?.displayName, o.name)
  );
  return namesakes.length === 1
    ? getGoogleContact(namesakes[0].resourceName!)
    : null;
}

function hasEmail(
  person: GoogleAppsScript.People.Schema.Person,
  email: string
): boolean {
  return !!person.emailAddresses?.some(
    entry =>
      Obsidian.extractEmail(entry.value ?? '').toLowerCase() ===
      email.toLowerCase()
  );
}

/**
 * Stops the sync of a note whose stored ID points to another person: merging
 * would mix the emails and phones of the two.
 */
function assertSamePerson(
  o: Obsidian.Contact,
  g: GoogleAppsScript.People.Schema.Person
): void {
  const googleName = g.names?.[0]?.displayName;
  if (!googleName || isSameName(googleName, o.name)) return;
  if (o.emails?.some(email => hasEmail(g, email))) return;
  throw new ContactParsingError(
    `The note is linked to ${g.resourceName}, which belongs to ${googleName}. Clear gcontact_id in the note if this is wrong.`,
    o.name
  );
}

/**
 * Gets the contact data of a person, without the profile data Google adds to it.
 *
 * @returns The contact, or null if the name is malformed or no longer exists
 */
function getGoogleContact(
  resourceName: string
): GoogleAppsScript.People.Schema.Person | null {
  try {
    return People.People!.get(resourceName, {
      personFields: `${UPDATE_FIELDS},metadata`,
      sources: ['READ_SOURCE_TYPE_CONTACT'],
    });
  } catch (error: any) {
    if (
      [400, 404].includes(error.details?.code) ||
      /not found|invalid/i.test(error.message)
    ) {
      return null;
    }
    throw new ContactRetrievalError(
      `Failed to get contact ${resourceName}: ${error.message}`,
      error.details?.code
    );
  }
}

function searchGoogleContacts(
  query: string
): GoogleAppsScript.People.Schema.Person[] {
  const search = (text: string) =>
    People.People!.searchContacts({
      query: text,
      pageSize: 30,
      readMask: 'names,emailAddresses',
    });
  try {
    if (!searchIsWarm) {
      // Google asks for an empty search first, to refresh its search cache.
      search('');
      Utilities.sleep(3000);
      searchIsWarm = true;
    }
    return (search(query).results || []).flatMap(result => result.person || []);
  } catch (error: any) {
    throw new ContactSearchError(
      `Failed to search contact ${query}: ${error.message}`,
      error.details?.code
    );
  }
}

/**
 * Processes a single contact file by its ID.
 * This function is useful for testing or manual processing of specific contacts.
 *
 * @param fileId - The ID of the file to process
 * @throws {Error} If the file cannot be found or processed
 */
function processSingleContact(fileId: string): void {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(LOCK_WAIT_MS)) {
    throw new Error('A sync is already running. Try again in a few minutes.');
  }
  try {
    syncFile(DriveApp.getFileById(fileId));
  } catch (error: any) {
    Log.error(error.message);
    throw error;
  } finally {
    lock.releaseLock();
  }
}

if (typeof module !== 'undefined') {
  module.exports = { main, processSingleContact };
}
