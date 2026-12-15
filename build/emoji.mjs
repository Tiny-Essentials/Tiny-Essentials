// node build/emoji.mjs emoji-test.txt
// https://www.unicode.org/Public/17.0.0/emoji/emoji-test.txt
import { readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';

const data = readFileSync(process.argv[2], 'utf8');
if (
  createHash('sha256').update(data).digest('hex') !==
  '1d8a944f88d7952f7ef7c5167fef3c67995bcae24543949710231b03a201acda'
) {
  throw new Error('Expected the Unicode 17.0 emoji-test.txt file');
}

const statuses = ['fully-qualified', 'minimally-qualified', 'unqualified', 'component'];
const entries = [];
const catalog = {};
let group;
let rows;
for (const line of data.split(/\r?\n/)) {
  if (line.startsWith('# group: ')) {
    group = catalog[line.slice(9).trim()] = {};
    rows = undefined;
  } else if (line.startsWith('# subgroup: ')) {
    rows = group[line.slice(12).trim()] = [];
  } else if (line.trim() && !line.startsWith('#')) {
    const match = /^([A-F0-9 ]+); (\S+)\s+# (\S+) E([\d.]+) (.+)$/.exec(line);
    if (!match || !rows) throw new Error('Invalid emoji record: ' + line);
    const [, hex, status, emoji, version, name] = match;
    const codes = hex.trim().split(' ');
    if (
      !statuses.includes(status) ||
      String.fromCodePoint(...codes.map((c) => parseInt(c, 16))) !== emoji
    )
      throw new Error('Invalid emoji data: ' + line);
    entries.push({ codes, status });
    rows.push([emoji, name, version, statuses.indexOf(status)]);
  }
}

// Each group contains only equal-length sequences. Merge identical suffixes.
function pattern(sequences) {
  const branches = new Map();
  if (!sequences[0].length) return '';
  for (const [head, ...tail] of sequences) {
    if (!branches.has(head)) branches.set(head, []);
    branches.get(head).push(tail);
  }
  const groups = new Map();
  for (const [head, tails] of branches) {
    const suffix = pattern(tails);
    if (!groups.has(suffix)) groups.set(suffix, []);
    groups.get(suffix).push('\\u{' + head + '}');
  }
  const alternatives = [...groups].map(
    ([suffix, chars]) => (chars.length === 1 ? chars[0] : '[' + chars.join('') + ']') + suffix,
  );
  const body = alternatives.join('|');
  return alternatives.length === 1 ? body : '(?:' + body + ')';
}

const target = new URL('../src/v1/regexp/_/emoji.mjs', import.meta.url);

const lists = {};
for (const status of statuses) {
  const lengths = new Map();
  for (const entry of entries) {
    if (entry.status !== status) continue;
    const length = entry.codes.length;
    if (!lengths.has(length)) lengths.set(length, []);
    lengths.get(length).push(entry.codes);
  }
  lists[status] = {};
  for (const [length, sequences] of lengths) {
    const source = pattern(sequences);
    const regex = new RegExp('^' + source + '$', 'u');
    for (const codes of sequences) {
      const emoji = String.fromCodePoint(...codes.map((code) => parseInt(code, 16)));
      if (!regex.test(emoji)) throw new Error(codes.join(' '));
    }
    lists[status][length] = source;
  }
}

// Keep the existing declarations and their release metadata across regeneration.
const previous = readFileSync(target, 'utf8');
const declarations = previous.slice(previous.indexOf('/**')).trimEnd();
if (!declarations.includes('export const all = lists;'))
  throw new Error('Missing emoji declarations');
const header = previous.split('\n')[0];
const serialized = JSON.stringify(lists, null, 2);
// Store JSON as text to avoid building thousands of records on regex-only imports.
const payload = JSON.stringify(JSON.stringify(catalog));
writeFileSync(
  target,
  [
    header,
    'const lists = ' + serialized + ';',
    'const payload = ' + payload + ';',
    declarations,
    '',
  ].join('\n'),
);
