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
  trashed = false;
  constructor(
    public content: string,
    public failSave = false,
    public id = 'file'
  ) {}
  getId() {
    return this.id;
  }
  isTrashed() {
    return this.trashed;
  }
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
let lockIsFree: boolean;
let locksHeld: number;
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
    LockService: {
      getScriptLock: () => ({
        tryLock: () => {
          if (lockIsFree) locksHeld++;
          return lockIsFree;
        },
        releaseLock: () => locksHeld--,
      }),
    },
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
      getFileById: (id: string) => {
        const note = notes.find(n => n.id === id);
        if (!note) throw new Error('No item with the given ID could be found.');
        return note;
      },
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
  lockIsFree = true;
  locksHeld = 0;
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

const creates = () => calls.filter(call => call.startsWith('create'));
const numbered = (count: number) =>
  Array.from(
    { length: count },
    (_, i) => new FakeNote(`# P${i}\n`, false, `f${i}`)
  );
const people = () => (global as any).People.People;
const failSearchFor = (name: string, message: string) => {
  const search = people().searchContacts;
  people().searchContacts = (request: { query: string }) => {
    if (request.query === name) throw new Error(message);
    return search(request);
  };
};
const failedNotes = () => JSON.parse(props.failedNotes ?? '[]');

describe('an email belongs to one person', () => {
  it('finds the contact whatever its name', () => {
    contacts = [person('c1', 'Franck Martin', 'f@x.y')];
    const note = syncOne('# Frank Martin\nEmail:: f@x.y\n');
    expect(note).toContain('gcontact_id: people/c1\n');
    expect(creates()).toEqual([]);
    expect(updates[0].person.names).toEqual([{ givenName: 'Frank Martin' }]);
  });

  it('prefers the same name when Google has the person twice', () => {
    contacts = [
      person('old', 'B. Lee', 'b@x.y'),
      person('b', 'Bób Lee', 'b@x.y'),
    ];
    expect(syncOne('# Bob Lee\nEmail:: b@x.y\n')).toContain('people/b\n');
  });
});

describe('when Google refuses requests', () => {
  it.each(['Quota exceeded for quota metric', 'Service unavailable'])(
    'stops the batch at the refused note: %s',
    message => {
      rows[2][1] = 10;
      notes = numbered(4);
      failSearchFor('P1', message);
      loadSync().main();
      expect(creates()).toEqual(['create P0']);
      expect(props.lastToken).toBe('1');
      expect(props.lastRunDate).toBeUndefined();
      expect(triggers).toHaveLength(1);
    }
  );

  it('recognises the status code', () => {
    notes = numbered(2);
    people().searchContacts = () => {
      throw Object.assign(new Error('Nope'), { details: { code: 429 } });
    };
    loadSync().main();
    expect(props.lastToken).toBe('0');
  });

  it('finishes the pass once Google answers again', () => {
    rows[2][1] = 10;
    notes = numbered(3);
    const search = people().searchContacts;
    failSearchFor('P1', 'Quota exceeded');
    loadSync().main();
    people().searchContacts = search;
    loadSync().main();
    expect(creates()).toEqual(['create P0', 'create P1', 'create P2']);
    expect(props.lastRunDate).toBeDefined();
    expect(props.failedNotes).toBeUndefined();
    expect(triggers).toEqual([]);
  });
});

describe('notes that fail', () => {
  it('count towards the batch size', () => {
    notes = numbered(5);
    people().searchContacts = () => {
      throw new Error('Internal error');
    };
    loadSync().main();
    expect(props.lastToken).toBe('2');
  });

  it('are tried again in the next pass, even if unmodified', () => {
    rows[2][1] = 10;
    const all = numbered(3);
    notes = all;
    const search = people().searchContacts;
    failSearchFor('P1', 'Internal error');
    loadSync().main();
    expect(creates()).toEqual(['create P0', 'create P2']);
    expect(failedNotes()).toEqual(['f1']);
    expect(props.lastRunDate).toBeDefined();

    people().searchContacts = search;
    (global as any).DriveApp.getFolderById = () => ({
      searchFiles: () => ({ hasNext: () => false }),
    });
    loadSync().main();
    expect(creates()).toEqual(['create P0', 'create P2', 'create P1']);
    expect(props.failedNotes).toBeUndefined();
  });

  it('are remembered once', () => {
    rows[2][1] = 10;
    notes = numbered(1);
    failSearchFor('P0', 'Internal error');
    loadSync().main();
    loadSync().main();
    expect(failedNotes()).toEqual(['f0']);
  });

  it('are forgotten when the note itself has to be corrected', () => {
    contacts = [person('zed', 'Zed', 'z@x.y')];
    notes = [
      new FakeNote('no heading\n', false, 'f0'),
      new FakeNote('---\ngcontact_id: zed\n---\n# Bob\n', false, 'f1'),
    ];
    props = { failedNotes: '["f0"]' };
    loadSync().main();
    loadSync().main();
    expect(props.failedNotes).toBeUndefined();
    expect(props.lastRunDate).toBeDefined();
  });

  it('are forgotten once deleted', () => {
    notes = numbered(1);
    notes[0].trashed = true;
    props = { failedNotes: '["f0","gone"]' };
    loadSync().main();
    loadSync().main();
    expect(props.failedNotes).toBeUndefined();
    expect(creates()).toEqual([]);
  });

  it('stay remembered when Google refuses the retry', () => {
    notes = numbered(2);
    props = { failedNotes: '["f0","f1"]' };
    failSearchFor('P0', 'Quota exceeded');
    loadSync().main();
    expect(failedNotes()).toEqual(['f0', 'f1']);
    expect(creates()).toEqual([]);
    expect(props.lastRunDate).toBeUndefined();
    expect(triggers).toHaveLength(1);
  });

  it('are retried one batch at most per pass', () => {
    notes = numbered(3);
    props = { failedNotes: '["f0","f1","f2"]' };
    loadSync().main();
    expect(creates()).toEqual(['create P0', 'create P1']);
    expect(failedNotes()).toEqual(['f2']);
  });

  it('stay remembered when Drive cannot open them', () => {
    props = { failedNotes: '["f0"]' };
    (global as any).DriveApp.getFileById = () => {
      throw new Error('Internal error');
    };
    loadSync().main();
    expect(failedNotes()).toEqual(['f0']);
  });

  it('keep lastRunDate in place when there are too many to remember', () => {
    const before = '2026-05-01T10:00:00.000Z';
    rows[2][1] = 300;
    notes = numbered(250);
    props = { lastRunDate: before };
    people().searchContacts = () => {
      throw new Error('Internal error');
    };
    loadSync().main();
    expect(props.lastRunDate).toBe(before);
    expect(failedNotes()).toHaveLength(200);
    expect(props.lastToken).toBeUndefined();
  });
});

describe('keeping the chain alive', () => {
  it('leaves a trigger behind when Drive fails', () => {
    props = { last_triggerId: 'old' };
    triggers = ['old', 'daily'];
    (global as any).DriveApp.getFolderById = () => {
      throw new Error('Service error: Drive');
    };
    expect(() => loadSync().main()).toThrow('Service error');
    expect(triggers).toHaveLength(2);
    expect(triggers).toContain(props.last_triggerId);
    expect(locksHeld).toBe(0);
  });

  it('has the next run scheduled while notes are being synced', () => {
    let during = 0;
    notes = numbered(1);
    const create = people().createContact;
    people().createContact = (contact: Person) => {
      during = triggers.length;
      return create(contact);
    };
    loadSync().main();
    expect(during).toBe(1);
    expect(triggers).toEqual([]);
  });

  it('leaves exactly one trigger between two batches', () => {
    notes = numbered(5);
    loadSync().main();
    expect(triggers).toEqual([props.last_triggerId]);
  });

  it('schedules nothing when FOLDER is missing', () => {
    rows = [['Setting', 'Value']];
    expect(() => loadSync().main()).toThrow('FOLDER');
    expect(triggers).toEqual([]);
  });
});

describe('overlapping runs', () => {
  it('skips a run that starts during another one', () => {
    notes = numbered(1);
    props = { last_triggerId: 'next' };
    triggers = ['next'];
    lockIsFree = false;
    loadSync().main();
    expect(calls).toEqual([]);
    expect(triggers).toEqual(['next']);
  });

  it('refuses a single contact during a run', () => {
    notes = numbered(1);
    lockIsFree = false;
    expect(() => loadSync().processSingleContact('f0')).toThrow(
      'already running'
    );
    expect(calls).toEqual([]);
  });

  it('releases the lock, also after an error', () => {
    notes = [new FakeNote('# Ann\n'), new FakeNote('broken', false, 'f1')];
    loadSync().main();
    expect(locksHeld).toBe(0);
    expect(() => loadSync().processSingleContact('f1')).toThrow('Contact name');
    expect(locksHeld).toBe(0);
  });
});

describe('writing to Google', () => {
  const linked = (body: string) =>
    `---\ngcontact_id: people/c1\n---\n# Ann\n${body}`;

  it('ignores notes in the trash', () => {
    notes = numbered(1);
    notes[0].trashed = true;
    loadSync().main();
    expect(calls).toEqual([]);
    expect(props.lastRunDate).toBeDefined();
  });

  it('creates a contact with every field of the note', () => {
    syncOne(
      '# Ann\nEmail:: a@x.y, A@x.y\nPhone:: 0611111111\nCompany:: [[Acme]]\nRole:: CTO\nTeam:: [[Core]]\nLinkedin:: https://l.com/ann\nManager:: [[Eve]]\n'
    );
    expect(contacts[0]).toMatchObject({
      memberships: [
        {
          contactGroupMembership: {
            contactGroupId: 'contactGroups/myContacts',
          },
        },
      ],
      emailAddresses: [{ value: 'a@x.y' }],
      phoneNumbers: [{ value: '0611111111' }],
      organizations: [
        { name: 'Acme', title: 'CTO', department: 'Core', current: true },
      ],
      urls: [{ type: 'linkedin', value: 'https://l.com/ann' }],
      userDefined: [{ key: 'manager', value: 'Eve' }],
    });
  });

  it('does not create an empty organization', () => {
    syncOne('# Ann\n');
    expect(contacts[0].organizations).toBeUndefined();
  });

  it('keeps a company name with a comma in one link', () => {
    contacts = [
      person('c1', 'Ann', undefined, {
        organizations: [{ name: 'Acme, Inc.' }],
      }),
    ];
    const note = syncOne(linked('Company::\n'));
    expect(note).toContain('Company:: [[Acme, Inc.]]\n');
    expect(syncOne(note)).toBe(note);
    expect(updates).toEqual([]);
  });

  it('recognises labels typed by hand in Google', () => {
    contacts = [
      person('c1', 'Ann', undefined, {
        urls: [{ type: 'LinkedIn', value: 'https://l.com/ann' }],
        userDefined: [{ key: 'Manager', value: 'Eve' }],
      }),
    ];
    syncOne(linked('Linkedin:: https://l.com/ann\nManager:: [[Eve]]\n'));
    expect(updates).toEqual([]);
  });

  it('retries a note edited while it was being synced', () => {
    contacts = [person('c1', 'Ann', 'g@x.y')];
    notes = [new FakeNote(linked(''))];
    const get = people().get;
    people().get = (name: string) => {
      notes[0].content += 'typed meanwhile\n';
      return get(name);
    };
    loadSync().main();
    expect(notes[0].content).toBe(linked('typed meanwhile\n'));
    expect(failedNotes()).toEqual(['file']);

    people().get = get;
    loadSync().main();
    expect(notes[0].content).toContain('email: g@x.y');
    expect(notes[0].content).toContain('typed meanwhile');
  });

  it('changes nothing in a second pass', () => {
    rows[2][1] = 10;
    notes = [
      new FakeNote(
        '# Ann\nEmail:: <a@x.y>\nLinkedin:: [Ann](https://l.com/ann)\nRole:: Dev (contract)\nCompany:: [[Acme, Inc.]]\n',
        false,
        'f0'
      ),
      new FakeNote('---\nrole: "a \\"b\\": c"\n---\n# Bob\n', false, 'f1'),
    ];
    loadSync().main();
    const after = notes.map(note => note.content);
    loadSync().main();
    expect(notes.map(note => note.content)).toEqual(after);
    expect(updates).toEqual([]);
    expect(creates()).toHaveLength(2);
  });
});

describe('broken addresses such as a@x.ymailto:a@x.y', () => {
  const broken = 'a@x.ymailto:a@x.y';
  const linked = (emails: string) =>
    `---\ngcontact_id: people/c1\n---\n# Ann\nEmail:: ${emails}\n`;
  const values = () => updates[0].person.emailAddresses;

  it('are repaired in Google and not copied to the note', () => {
    contacts = [person('c1', 'Ann', broken)];
    expect(syncOne(linked('a@x.y'))).toBe(linked('a@x.y'));
    expect(values()).toEqual([{ value: 'a@x.y', type: 'work' }]);
  });

  it('are dropped in Google when the right address is there too', () => {
    contacts = [person('c1', 'Ann', broken)];
    contacts[0].emailAddresses?.push({ value: 'A@x.y' }, { value: 'b@x.y' });
    syncOne(linked('a@x.y, b@x.y'));
    expect(values()).toEqual([
      { value: 'a@x.y', type: 'work' },
      { value: 'b@x.y' },
    ]);
  });

  it('do not add to the note when both sides have them', () => {
    contacts = [person('c1', 'Ann', broken)];
    const original = linked(`a@x.y, a@x.y, ${broken}`);
    expect(syncOne(original)).toBe(original);
  });

  it('are written once when another address is added', () => {
    contacts = [person('c1', 'Ann', 'b@x.y')];
    expect(syncOne(linked(`a@x.y, ${broken}`))).toBe(linked('a@x.y, b@x.y'));
  });

  it('still identify the person', () => {
    contacts = [person('c1', 'Ann Old', broken)];
    expect(syncOne('# Ann New\nEmail:: a@x.y\n')).toContain('people/c1\n');
  });
});
