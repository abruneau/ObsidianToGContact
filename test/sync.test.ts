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
type Person = GoogleAppsScript.People.Schema.Person;

const notFound = () =>
  Object.assign(new Error('Requested entity was not found.'), {
    details: { code: 404 },
  });

class FakeNote {
  constructor(
    public content: string,
    public failSave = false
  ) {}
  getName() {
    return 'note.md';
  }
  getBlob() {
    return { getDataAsString: () => this.content };
  }
  setContent(content: string) {
    if (this.failSave) throw new Error('Drive hiccup');
    this.content = content;
  }
}

let rows: [string, string | number][];
let props: Record<string, string>;
let triggers: string[];
let notes: FakeNote[];
let queries: string[];
let badTokens: string[];
let contacts: Person[];
let calls: string[];
let updates: { person: Person; name: string; options: any }[];

const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value));

const iterate = (start: number) => {
  let i = start;
  return {
    hasNext: () => i < notes.length,
    next: () => notes[i++],
    getContinuationToken: () => String(i),
  };
};

function installGoogleMocks() {
  const sheet = {
    getDataRange: () => ({ getValues: () => rows }),
    getRange: (row: number) => ({
      setValue: (value: string) => (rows[row - 1][1] = value),
    }),
  };
  Object.assign(global, {
    Logger: { log: () => {} },
    Utilities: { sleep: () => calls.push('sleep') },
    SpreadsheetApp: {
      getActiveSpreadsheet: () => ({ getSheetByName: () => sheet }),
    },
    PropertiesService: {
      getUserProperties: () => ({
        getProperty: (key: string) => props[key] ?? null,
        setProperty: (key: string, value: string) => (props[key] = value),
        deleteProperty: (key: string) => delete props[key],
        deleteAllProperties: () => (props = {}),
      }),
    },
    ScriptApp: {
      getProjectTriggers: () => triggers.map(id => ({ getUniqueId: () => id })),
      deleteTrigger: (trigger: { getUniqueId: () => string }) =>
        (triggers = triggers.filter(id => id !== trigger.getUniqueId())),
      newTrigger: () => ({
        timeBased: () => ({
          after: () => ({
            create: () => {
              const id = `trigger${Math.random()}`;
              triggers.push(id);
              return { getUniqueId: () => id };
            },
          }),
        }),
      }),
    },
    DriveApp: {
      getFileById: () => notes[0],
      getFolderById: () => ({
        searchFiles: (query: string) => {
          queries.push(query);
          return iterate(0);
        },
      }),
      continueFileIterator: (token: string) =>
        badTokens.includes(token)
          ? {
              hasNext: () => {
                throw new Error('Invalid argument: pageSelection.token');
              },
            }
          : iterate(Number(token)),
    },
    People: {
      newContactGroupMembership: () => ({}),
      newMembership: () => ({}),
      People: {
        get: (name: string) => {
          calls.push(`get ${name}`);
          const found = contacts.find(c => c.resourceName === name);
          if (!found) throw notFound();
          return clone(found);
        },
        searchContacts: ({ query }: { query: string }) => {
          calls.push(`search ${query}`);
          return {
            results: contacts.map(person => ({ person: clone(person) })),
          };
        },
        createContact: (person: Person) => {
          const resourceName = `people/new${contacts.length}`;
          calls.push(`create ${person.names?.[0].givenName}`);
          contacts.push({
            ...person,
            resourceName,
            names: [{ displayName: person.names?.[0].givenName }],
          });
          return { resourceName };
        },
        updateContact: (person: Person, name: string, options: any) => {
          updates.push({ person: clone(person), name, options });
          return person;
        },
      },
    },
  });
}

function loadSync() {
  let sync: any;
  jest.isolateModules(() => {
    sync = require('../src/index');
  });
  return sync;
}

const syncOne = (content: string) => {
  notes = [new FakeNote(content)];
  loadSync().processSingleContact('file');
  return notes[0].content;
};

const person = (
  id: string,
  displayName: string,
  email?: string,
  extra: Person = {}
): Person => ({
  resourceName: `people/${id}`,
  etag: `etag-${id}`,
  names: [{ displayName }],
  emailAddresses: email ? [{ value: email, type: 'work' }] : undefined,
  ...extra,
});

beforeEach(() => {
  jest.spyOn(console, 'log').mockImplementation(() => {});
  jest.spyOn(console, 'error').mockImplementation(() => {});
  rows = [
    ['Setting', 'Value'],
    ['FOLDER', 'folder'],
    ['BATCH_SIZE', 2],
  ];
  props = {};
  triggers = [];
  notes = [];
  queries = [];
  badTokens = [];
  contacts = [];
  calls = [];
  updates = [];
  installGoogleMocks();
});

afterEach(() => jest.restoreAllMocks());

describe('resuming and resetting', () => {
  const five = () => [1, 2, 3, 4, 5].map(i => new FakeNote(`# P${i}\n`));

  it('starts a new listing when Google rejects the saved token', () => {
    notes = [new FakeNote('# Ann\n')];
    badTokens = ['stale'];
    props = { lastToken: 'stale', lastRunDate: '2026-05-01T10:00:00.000Z' };
    loadSync().main();
    expect(queries).toEqual(["modifiedDate > '2026-05-01'"]);
    expect(notes[0].content).toContain('people/new0');
    expect(props.lastToken).toBeUndefined();
  });

  it('moves lastRunDate only once the pass is finished, to its start', () => {
    notes = five();
    props = { lastRunDate: '2026-05-01T10:00:00.000Z' };
    loadSync().main();
    expect(props.lastRunDate).toBe('2026-05-01T10:00:00.000Z');
    const startedAt = props.passStartDate;
    loadSync().main();
    loadSync().main();
    expect(props).toEqual({ lastRunDate: startedAt });
    expect(calls.filter(call => call.startsWith('create'))).toHaveLength(5);
    expect(triggers).toEqual([]);
  });

  it('does not repeat the last note of a batch', () => {
    notes = five();
    loadSync().main();
    expect(props.lastToken).toBe('2');
  });

  it('resets once, then turns RESET off and finishes', () => {
    notes = five();
    rows.push(['', ''], ['', ''], ['RESET', 'Yes']);
    props = { last_triggerId: 'old', lastRunDate: '2026-05-01T10:00:00.000Z' };
    triggers = ['old', 'daily'];
    for (let i = 0; i < 3; i++) loadSync().main();
    expect(rows[5]).toEqual(['RESET', 'No']);
    expect(rows[1]).toEqual(['FOLDER', 'folder']);
    expect(queries).toEqual(["modifiedDate > '1970-01-01'"]);
    expect(triggers).toEqual(['daily']);
    expect(props.lastToken).toBeUndefined();
  });
});
