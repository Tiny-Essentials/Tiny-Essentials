import * as TinyCoder from '/src/v1/coder/Browser.mjs';
import OPFS from '/src/v1/libs/fs/plugins/OPFS/index.mjs';
import { checks } from './suite.js';
window.TinyCoder = TinyCoder;
const el = (id) => document.getElementById(id);
const file = 'example.ts';
const sample =
  '/** Increment a number. */\nexport function increment(x: number) {\n  return x + 1;\n}\n';
let tools, fs, preview;
const invalidate = () => {
  preview = null;
  el('edit-apply').disabled = true;
};
function render(value) {
  el('chat-output').textContent = JSON.stringify(value, null, 2);
}
async function action(fn) {
  el('toast').textContent = '';
  el('main-panel').inert = true;
  try {
    await fn();
    el('file-source').textContent = await tools.read(file);
  } catch (error) {
    el('toast').textContent = error.message;
  } finally {
    el('main-panel').inert = false;
  }
}
/* File edits */
for (const id of ['edit-find', 'edit-replace']) el(id).oninput = invalidate;
el('edit-preview').onclick = () =>
  action(async () => {
    invalidate();
    const operations = [
      {
        op: 'replace',
        pattern: el('edit-find').value,
        replacement: el('edit-replace').value,
        expect: 1,
        literal: true,
      },
    ];
    const before = await tools.read(file);
    const result = await tools.edit(file, operations);
    el('chat-output').textContent = result.diff || 'No changes';
    preview = { before, operations };
    el('edit-apply').disabled = !result.changed;
  });
el('edit-apply').onclick = () =>
  action(async () => {
    const { before, operations } = preview;
    invalidate();
    if ((await tools.read(file)) !== before) throw new Error('File changed. Preview again.');
    render(await tools.edit(file, operations, { write: true }));
  });
el('file-reset').onclick = () =>
  action(async () => {
    invalidate();
    await fs.writeFile(file, sample);
    render('Example restored');
  });
/* Conversations */
el('chat-run').onclick = () =>
  action(async () => {
    invalidate();
    const { coder } = tools;
    const { id } = await coder.create('Inspect example.ts');
    let step = 0;
    await coder.run(
      id,
      'Show the JSDoc blocks.',
      async () => (step++ ? 'Inspection complete.' : { name: 'jsdoc', file }),
      {
        approve: (call) => {
          const allowed = el('chat-approve').checked;
          el('chat-approve').checked = false;
          return allowed && call.name === 'jsdoc' && call.file === file;
        },
      },
    );
    render((await coder.get(id)).messages);
  });
el('chat-list').onclick = () =>
  action(async () => {
    invalidate();
    render(await tools.coder.list());
  });
el('suite-run').onclick = () =>
  action(async () => {
    invalidate();
    const rows = await checks(tools, file);
    el('stats').textContent =
      rows.filter((row) => row[1]).length + ' / ' + rows.length + ' checks passed';
    render(rows);
  });
async function boot() {
  const root = await (
    await navigator.storage.getDirectory()
  ).getDirectoryHandle('tiny-coder-playground', { create: true });
  fs = new OPFS({ root });
  if (!(await fs.exists('.env'))) await fs.writeFile('.env', 'TINY_CODER_STORAGE=files');
  if (!(await fs.exists(file))) await fs.writeFile(file, sample);
  tools = await TinyCoder.openBrowserTools(fs, '.env');
  el('stats').textContent = 'Ready · Changes persist in this browser';
}
action(boot);
