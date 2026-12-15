import HtmlEscape from '../../dist/v1/libs/text/TinyProcessTextFilter/plugins/HtmlEscape.mjs';
import Filter from '../../dist/v1/libs/text/TinyProcessTextFilter.mjs';
import { testFilter } from '../html/text/TinyProcessTextFilter/suite.mjs';
import { TestRunner } from './_helpers.mjs';

export default async function testProcessTextFilter() {
  const t = new TestRunner('TinyProcessTextFilter');
  testFilter(Filter, t, HtmlEscape);
  return t.summary();
}
