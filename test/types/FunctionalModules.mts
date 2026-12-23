import FS from '../../dist/v1/libs/fs/plugins/OPFS/index.mjs';
import Loader from '../../dist/v1/libs/html/loader/formats/TinyFetchLoader.mjs';
import IPFSHasher from '../../dist/v1/webTemplates/multiformats/14.0/IPFSHasher/index.mjs';
import { processPsdSolidFilters } from '../../dist/v1/webTemplates/ag-psd/31.0/ProcessSolidFilters/Browser.mjs';
import { validateAudioVideo } from '../../dist/v1/webTemplates/media/MediaValidator/v1/Node/index.mjs';
import { validateImage } from '../../dist/v1/webTemplates/media/MediaValidator/v1/Browser/index.mjs';
import pwa from '../../dist/v1/webTemplates/vite/7.3/plugins/TinyVitePwaPlugin.mjs';
import { CopyIndexToGithub404 } from '../../dist/v1/webTemplates/vite/7.3/plugins/githubUtils.mjs';
import { Readable } from 'node:stream';
import { parseStream } from 'music-metadata';

const fs = new FS();
const handle = await fs.open('/file', 'a+');
await handle.writeFile('hello', 'utf8');
const contents = await handle.readFile('utf8');
// @ts-expect-error File contents cannot be multiplied.
contents.toFixed();
// @ts-expect-error Paths must be strings.
await fs.rename(1, '/file');
const loader = new Loader({ timeout: Infinity, init: { method: 'POST', body: '' } });
(await loader.load()).size.toFixed();
// @ts-expect-error Unsupported response type.
new Loader({ responseType: 'xml' });
const cid = await new IPFSHasher('v0').generate(new Uint8Array());
cid.cidString.toUpperCase();
// @ts-expect-error A CID string is not numeric.
cid.cidString.toFixed();
// @ts-expect-error Only CIDv0 and CIDv1 are supported.
new IPFSHasher('v2');
const psd = await processPsdSolidFilters(new Blob(), [{ id: 'x', matches: /X/g, color: '#fff' }], {
  color: '#000',
});
psd.vectorData[0].opacity.toFixed();
// @ts-expect-error Opacity is numeric.
psd.vectorData[0].opacity.toUpperCase();
const audio = await validateAudioVideo({ buffer: Buffer.alloc(0), parseStream, Readable });
audio.data?.format.duration?.toFixed();
const image = await validateImage({ inputData: new Blob() });
image.data?.width.toFixed();
// @ts-expect-error Expected binary input.
validateImage({ inputData: 'png' });
const plugin = pwa({ manifest: {}, manifestPath: 'manifest.json', filename: 'sw.js', srcDir: '.' });
plugin.name.toUpperCase();
CopyIndexToGithub404().name.toUpperCase();
// @ts-expect-error A service worker filename is required.
pwa({ manifest: {}, manifestPath: 'manifest.json', srcDir: '.' });
