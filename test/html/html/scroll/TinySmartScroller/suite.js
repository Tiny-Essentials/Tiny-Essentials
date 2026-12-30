/**
 * Verify public behavior in isolated fixtures supplied by the playground.
 * @param {any} SmartScroller Scroller constructor.
 * @param {(test:Function)=>void} withFixture Runs a check in an isolated scroll panel.
 * @returns {{name:string,pass:boolean,message?:string}[]} Results for the checks dialog.
 */
export default function runSuite(SmartScroller, withFixture) {
  const results = [];
  function check(name, options, read, expected) {
    withFixture((fixture) => {
      let reader;
      try {
        reader = new SmartScroller(fixture.panel, options);
        const actual = read(reader, fixture);
        results.push({
          name,
          pass: actual === expected,
          message: actual === expected ? '' : 'Expected ' + expected + ', got ' + actual,
        });
      } catch (error) {
        results.push({ name, pass: false, message: error.message });
      } finally {
        reader?.destroy();
      }
    });
  }
  check('Default start at top', {}, (s) => s.isAtTop(), true);
  check(
    'Start at bottom without following',
    { initialPosition: 'bottom', autoScrollBottom: false },
    (s) => s.isAtBottom(),
    true,
  );
  check('Keep restored position', { initialPosition: 'preserve' }, (_, p) => p.offset(), 50);
  check(
    'Initial bottom distance',
    { initialPosition: 'bottom' },
    (s) => s.getLastKnownScrollBottomOffset(),
    0,
  );
  check('Initial visibility', {}, (s, p) => s.isVisible(p.item), true);
  check('Default direction', {}, (s) => s.correctionDirection, 'top-to-bottom');
  check(
    'Reverse direction',
    { correctionDirection: 'bottom-to-top' },
    (s) => s.correctionDirection,
    'bottom-to-top',
  );
  check(
    'Live direction change',
    {},
    (s) => {
      s.correctionDirection = 'center';
      return s.correctionDirection;
    },
    'center',
  );
  check(
    'Center the selected item at the pointer',
    { correctionDirection: 'center' },
    (_, fixture) => {
      fixture.click();
      return fixture.center();
    },
    30,
  );
  check(
    'Keep the pointer reference on image resize',
    { correctionDirection: 'center' },
    (_, fixture) => {
      fixture.click();
      fixture.resize();
      return fixture.center();
    },
    30,
  );
  check(
    'Keep the top offset on image resize',
    { initialPosition: 'preserve', preservePositionOnly: true },
    (_, fixture) => {
      fixture.resize();
      return fixture.offset();
    },
    50,
  );
  check(
    'Center with position only',
    { correctionDirection: 'center', preservePositionOnly: true },
    (_, fixture) => {
      fixture.click();
      return fixture.center();
    },
    30,
  );
  check('Position only is opt-in', {}, (s) => s.preservePositionOnly, false);
  check(
    'Switch position only',
    {},
    (s) => {
      s.preservePositionOnly = true;
      return s.preservePositionOnly;
    },
    true,
  );
  check(
    'Reject an invalid direction',
    {},
    (s) => {
      try {
        s.correctionDirection = 'left';
      } catch (error) {
        return error.name;
      }
      return 'accepted';
    },
    'TypeError',
  );
  check('No bottom following', { autoScrollBottom: false }, (s) => s.isScrollPaused(), true);
  check(
    'Update boundary',
    {},
    (s) => {
      s.setExtraScrollBoundary(42);
      return s.getExtraScrollBoundary();
    },
    42,
  );
  check(
    'Destroy twice safely',
    {},
    (s) => {
      s.destroy();
      s.destroy();
      return s.isDestroyed();
    },
    true,
  );
  return results;
}
