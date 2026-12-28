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
  ContactRetrievalError,
  ContactSearchError,
  FileOperationError,
  GooglePeopleApiError,
} from './errors';
import { Settings } from './settings';

const settings = new Settings();

const UPDATE_FIELDS =
  'names,emailAddresses,phoneNumbers,urls,organizations,userDefined';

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
 * 1. Cleans up the trigger of the previous batch
 * 2. Resets properties if requested, then turns RESET off
 * 3. Gets the last run timestamp
 * 4. Resumes the unfinished listing, or lists files modified since the last pass
 * 5. Processes files in batches
 * 6. Schedules the next run if there are more files
 *
 * @throws {Error} If any critical operation fails
 */
function main(): void {
  try {
    const properties: GoogleAppsScript.Properties.Properties =
      PropertiesService.getUserProperties();

    cleanupExistingTrigger(properties);

    if (settings.getBoolean('RESET')) {
      properties.deleteAllProperties();
      settings.setSetting('RESET', 'No');
      Log.info('Properties reset.');
    }

    const lastRunDate = properties.getProperty('lastRunDate');
    const lastRunTimestamp = lastRunDate ? new Date(lastRunDate).getTime() : 0;

    const folerId = settings.get('FOLDER');
    if (!folerId) {
      throw new Error(
        'FOLDER property is not set or is invalid. Please set it in the Settings sheet.'
      );
    }

    const folder = DriveApp.getFolderById(folerId);

    let files = resumeListing(properties);
    if (!files) {
      properties.setProperty('passStartDate', new Date().toISOString());
      const lastDate = new Date(lastRunTimestamp).toISOString().split('T')[0];
      const query = `modifiedDate > '${lastDate}'`;
      files = folder.searchFiles(query);
    }

    processFiles(files, properties, lastRunTimestamp);
  } catch (error: any) {
    Log.error(`Error in main execution: ${error.message}`);
    throw error;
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
 * Processes a batch of files from the file iterator.
 *
 * For each file:
 * 1. Updates the continuation token
 * 2. Creates or updates the contact in Google Contacts
 * 3. Continues to the next file if there's an error
 *
 * @param files - The file iterator
 * @param properties - The user properties service
 * @param lastRunTimestamp - The timestamp of the last run
 */
function processFiles(
  files: GoogleAppsScript.Drive.FileIterator,
  properties: GoogleAppsScript.Properties.Properties,
  lastRunTimestamp: number
): void {
  let count = 0;
  const batchSize = settings.getNumber('BATCH_SIZE') || 20;
  while (files.hasNext() && count < batchSize) {
    try {
      properties.setProperty('lastToken', files.getContinuationToken());
      const file = files.next();
      const o = new Obsidian.Contact(file);
      Log.info(`Processing file: ${file.getName()}`);
      const g = findGoogleContact(o);
      if (g) {
        merge(o, g);
      } else {
        createGoogleContact(o);
      }
      count++;
    } catch (error: any) {
      if (error instanceof FileOperationError) {
        Log.error(`File operation failed: ${error.message}`);
      } else if (error instanceof GooglePeopleApiError) {
        Log.error(`Google People API error: ${error.message}`);
      } else {
        Log.error(`Unexpected error: ${error.message}`);
      }
      // Continue with next file instead of failing completely
    }
  }
  Log.info(`Processed ${count} files`);

  if (!files.hasNext()) {
    const passStartDate = properties.getProperty('passStartDate');
    if (passStartDate) properties.setProperty('lastRunDate', passStartDate);
    properties.deleteProperty('passStartDate');
    properties.deleteProperty('lastToken');
  } else {
    properties.setProperty('lastToken', files.getContinuationToken());
    scheduleNextRun(properties);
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
    names: [{ givenName: o.name }],
    emailAddresses: o.emails?.map(email => ({ value: email })),
    phoneNumbers: o.phone?.map(phone => ({ value: phone })),
    organizations: [
      {
        name: o.company?.join(', '),
        title: o.role,
        department: o.team,
        current: true,
      },
    ],
    urls: o.linkedin ? [{ type: 'linkedin', value: o.linkedin }] : [],
    userDefined: o.manager ? [{ key: 'manager', value: o.manager }] : [],
  };

  try {
    const response = peopleService?.createContact(contact);
    o.id = response?.resourceName;
    o.update();
    o.save();
    Log.debug(settings, 'Google Contact created: ' + response?.resourceName);
  } catch (error: any) {
    const statusCode = error.statusCode || 500;
    throw new ContactCreationError(
      `Failed to create contact for ${o.name}: ${error.message}`,
      statusCode
    );
  }
}

/**
 * Merges an Obsidian contact with a Google Contact, and saves both.
 *
 * The merge strategy:
 * 1. Always uses the Obsidian name
 * 2. Combines the emails and phones of both sides
 * 3. Fills the other fields on the side where they are missing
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
  mergeName(o, g);
  mergeLinkedIn(o, g);
  mergeManager(o, g);
  mergeCompany(o, g);
  mergeEmails(o, g);
  mergePhones(o, g);

  if (JSON.stringify(g) !== before) updateGoogleContact(g);

  o.id = g.resourceName;
  o.update();
  o.save();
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
      error.statusCode || 500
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
  const gLinkedin = g.urls?.find(u => u.type === 'linkedin');
  if (o.linkedin && !gLinkedin) {
    g.urls = g.urls || [];
    g.urls.push({ type: 'linkedin', value: o.linkedin });
  } else if (gLinkedin && !o.linkedin) {
    o.linkedin = gLinkedin.value;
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
  const gManager = g.userDefined?.find(field => field.key === 'manager');
  if (o.manager && !gManager) {
    g.userDefined = g.userDefined || [];
    g.userDefined.push({ key: 'manager', value: o.manager });
  } else if (gManager && !o.manager) {
    o.manager = gManager.value;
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
    if (gCompany.name && !o.company?.length) {
      o.company = gCompany.name.split(', ');
    }
    if (o.company?.length && !gCompany.name) {
      gCompany.name = o.company.join(', ');
    }
    if (!o.role && gCompany.title) {
      o.role = gCompany.title;
    }
    if (o.role && !gCompany.title) {
      gCompany.title = o.role;
    }
    if (!o.team && gCompany.department) {
      o.team = gCompany.department;
    }
    if (o.team && !gCompany.department) {
      gCompany.department = o.team;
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
 * then by name if only one contact has it.
 *
 * @param o - The Obsidian contact
 * @returns The found Google Contact or null if not found
 * @throws {ContactRetrievalError} If the lookup fails, or the stored ID is somebody else's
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
    entry => entry.value?.toLowerCase() === email.toLowerCase()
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
  throw new ContactRetrievalError(
    `${o.name} is linked to ${g.resourceName}, which belongs to ${googleName}. Clear gcontact_id in the note if this is wrong.`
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
  try {
    const file = DriveApp.getFileById(fileId);
    if (!file) {
      throw new Error(`File with ID ${fileId} not found`);
    }

    Log.info(`Processing single file: ${file.getName()}`);
    const o = new Obsidian.Contact(file);
    const g = findGoogleContact(o);

    if (g) {
      merge(o, g);
    } else {
      createGoogleContact(o);
    }

    Log.info(`Successfully processed contact: ${o.name}`);
  } catch (error: any) {
    if (error instanceof FileOperationError) {
      Log.error(`File operation failed: ${error.message}`);
    } else if (error instanceof GooglePeopleApiError) {
      Log.error(`Google People API error: ${error.message}`);
    } else {
      Log.error(`Unexpected error: ${error.message}`);
    }
    throw error;
  }
}

if (typeof module !== 'undefined') {
  module.exports = { main, processSingleContact };
}
