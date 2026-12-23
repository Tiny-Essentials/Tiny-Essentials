/** @file Browser regression checks against a disposable OPFS directory. */
import TinyOPFSFileSystem from '/dist/v1/libs/fs/plugins/OPFS/index.mjs';
import { constants } from '/dist/v1/libs/fs/constants.mjs';
import { hexToBytes } from '/dist/v1/libs/fs/encoding.mjs';

/**
 * Run independent cases in real OPFS. Manual inputs and the active handle stay untouched.
 * @param {(label: string, passed: boolean, details: unknown) => void} report Record a check.
 * @returns {Promise<void>} Resolves after cleanup.
 */
export async function runSmoke(report) {
  const fs = new TinyOPFSFileSystem();
  const root = '/__tinyfs_checks_' + crypto.randomUUID();
  const file = root + '/notes';
  const missing = root + '/absent/file';

  /**
   * Compare primitive values and ordered lists without stopping subsequent checks.
   * @param {string} label Check label.
   * @param {unknown} expected Expected value.
   * @param {() => Promise<unknown>} read Operation producing the observed value.
   */
  const check = async (label, expected, read) => {
    try {
      const actual = await read();
      const passed = JSON.stringify(actual) === JSON.stringify(expected);
      report(label, passed, { expected, actual });
    } catch (error) {
      report(label, false, { expected, error });
    }
  };

  /**
   * An unexpected resolution must fail even when the operation returns no value.
   * @param {string} label Check label.
   * @param {string} code Expected filesystem error code.
   * @param {() => Promise<unknown>} operation Operation expected to reject.
   */
  const rejects = (label, code, operation) =>
    check(label, code, async () => {
      try {
        await operation();
        return 'resolved';
      } catch (error) {
        if (error.code !== code) throw error;
        return error.code;
      }
    });

  await fs.mkdir(root);
  try {
    await check(
      'OPFS reports non-atomic rename',
      false,
      async () => TinyOPFSFileSystem.capabilities.atomicRename,
    );
    await check('Missing ancestor', false, () => fs.exists(missing));
    await check('Optional stat', undefined, () => fs.stat(missing, { throwIfNoEntry: false }));
    await rejects('Required stat', 'ENOENT', () => fs.stat(missing));
    await check('Forced removal of a missing path', undefined, () =>
      fs.rm(missing, { force: true }),
    );
    await check('Hex stops at incomplete or invalid bytes', [171, 17], async () => [
      ...hexToBytes('abc'),
      ...hexToBytes('11fg22'),
    ]);

    await fs.writeFile(file, 'abc', { flag: 'wx' });
    await fs.appendFile(file, 'd');
    await check('Appended contents', 'abcd', () => fs.readFile(file, 'utf8'));
    await rejects('Exclusive write', 'EEXIST', () => fs.writeFile(file, 'lost', { flag: 'wx' }));
    await rejects('Exclusive append', 'EEXIST', () => fs.open(file, 'ax'));
    await rejects('rmdir rejects a file', 'ENOTDIR', () => fs.rmdir(file));
    await check('Equivalent paths preserve bytes', 'abcd', async () => {
      await fs.rename(file, root + '/./notes');
      return fs.readFile(file, 'utf8');
    });
    const copy = root + '/copy';
    await fs.copyFile(file, copy);
    await rejects('Exclusive copy', 'EEXIST', () =>
      fs.copyFile(file, copy, constants.COPYFILE_EXCL),
    );
    await check('Copy contents', 'abcd', () => fs.readFile(copy, 'utf8'));
    await fs.unlink(copy);
    await check('Unlink', false, () => fs.exists(copy));

    const reader = await fs.open(file, 'r');
    try {
      await rejects('Read-only handle', 'EBADF', () => reader.writeFile('lost'));
      await check('Read advances to EOF', ['abcd', ''], async () => [
        await reader.readFile('utf8'),
        await reader.readFile('utf8'),
      ]);
    } finally {
      await reader.close();
    }
    await rejects('Closed handle', 'EBADF', () => reader.stat());

    for (const [flag, expected] of [
      ['r+', 'Xbcd'],
      ['w+', 'X'],
      ['a+', 'abcdX'],
      ['a', 'abcdX'],
    ]) {
      await check('Write through ' + flag, expected, async () => {
        await fs.writeFile(file, 'abcd');
        const handle = await fs.open(file, flag);
        try {
          await handle.writeFile('X', { flag: 'w' });
          return fs.readFile(file, 'utf8');
        } finally {
          await handle.close();
        }
      });
    }
    await check('Append and truncate through a handle', 'ab', async () => {
      const handle = await fs.open(file, 'a+');
      try {
        await handle.appendFile('!');
        const appended = await fs.readFile(file, 'utf8');
        if (appended !== 'abcdX!') return appended;
        await handle.truncate(2);
        return fs.readFile(file, 'utf8');
      } finally {
        await handle.close();
      }
    });

    const tree = root + '/tree';
    const nested = tree + '/nested';
    const moved = root + '/moved';
    await check('First directory created', tree, () => fs.mkdir(nested, { recursive: true }));
    await check('Existing directory', undefined, () => fs.mkdir(nested, { recursive: true }));
    await fs.writeFile(nested + '/child', 'inside');
    await fs.chmod(nested + '/child', 0o600);
    await fs.access(nested + '/child', constants.R_OK);
    await rejects('Directory removal needs recursion', 'ERR_FS_EISDIR', () => fs.rm(tree));
    await rejects('Move into descendant', 'EINVAL', () => fs.rename(tree, nested + '/new'));
    await rejects('Missing destination parent', 'ENOENT', () => fs.rename(tree, missing));
    await fs.rename(tree, moved);
    const child = moved + '/nested/child';
    await check('Moved tree preserves bytes and mode', [false, 'inside', 0o600], async () => [
      await fs.exists(tree),
      await fs.readFile(child, 'utf8'),
      (await fs.stat(child)).mode,
    ]);
    await check(
      'Recursive entries retain parents and kinds',
      [
        ['nested', moved, true],
        ['child', moved + '/nested', false],
      ],
      async () =>
        (await fs.readdir(moved, { recursive: true, withFileTypes: true })).map((entry) => [
          entry.name,
          entry.parentPath,
          entry.isDirectory(),
        ]),
    );
    await fs.rm(moved, { recursive: true });
    await check('Recursive removal', false, () => fs.exists(child));
  } finally {
    await fs.rm(root, { recursive: true, force: true });
  }
}
