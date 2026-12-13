import { spawnSync } from 'node:child_process';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { TestRunner } from './_helpers.mjs';

const cli = fileURLToPath(new URL('../../dist/v1/bin/verifyHash.mjs', import.meta.url));

export default async function testVerifyHash() {
  const t = new TestRunner('tiny-verify-hash');
  const root = await mkdtemp(join(tmpdir(), 'verify-hash-'));
  const ref = join(root, 'reference');
  const target = join(root, 'target');
  const run = (...args) => {
    const result = spawnSync(process.execPath, [cli, ref, target, ...args], {
      encoding: 'utf8',
      timeout: 15000,
      stdio: ['ignore', args.includes('--quiet') ? 'ignore' : 'pipe', 'pipe'],
    });
    if (result.error) throw result.error;
    return result;
  };
  const pair = async (reference, build) => {
    await writeFile(join(ref, 'sample'), reference);
    await writeFile(join(target, 'sample'), build);
  };
  const detail = (...args) => {
    const result = run('--json', ...args);
    t.equal(result.status, 1, 'Changed file returns 1');
    return JSON.parse(result.stdout).files[0].detail;
  };

  try {
    await mkdir(ref);
    await mkdir(target);
    t.equal(run('--algorithm', 'unknown-digest').status, 2, 'Validate digest on empty trees');
    await pair('a\nb\nc', 'a\nc');
    for (const flag of ['--context-lines', '--context', '--concurrency']) {
      t.equal(run(flag, '1.5').status, 2, `Reject fractional ${flag}`);
    }
    t.equal(detail('--context-lines', '0').hunks[0].oldStart, 1, 'Anchor insertion after a');
    await pair('a\nc', 'a\nb\nc');
    t.equal(detail('--context-lines', '0').hunks[0].newStart, 1, 'Anchor deletion after a');

    await pair('a\n', 'a');
    const newline = detail();
    t.ok(newline.offset === 1 || newline.hunks?.length > 0, 'Locate final newline change');
    await pair(Buffer.from([0xff]), Buffer.from([0xfe]));
    t.equal(
      detail().offset,
      0,
      'Locate distinct bytes that decode to the same replacement character',
    );

    await pair('\0abcde', 'Zabcde');
    t.equal(detail('--context', '1').dist.preview, '5a 61  |Za|', 'Clamp preview at byte zero');
    await pair('a\r\nb', 'a\nb');
    t.equal(detail().offset, 1, 'Locate CRLF-only changes');
    await pair('a\nx\nb\nc\nd', 'a\nb\nc\ny\nd');
    t.deepEqual(
      detail('--context-lines', '0').hunks.map(({ oldStart, newStart }) => [oldStart, newStart]),
      [
        [1, 2],
        [4, 4],
      ],
      'Track independent coordinates across separated edits',
    );
    t.equal(detail('--context-lines', '1').hunks.length, 1, 'Merge adjacent context ranges');
    const prefix = Buffer.alloc(65536);
    await pair(prefix, Buffer.concat([prefix, Buffer.from('z')]));
    t.equal(detail('--context', '0').offset, 65536, 'Find EOF at a chunk boundary');

    await pair('plain', '\x1b[31mcolored');
    t.ok(!run('--no-color').stdout.includes('\x1b'), 'Escape terminal controls in text hunks');

    await pair('x\n'.repeat(200000), '');
    const large = run('--quiet');
    t.equal(large.stderr, '', 'Large insertion produces no runtime error');
    t.equal(large.status, 1, 'Report 200,000 inserted lines without overflowing the call stack');
  } finally {
    await rm(root, { recursive: true, force: true });
  }
  return t.summary();
}
