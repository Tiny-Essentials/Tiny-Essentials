import { mkdtemp, readFile, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { TestRunner } from './_helpers.mjs';

/** Build a subdirectory deployment without starting a network server. */
export default async function testVitePlugins() {
  const { build } = await import('vite');
  const { default: pwa } =
    await import('../../dist/v1/webTemplates/vite/7.3/plugins/TinyVitePwaPlugin.mjs');
  const { CopyIndexToGithub404 } =
    await import('../../dist/v1/webTemplates/vite/7.3/plugins/githubUtils.mjs');
  const t = new TestRunner('Vite plugins');
  const root = await mkdtemp(join(tmpdir(), 'tiny-vite-'));
  try {
    const options = {
      manifest: { name: 'A </script> B' },
      manifestPath: '/manifest.json',
      srcDir: '.',
      filename: 'sw.js',
      webWorkers: [{ entry: '.', filename: 'ww.js' }],
    };
    const bundle = (overrides) =>
      build({
        root,
        configFile: false,
        logLevel: 'silent',
        base: '/demo/',
        build: { outDir: 'site' },
        plugins: [pwa({ ...options, ...overrides }), CopyIndexToGithub404()],
      });
    await writeFile(join(root, 'index.html'), '<html><head></head><body></body></html>');
    for (const file of ['sw.js', 'ww.js'])
      await writeFile(join(root, file), 'console.log("' + file + '")');
    await bundle({});
    const read = (name) => readFile(join(root, 'site', name), 'utf8');
    const html = await read('index.html');
    t.equal(await read('404.html'), html, 'fallback uses the project output');
    for (const file of ['sw.js', 'ww.js'])
      t.ok((await read(file)).includes(file), 'bundled ' + file);
    t.deepEqual(JSON.parse(await read('manifest.json')), options.manifest, 'manifest asset');
    t.ok(
      html.includes('/demo/manifest.json?v=') && html.includes('/demo/sw.js?v='),
      'registration and manifest use base',
    );
    t.ok(
      html.includes('window.__TINY_PWA_MANIFEST__') && !html.includes('A </script>'),
      'inline global is escaped',
    );
    const plugin = pwa(options);
    plugin.configResolved({ root, base: '/demo/', command: 'serve' });
    const events = [];
    const server = { ws: { send: (msg) => events.push(msg.event) } };
    for (const file of [join(root, 'ww.js'), join(root, 'sw.js'), root + '-other/sw.js'])
      plugin.handleHotUpdate({ file, server });
    t.deepEqual(events, ['pwa:ww-updated', 'pwa:sw-updated'], 'HMR precedence and path boundary');
    let middleware;
    plugin.configureServer({
      ...server,
      config: { server: {} },
      middlewares: { use: (fn) => (middleware = fn) },
      transformRequest: async (path) => ({ code: path }),
    });
    for (const file of ['manifest.json', 'sw.js', 'ww.js']) {
      let result;
      await middleware(
        { url: '/demo/' + file + '?v=1' },
        {
          setHeader() {},
          end: (value) => {
            result = value;
          },
        },
        () => {},
      );
      t.ok(result, 'development URL ' + file);
    }
    for (const missing of [
      { filename: 'missing.js' },
      { webWorkers: [{ entry: '.', filename: 'missing.js' }] },
    ]) {
      t.ok(
        await bundle(missing).then(
          () => false,
          (error) => error.message.includes('missing.js'),
        ),
        'missing entry rejects build',
      );
    }
  } finally {
    await rm(root, { recursive: true, force: true });
  }
  return t.summary();
}
