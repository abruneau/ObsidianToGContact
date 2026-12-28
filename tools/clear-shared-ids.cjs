#!/usr/bin/env node
'use strict';

const fs = require('fs');
const path = require('path');

const FRONTMATTER_ID_RE =
  /^(\s*---[ \t]*\r?\n(?:(?!\s*---[ \t]*\r?\n)[^\n]*\n)*?[ \t]*gcontact_id:)[ \t]*([^\s][^\r\n]*)/;

function normalizeName(name) {
  return name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

function readNote(root, file) {
  const content = fs.readFileSync(path.join(root, file), 'utf8');
  const id = content
    .match(FRONTMATTER_ID_RE)?.[2]
    .trim()
    .replace(/^(["'])(.*)\1$/, '$2')
    .replace(/^people\//, '');
  const name = content.match(/^[ \t]*#[ \t]+(.+)$/m)?.[1];
  return { file, content, id, name: name && normalizeName(name) };
}

function findSharedIds(notes) {
  const groups = new Map();
  for (const note of notes) {
    if (!note.id || !note.name) continue;
    groups.set(note.id, [...(groups.get(note.id) ?? []), note]);
  }
  return [...groups].filter(
    ([, group]) => new Set(group.map(note => note.name)).size > 1
  );
}

function main(argv = process.argv.slice(2)) {
  const shouldWrite = argv.includes('--write');
  const [root] = argv.filter(arg => arg !== '--write');
  if (!root || root.startsWith('-')) {
    console.log(`Usage: node tools/clear-shared-ids.cjs <contacts-path> [--write]

Lists notes with different names that have the same gcontact_id, and empties
that field in all of them so the next sync finds the right contact of each.

Dry-run is the default. Add --write to modify files.`);
    return 1;
  }
  if (!fs.existsSync(root) || !fs.statSync(root).isDirectory()) {
    throw new Error(`Path is not a directory: ${root}`);
  }

  const notes = fs
    .readdirSync(root, { recursive: true })
    .filter(file => /\.md$/i.test(file))
    .map(file => readNote(root, file));
  const groups = findSharedIds(notes);

  for (const [id, group] of groups) {
    console.log(`people/${id}`);
    for (const { file, content } of group) {
      console.log(`  ${file}`);
      if (shouldWrite) {
        fs.writeFileSync(
          path.join(root, file),
          content.replace(FRONTMATTER_ID_RE, '$1')
        );
      }
    }
  }

  const count = groups.flatMap(([, group]) => group).length;
  console.log(
    `${shouldWrite ? 'Cleared' : 'Would clear'} ${count} note(s) in ${groups.length} group(s).`
  );
  return 0;
}

if (require.main === module) {
  try {
    process.exitCode = main();
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}

module.exports = { main };
