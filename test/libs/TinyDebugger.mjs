/*
 * Covers the TinyDebugger timestamp options:
 *
 * - `useLogTimestamp` prepends a timestamp rendered in the local timezone.
 * - `formatLogTimestamp` lets the developer render the timestamp however they want.
 */

import { TestRunner, section } from './_helpers.mjs';

/**
 * Builds a console stub that records every call.
 *
 * @returns {{ calls: any[][], logger: Partial<Console> }}
 */
const createLogger = () => {
  /** @type {any[][]} */
  const calls = [];
  /** @param {...any} args */
  const push = (...args) => calls.push(args);
  return {
    calls,
    logger: {
      log: push,
      info: push,
      warn: push,
      error: push,
      debug: push,
    },
  };
};

/**
 * Runs the TinyDebugger test-suite.
 *
 * @returns {Promise<number>} The amount of failed checks.
 */
const testTinyDebugger = async () => {
  const t = new TestRunner('TinyDebugger');
  const { default: TinyDebugger } = await import('../../dist/v1/libs/tools/TinyDebugger.mjs');

  section('TinyDebugger - configuration logs');

  const { default: TinyRouter } = await import('../../dist/v1/libs/router/TinyRouter.mjs');
  for (const Debugger of [TinyDebugger, TinyRouter]) {
    for (const logConfigChanges of [undefined, false, true]) {
      const { logger, calls } = createLogger();
      const instance = new Debugger({ logger, id: 'APP', debugMode: true, logConfigChanges });
      const label = `${Debugger.name} logConfigChanges=${logConfigChanges}`;
      t.equal(calls.length, logConfigChanges ? 2 : 0, `${label} initialization`);
      const modes = [];
      instance.on('setDebugMode', (mode) => modes.push(mode));
      instance.debugMode = false;
      instance.debugMode = true;
      instance.useLogColors = false;
      instance.useLogTimestamp = true;
      t.deepEqual(modes, [false, true], `${label} preserves setting events`);
      t.equal(calls.length, logConfigChanges ? 5 : 0, `${label} setting changes`);
      instance.log('warn', 'application warning');
      t.ok(calls.at(-1)?.includes('application warning'), `${label} preserves warnings`);
    }
  }
  t.throws(
    () => new TinyDebugger({ logger: console, id: 'APP', debugMode: true, logConfigChanges: 1 }),
    'Rejects non-boolean logConfigChanges',
  );

  section('TinyDebugger - timestamp', '🕒');

  const disabled = createLogger();
  const noTimestamp = new TinyDebugger({
    logger: disabled.logger,
    id: 'APP',
    debugMode: true,
  });
  disabled.calls.length = 0;
  noTimestamp.log('info', 'hello');
  t.equal(disabled.calls[0][0], 'APP', 'Does not add a timestamp by default');

  const enabled = createLogger();
  const withTimestamp = new TinyDebugger({
    logger: enabled.logger,
    id: 'APP',
    debugMode: true,
    useLogTimestamp: true,
  });
  enabled.calls.length = 0;
  withTimestamp.log('info', 'hello');
  t.ok(
    /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}\.\d{3} APP$/.test(enabled.calls[0][0]),
    'Prefixes the log with a local timestamp',
  );

  const custom = createLogger();
  const customFormatter = new TinyDebugger({
    logger: custom.logger,
    id: 'APP',
    debugMode: true,
    useLogTimestamp: true,
    formatLogTimestamp: (date, formatted) => `<${formatted}>`,
  });
  custom.calls.length = 0;
  customFormatter.log('info', 'hello');
  t.ok(
    /^<\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}\.\d{3}> APP$/.test(custom.calls[0][0]),
    'Uses the custom formatter',
  );

  section('TinyDebugger - timestamp accessors', '🔧');

  const toggled = createLogger();
  const runtime = new TinyDebugger({ logger: toggled.logger, id: 'APP', debugMode: true });
  runtime.useLogTimestamp = true;
  toggled.calls.length = 0;
  runtime.log('info', 'x');
  t.ok(/^\d{4}-/.test(toggled.calls[0][0]), 'Enables the timestamp at runtime');

  runtime.useLogTimestamp = false;
  toggled.calls.length = 0;
  runtime.log('info', 'x');
  t.equal(toggled.calls[0][0], 'APP', 'Disables the timestamp at runtime');

  runtime.formatLogTimestamp = () => 'CUSTOM';
  t.equal(typeof runtime.formatLogTimestamp, 'function', 'Exposes the custom formatter');

  section('TinyDebugger - validation', '🛡️');

  t.throws(
    () =>
      new TinyDebugger({ logger: toggled.logger, id: 'A', debugMode: true, useLogTimestamp: 1 }),
    'Rejects a non-boolean useLogTimestamp',
  );
  t.throws(
    () =>
      new TinyDebugger({
        logger: toggled.logger,
        id: 'A',
        debugMode: true,
        formatLogTimestamp: 'nope',
      }),
    'Rejects a non-function formatLogTimestamp',
  );

  return t.summary();
};

export default testTinyDebugger;
