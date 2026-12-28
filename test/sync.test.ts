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

describe('finding the Google contact', () => {
  it.each(['people/c1', 'c1'])('accepts the ID %s', id => {
    contacts = [person('c1', 'Ann')];
    syncOne(`---\ngcontact_id: ${id}\n---\n# Ann\n`);
    expect(calls).toEqual(['get people/c1']);
  });

  it('warms up the search once, before the first real query', () => {
    notes = [new FakeNote('# Ann\nEmail:: a@x.y\n'), new FakeNote('# Bob\n')];
    loadSync().main();
    expect(calls).toEqual([
      'search ',
      'sleep',
      'search a@x.y',
      'search Ann',
      'create Ann',
      'search Bob',
      'create Bob',
    ]);
  });

  it('ignores prefix matches on another address', () => {
    contacts = [person('zed', 'Zed', 'bob@x.y.com')];
    expect(syncOne('# Bob\nEmail:: bob@x.y\n')).toContain('people/new1');
  });

  it('matches the address regardless of case', () => {
    contacts = [person('zed', 'Zed', 'z@x.y'), person('bob', 'Bob', 'Bob@X.y')];
    expect(syncOne('# Bob\nEmail:: bob@x.y\n')).toContain('people/bob');
  });

  it('falls back to a name only when it is unique', () => {
    contacts = [person('b1', 'Bob')];
    expect(syncOne('# Bob\n')).toContain('people/b1');
    contacts = [person('b1', 'Bob'), person('b2', 'Bob')];
    expect(syncOne('# Bob\n')).toContain('people/new2');
  });

  it('searches again when the stored ID no longer exists', () => {
    contacts = [person('b1', 'Bob')];
    expect(syncOne('---\ngcontact_id: people/gone\n---\n# Bob\n')).toContain(
      'gcontact_id: people/b1'
    );
  });

  it('searches again when the stored ID is malformed', () => {
    contacts = [person('b1', 'Bob')];
    const get = (global as any).People.People.get;
    (global as any).People.People.get = (name: string) => {
      if (name === 'people/junk') {
        throw new Error('Request contains an invalid argument.');
      }
      return get(name);
    };
    expect(syncOne('---\ngcontact_id: junk\n---\n# Bob\n')).toContain(
      'gcontact_id: people/b1'
    );
  });

  it('does not search or create when the lookup fails for another reason', () => {
    (global as any).People.People.get = () => {
      throw new Error('Quota exceeded');
    };
    expect(() => syncOne('---\ngcontact_id: people/c1\n---\n# Bob\n')).toThrow(
      'Quota exceeded'
    );
    expect(calls).toEqual([]);
  });

  it('refuses a stored ID that belongs to somebody else', () => {
    contacts = [person('zed', 'Zed', 'z@x.y')];
    expect(() =>
      syncOne('---\ngcontact_id: people/zed\n---\n# Bob\nEmail:: b@x.y\n')
    ).toThrow('belongs to Zed');
    expect(updates).toEqual([]);
  });

  it('accepts a renamed contact that shares an address', () => {
    contacts = [person('c1', 'Ann Old', 'a@x.y')];
    syncOne('---\ngcontact_id: people/c1\n---\n# Ann New\nEmail:: a@x.y\n');
    expect(updates[0].person.names).toEqual([{ givenName: 'Ann New' }]);
  });

  it('does not create a second contact after a failed save', () => {
    notes = [new FakeNote('# Ann\n', true)];
    loadSync().main();
    notes[0].failSave = false;
    loadSync().main();
    expect(calls.filter(call => call.startsWith('create'))).toHaveLength(1);
  });
});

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

describe('updating the Google contact', () => {
  const linked = (body: string) =>
    `---\ngcontact_id: people/c1\n---\n# Ann\n${body}`;

  it('combines emails on both sides and keeps Google labels', () => {
    contacts = [person('c1', 'Ann', 'old@x.y')];
    const note = syncOne(linked('Email:: new@x.y, OLD@x.y\n'));
    expect(updates[0].person.emailAddresses).toEqual([
      { value: 'old@x.y', type: 'work' },
      { value: 'new@x.y' },
    ]);
    expect(note).toContain('Email:: new@x.y, OLD@x.y\n');

    contacts = [person('c1', 'Ann', 'google@x.y')];
    expect(syncOne(linked('Email:: note@x.y\n'))).toContain(
      'Email:: note@x.y, google@x.y\n'
    );
  });

  it('treats national and international forms as one phone number', () => {
    contacts = [
      person('c1', 'Ann', undefined, {
        phoneNumbers: [
          { value: '+33 6 39 98 44 67' },
          { value: '+1 555 0100' },
        ],
      }),
    ];
    const note = syncOne(linked('Phone:: 06 39 98 44 67, 01 02 03 04 05\n'));
    expect(updates[0].person.phoneNumbers?.map(p => p.value)).toEqual([
      '+33 6 39 98 44 67',
      '+1 555 0100',
      '01 02 03 04 05',
    ]);
    expect(note).toContain(
      'Phone:: 06 39 98 44 67, 01 02 03 04 05, +1 555 0100\n'
    );
  });

  it('sends the etag and a field mask', () => {
    contacts = [person('c1', 'Ann')];
    syncOne(linked('Role:: CTO\nManager:: [[Zed]]\n'));
    expect(updates[0].name).toBe('people/c1');
    expect(updates[0].person.etag).toBe('etag-c1');
    expect(updates[0].options.updatePersonFields).toBe(
      'names,emailAddresses,phoneNumbers,urls,organizations,userDefined'
    );
    expect(updates[0].person.userDefined).toEqual([
      { key: 'manager', value: 'Zed' },
    ]);
  });

  it('fills an organization that lacks fields instead of adding a second', () => {
    contacts = [
      person('c1', 'Ann', undefined, { organizations: [{ title: 'CEO' }] }),
    ];
    const note = syncOne(linked('Company:: [[Acme]]\nRole::\n'));
    expect(updates[0].person.organizations).toEqual([
      { title: 'CEO', name: 'Acme' },
    ]);
    expect(note).toContain('Role:: CEO');
  });

  it('lets the note win for the other fields and keeps unrelated entries', () => {
    contacts = [
      person('c1', 'Ann', undefined, {
        organizations: [
          { name: 'Old', title: 'Dev', department: 'A', current: true },
        ],
        urls: [
          { type: 'blog', value: 'https://ann.dev' },
          { type: 'linkedin', value: 'https://l.com/old' },
        ],
        userDefined: [
          { key: 'manager', value: 'Zed' },
          { key: 'city', value: 'Rennes' },
        ],
      }),
    ];
    const original = linked(
      'Company:: [[Acme]], [[Beta]]\nRole:: Head of Cloud, Data\nTeam:: [[Core]]\nLinkedin:: https://l.com/new\nManager:: [[Eve]]\n'
    );
    expect(syncOne(original)).toBe(original);
    expect(updates[0].person).toMatchObject({
      organizations: [
        {
          name: 'Acme, Beta',
          title: 'Head of Cloud, Data',
          department: 'Core',
          current: true,
        },
      ],
      urls: [
        { type: 'blog', value: 'https://ann.dev' },
        { type: 'linkedin', value: 'https://l.com/new' },
      ],
      userDefined: [
        { key: 'manager', value: 'Eve' },
        { key: 'city', value: 'Rennes' },
      ],
    });
  });

  it('does not call Google when nothing differs', () => {
    contacts = [person('c1', 'Ann', 'a@x.y')];
    syncOne(linked('Email:: a@x.y\n'));
    expect(updates).toEqual([]);
  });

  it('leaves the note alone when the Google update fails', () => {
    contacts = [person('c1', 'Ann', 'google@x.y')];
    (global as any).People.People.updateContact = () => {
      throw new Error('Quota exceeded');
    };
    const original = linked('Email:: note@x.y\n');
    expect(() => syncOne(original)).toThrow('Quota exceeded');
    expect(notes[0].content).toBe(original);
  });
});
