/** @typedef {{group:string}|{name:string,pass:boolean,message?:string}} SuiteEntry */

/**
 * The playground supplies isolated browser observations. The constructor checks
 * also run without a DOM, using the module namespace as the only argument.
 * @param {any} mod TinyScrollbar module namespace.
 * @param {Array<{group:string,name:string,actual:unknown,expected:unknown,error?:string}>} [observations] Measured values.
 * @param {(instance:any)=>void} [observe] Optional monitor for the lifecycle check.
 * @returns {SuiteEntry[]} Ordered report.
 */
export default function runSuite(mod, observations = [], observe) {
  const Bar = mod.default;
  /** @type {SuiteEntry[]} */
  const results = [];
  const group = (name) => results.push({ group: name });
  const check = (name, pass, message) => results.push({ name, pass, message: pass ? '' : message });
  function equal(name, thunk, expected) {
    try {
      const actual = thunk();
      check(name, Object.is(actual, expected), 'Expected ' + expected + ', got ' + actual);
    } catch (error) {
      check(name, false, error.message);
    }
  }
  function throws(name, thunk, expected) {
    equal(
      name,
      () => {
        try {
          thunk();
          return 'no error';
        } catch (error) {
          return error.name;
        }
      },
      expected,
    );
  }
  group('Constructor & presets');
  for (const preset of ['classic', 'simple', 'minimal']) {
    equal(preset + ' shorthand starts unmounted', () => new Bar(preset).mounted, false);
    equal(preset + ' starts without a target', () => new Bar({ preset }).activeElement, null);
  }
  for (const options of [
    { thumbSize: 'auto' },
    { thumbSize: '25%' },
    { thumbSize: 24 },
    { trackInset: 0 },
    { side: 'left', horizontalSide: 'top' },
    { zIndex: -2 },
    { zIndex: 'auto' },
    { trackClick: 'page' },
    { trackClick: 'none' },
    { trackClick: 'jump' },
    { minThumb: 8, maxThumb: 8 },
    { buttons: false, vertical: { buttons: true } },
    { theme: { track: 'transparent', radius: '2px' } },
  ]) {
    equal('Accept ' + JSON.stringify(options), () => new Bar(options).mounted, false);
  }
  group('Invalid options');
  for (const options of [
    { width: 0 },
    { width: -1 },
    { height: 0 },
    { height: -1 },
    { step: 0 },
    { wheelSpeed: -1 },
    { zIndex: 2.5 },
    { side: 'top' },
    { horizontalSide: 'right' },
    { trackClick: 'scroll' },
    { preset: 'unknown' },
    { thumbSize: '0%' },
    { thumbSize: '101%' },
    { thumbSize: -8 },
    { thumbSize: '20px' },
    { minThumb: 45, maxThumb: 20 },
    { buttonSize: 0 },
    { trackInset: -1 },
    { trackThickness: 0 },
    { thumbThickness: -1 },
    { horizontal: { maxThumb: 0 } },
    { vertical: { trackInset: -2 } },
  ])
    throws('Reject ' + JSON.stringify(options), () => new Bar(options), 'RangeError');
  throws('Reject unknown shorthand', () => new Bar('invalid'), 'TypeError');
  throws(
    'Reject nonboolean strict',
    () => Bar.create([], undefined, { strict: 'no' }),
    'TypeError',
  );
  throws('Reject misplaced root', () => Bar.create([{ options: { root: null } }]), 'TypeError');
  group('Lifecycle without a document');
  equal('Missing root leaves instance unmounted', () => new Bar().mount(null).mounted, false);
  equal(
    'Repeated destroy is safe',
    () => {
      const bar = new Bar();
      observe?.(bar);
      bar.destroy();
      bar.destroy();
      return bar.mounted;
    },
    false,
  );
  equal('Empty group has no members', () => Bar.create([]).instances.length, 0);
  let previous = '';
  for (const record of observations) {
    if (record.group !== previous) {
      previous = record.group;
      group(previous);
    }
    equal(
      record.name,
      () => {
        if (record.error) throw new Error(record.error);
        return record.actual;
      },
      record.expected,
    );
  }
  return results;
}
