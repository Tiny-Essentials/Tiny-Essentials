import browse, { events } from '../../dist/v1/bin/browse.mjs';
const page = browse('array', { group: 'basics', exact: true, limit: 1, offset: 0 });
page.matches[0].symbols.map((name) => name.toUpperCase());
events.on('start', (ctx) => ctx.binary.toUpperCase());
// @ts-expect-error Unknown event
events.on('search', () => {});
// @ts-expect-error Numeric limit required
browse('', { limit: '1' });
// @ts-expect-error Symbol names are strings
page.matches[0].symbols[0].toFixed();
