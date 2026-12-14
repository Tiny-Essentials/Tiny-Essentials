// Run after npm run build. All correctness checks throw on failure.
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { compileFunction } from 'node:vm';
import Filter from '../../dist/v1/libs/text/TinyProcessTextFilter.mjs';
import { runSuite, runMarathon } from '../html/text/TinyProcessTextFilter/marathon.mjs';

const CommonJS = createRequire(import.meta.url)(
  '../../dist/v1/libs/text/TinyProcessTextFilter.cjs',
);
const bundle = readFileSync(
  new URL('../../dist/v1/TinyProcessTextFilter.min.js', import.meta.url),
  'utf8',
);
// Keep RegExp objects and the compiled class in the same realm.
const Webpack = compileFunction(bundle + '\nreturn window.TinyProcessTextFilter;', ['window'])({});
for (const [name, entry] of Object.entries({ ESM: Filter, CommonJS, Webpack })) {
  console.log(name, runSuite(entry), 'checks passed');
}
runMarathon(Filter, { bench: process.argv.includes('--bench') });
console.log('Max RSS (KiB on Linux)', process.resourceUsage().maxRSS);
