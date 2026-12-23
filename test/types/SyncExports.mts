import { expandExports, syncExports } from '../../dist/v1/bin/syncExports.mjs';

const map = expandExports({ './media': { $universal: './dist/{env}/index' } });
const preview = syncExports({ cwd: '.', write: false });
const changed: boolean = preview.changed;
const entry: unknown = map['./media/Browser'];
// @ts-expect-error Expanded entries require narrowing before property access.
map['./media'].browser;
// @ts-expect-error The write flag must be boolean.
syncExports({ write: 'yes' });
