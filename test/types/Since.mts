import checkSince, { inspectFile } from '../../dist/v1/bin/checkSince.mjs';
import removeSince from '../../dist/v1/bin/removeSince.mjs';

const options = {
  src: 'docs',
  markdownFormat: 'Since {version}',
  extensions: ['md', 'markdown'],
  query: { kind: ['markdown'] },
};
const report = checkSince(options);
if ('missing' in report) report.missing.map((entry) => entry.symbol.toUpperCase());
inspectFile('Guide.md', { markdownFormat: options.markdownFormat })[0].name.toUpperCase();
removeSince(options).total.toFixed();
// @ts-expect-error Removal counts are numbers
removeSince(options).total.toUpperCase();
// @ts-expect-error Extensions must be an array
checkSince({ extensions: 'md' });
// @ts-expect-error Markdown templates must be strings
removeSince({ markdownFormat: 1 });
// @ts-expect-error Markdown templates must be strings
checkSince({ markdownFormat: false });
