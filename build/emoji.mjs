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

const entries = [...data.matchAll(/^([A-F0-9 ]+)\s*; (\S+)/gm)].map(([, codes, status]) => ({
  codes: codes.trim().split(' '),
  status,
}));

// Group branches with identical suffixes. Optional tails are greedy so a
// complete sequence always wins over an emoji that is also its prefix.
function pattern(sequences) {
  const branches = new Map();
  let optional = false;
  for (const [head, ...tail] of sequences) {
    if (!head) {
      optional = true;
      continue;
    }
    if (!branches.has(head)) branches.set(head, []);
    branches.get(head).push(tail);
  }
  if (!branches.size) return '';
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
  if (optional) return '(?:' + body + ')?';
  return alternatives.length === 1 ? body : '(?:' + body + ')';
}

const target = new URL('../src/v1/regexp/_/emoji.mjs', import.meta.url);
let output = readFileSync(target, 'utf8');
for (const strict of [false, true]) {
  const selected = entries.filter((entry) => !strict || entry.status === 'fully-qualified');
  const source = pattern(selected.map((entry) => entry.codes));
  const regex = new RegExp(source, 'u');
  for (const { codes } of selected) {
    const emoji = String.fromCodePoint(...codes.map((code) => parseInt(code, 16)));
    if (emoji.match(regex)?.[0] !== emoji) throw new Error(codes.join(' '));
  }
  const name = strict ? 'qualified' : 'all';
  const declaration = new RegExp('^export const ' + name + ' = .*$', 'm');
  if (!declaration.test(output)) throw new Error('Missing declaration for ' + name);
  output = output.replace(declaration, 'export const ' + name + ' = String.raw`' + source + '`;');
}
writeFileSync(target, output);
