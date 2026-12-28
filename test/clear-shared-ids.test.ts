import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';

const { main } = require('../tools/clear-shared-ids.cjs');

const note = (name: string, id: string, extra = '') =>
  `---\ntitle: x\ngcontact_id: ${id}\n---\n# ${name}\n${extra}`;

let vault: string;
let output: string;

const write = (file: string, content: string) => {
  fs.mkdirSync(path.dirname(path.join(vault, file)), { recursive: true });
  fs.writeFileSync(path.join(vault, file), content);
};
const read = (file: string) => fs.readFileSync(path.join(vault, file), 'utf8');

beforeEach(() => {
  vault = fs.mkdtempSync(path.join(os.tmpdir(), 'vault-'));
  output = '';
  jest.spyOn(console, 'log').mockImplementation(line => {
    output += `${line}\n`;
  });
});

afterEach(() => {
  jest.restoreAllMocks();
  fs.rmSync(vault, { recursive: true });
});

describe('clear-shared-ids', () => {
  it('only lists the notes by default', () => {
    write('ann.md', note('Ann', 'people/c1'));
    write('sub/bob.md', note('Bob', 'people/c1'));
    main([vault]);
    expect(read('ann.md')).toBe(note('Ann', 'people/c1'));
    expect(output).toContain('ann.md');
    expect(output).toContain(path.join('sub', 'bob.md'));
    expect(output).toContain('Would clear 2 note(s) in 1 group(s)');
  });

  it('clears the ID of every note in the group with --write', () => {
    write('ann.md', note('Ann', 'people/c1', 'gcontact_id: in the text\n'));
    write('bob.md', note('Bob', 'c1'));
    main([vault, '--write']);
    expect(read('ann.md')).toBe(
      '---\ntitle: x\ngcontact_id:\n---\n# Ann\ngcontact_id: in the text\n'
    );
    expect(read('bob.md')).toBe('---\ntitle: x\ngcontact_id:\n---\n# Bob\n');
  });

  it('keeps Windows line endings', () => {
    write('ann.md', note('Ann', 'c1').replace(/\n/g, '\r\n'));
    write('bob.md', note('Bob', '"c1"'));
    main([vault, '--write']);
    expect(read('ann.md')).toBe(
      '---\r\ntitle: x\r\ngcontact_id:\r\n---\r\n# Ann\r\n'
    );
  });

  it('leaves unique IDs, copies of one person and other files alone', () => {
    const files = {
      'ann.md': note('Ann', 'people/c1'),
      'zoe.md': note('Zoé', 'people/c2'),
      'zoe copy.md': note('zoe', 'people/c2'),
      'empty1.md': '---\ngcontact_id:\n---\n# A\n',
      'empty2.md': '---\ngcontact_id:\n---\n# B\n',
      'body.md': '# C\ngcontact_id: people/c1\n',
      'untitled.md': '---\ngcontact_id: people/c1\n---\nno heading\n',
      'bob.txt': note('Bob', 'people/c1'),
    };
    Object.entries(files).forEach(([file, content]) => write(file, content));
    main([vault, '--write']);
    Object.entries(files).forEach(([file, content]) =>
      expect(read(file)).toBe(content)
    );
  });

  it('refuses a path that is not a directory', () => {
    expect(() => main([path.join(vault, 'missing')])).toThrow(
      'not a directory'
    );
  });
});
