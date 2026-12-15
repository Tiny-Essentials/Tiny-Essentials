import HtmlEscape from '/src/v1/libs/text/TinyProcessTextFilter/plugins/HtmlEscape.mjs';
import Filter from '/src/v1/libs/text/TinyProcessTextFilter.mjs';
import { runMarathon, runSuite } from './marathon.mjs';

self.onmessage = async ({ data }) => {
  const log = (...parts) => self.postMessage({ log: parts.join(' ') });
  try {
    log('Source', runSuite(Filter, HtmlEscape), 'checks passed');
    if (data.bundles) {
      const { default: compiled } = await import('/dist/v1/libs/text/TinyProcessTextFilter.mjs');
      const plugin =
        await import('/dist/v1/libs/text/TinyProcessTextFilter/plugins/HtmlEscape.mjs');
      log('ESM', runSuite(compiled, plugin.default), 'checks passed');
      // The classic bundle exports the constructor on window.
      self.window = self;
      await import('/dist/v1/TinyProcessTextFilter.min.js');
      await import('/dist/v1/HtmlEscape.min.js');
      log('Webpack', runSuite(self.TinyProcessTextFilter, self.HtmlEscape), 'checks passed');
    }
    runMarathon(Filter, {
      bench: data.bench,
      log,
      progress: (stage, done, total) => self.postMessage({ stage, done, total }),
    });
    self.postMessage({ finished: true });
  } catch (error) {
    self.postMessage({ error: error.stack || error.message });
  }
};
