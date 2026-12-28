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
import * as fs from 'fs';
import * as path from 'path';
import { Obsidian } from '../src/obsidian';

function openNote(content: string) {
  const file = {
    getName: () => 'note.md',
    getBlob: () => ({ getDataAsString: () => content }),
    setContent: jest.fn(),
  };
  const contact = new Obsidian.Contact(
    file as unknown as GoogleAppsScript.Drive.File
  );
  const save = (): string => {
    contact.update();
    contact.save();
    return file.setContent.mock.calls[0]?.[0] ?? content;
  };
  return { contact, file, save };
}

const sample = (name: string) =>
  fs.readFileSync(path.join(__dirname, 'samples', name), 'utf8');

describe('note write-back', () => {
  it('fills an empty gcontact_id without touching the rest of the sample', () => {
    const original = sample('Camille Exemple.md');
    const { contact, save } = openNote(original);
    expect(contact.id).toBeUndefined();
    contact.id = 'people/c1';
    expect(save()).toBe(
      original
        .replace('gcontact_id:', 'gcontact_id: people/c1')
        .replace(
          /^Email::.*$/m,
          'Email:: camille.ext@example.com, camille@example.org, camille.partner@example.net'
        )
        .replace(
          /^Linkedin::.*$/m,
          'Linkedin:: https://www.linkedin.com/in/camille-exemple-00000002'
        )
    );
  });

  it('does not write a note when nothing changed', () => {
    const { contact, file, save } = openNote(sample('Jean-Paul Exemple.md'));
    contact.id = 'people/c1000000000000000001';
    save();
    expect(file.setContent).not.toHaveBeenCalled();
  });

  it('preserves empty fields, nested values, comments and other :: lines', () => {
    const original = [
      '---',
      'gcontact_id: people/old',
      'birthday:',
      'meta:',
      '  k: v',
      'tags:',
      '  - a: b # why',
      '---',
      '# Ann',
      'Phone:: (555) 123',
      'Note:: see [doc](https://x.y/a) (urgent), ok',
      'call std::vector(int)',
      '',
      '---',
      '',
    ].join('\n');
    const { contact, save } = openNote(original);
    contact.id = 'people/new';
    expect(save()).toBe(original.replace('people/old', 'people/new'));
  });

  it('keeps both lines of a repeated field', () => {
    const original =
      '---\ngcontact_id: people/c1\n---\n# Ann\nEmail:: a@x.y\nEmail:: b@x.y\n';
    const { contact, save } = openNote(original);
    contact.id = 'people/c1';
    expect(save()).toBe(original);
  });

  it('fills empty body fields in place', () => {
    const { contact, save } = openNote(
      '---\ngcontact_id: people/c1\n---\n# Ann\nPhone::\nCompany::\n'
    );
    contact.phone = ['+33 6', '+33 7'];
    contact.company = ['Acme'];
    expect(save()).toBe(
      '---\ngcontact_id: people/c1\n---\n# Ann\nPhone:: +33 6, +33 7\nCompany:: [[Acme]]\n'
    );
  });

  it('round-trips fields stored in frontmatter', () => {
    const { contact, save } = openNote('---\ntitle: Ann\n---\n# Ann\n');
    contact.phone = ['+33612345678'];
    contact.emails = ['a@x.y', 'b@x.y'];
    contact.company = ['Acme'];
    const saved = save();
    expect(saved).toBe(
      '---\ntitle: Ann\nphone: "+33612345678"\nemail:\n  - a@x.y\n  - b@x.y\ncompany: "[[Acme]]"\n---\n# Ann\n'
    );
    const reread = openNote(saved).contact;
    expect(reread.phone).toEqual(['+33612345678']);
    expect(reread.emails).toEqual(['a@x.y', 'b@x.y']);
    expect(reread.company).toEqual(['Acme']);
  });

  it('reads unquoted links and phone numbers from frontmatter as written', () => {
    const { contact } = openNote(
      '---\ncompany: [[Acme]]\nphone: 0639984467\nemail: [a@x.y, "b@x.y"]\n---\n# Ann\n'
    );
    expect(contact.company).toEqual(['Acme']);
    expect(contact.phone).toEqual(['0639984467']);
    expect(contact.emails).toEqual(['a@x.y', 'b@x.y']);
  });
});

describe('messy values', () => {
  it('reads the address out of mailto leftovers and drops blanks', () => {
    const { contact } = openNote(
      '# Ann\nEmail:: a@x.commailto:a@x.com, [b@x.y](mailto:b@x.y), <c@x.y>, d@x.y?, \n'
    );
    expect(contact.emails).toEqual(['a@x.com', 'b@x.y', 'c@x.y', 'd@x.y']);
  });

  it('reads several links, and links containing a comma', () => {
    const { contact } = openNote(
      '# Ann\nCompany:: [[Orgs/Acme|Acme]], [[Beta, Inc]]\nTeam:: [[Core]], [[Data]]\nManager:: [[Smith, Eve]]\n'
    );
    expect(contact.company?.join(', ')).toBe('Acme, Beta, Inc');
    expect(contact.team).toBe('Core, Data');
    expect(contact.manager).toBe('Smith, Eve');
  });

  it('leaves a partly wrapped URL alone', () => {
    const original =
      '---\ngcontact_id: people/c1\n---\n# Ann\nLinkedin:: <https://l.com/in/a>%20<b>x\n';
    expect(openNote(original).save()).toBe(original);
  });
});

describe('contact name', () => {
  it('uses the first level-1 heading', () => {
    const { contact } = openNote(
      '---\n# comment\ntags: x\n---\n#crm\n# John Doe\n## Notes\nroom #4\n# Other\n'
    );
    expect(contact.name).toBe('John Doe');
  });

  it('rejects a note without a level-1 heading', () => {
    expect(() => openNote('## Notes\nEmail:: a@x.y\n')).toThrow('Contact name');
  });
});
