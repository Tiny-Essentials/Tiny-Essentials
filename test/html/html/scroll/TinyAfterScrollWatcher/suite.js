/**
 * Run each public API check with independent targets and subscriptions.
 * @param {any} Watcher TinyAfterScrollWatcher constructor.
 * @param {() => Element} createTarget Detached element factory.
 * @param {(target:Element) => void} scroll Dispatch one scroll.
 * @param {() => any} createScrollbar TinyScrollbar factory.
 * @returns {Promise<Array<{name:string,pass:boolean,message?:string}>>}
 */
export default async function runSuite(Watcher, createTarget, scroll, createScrollbar) {
  const results = [];
  const settle = () => new Promise((resolve) => setTimeout(resolve, 45));
  async function check(name, expected, scenario) {
    const target = createTarget();
    const instances = [];
    const watch = (options = 10) => {
      const instance = new Watcher(target, options);
      instances.push(instance);
      return instance;
    };
    try {
      const actual = await scenario(watch, () => scroll(target), target);
      results.push({
        name,
        pass: expected === actual,
        message: expected === actual ? '' : 'Expected ' + expected + ', got ' + actual,
      });
    } catch (error) {
      results.push({ name, pass: false, message: error.message });
    } finally {
      for (const instance of instances) instance.destroy();
    }
  }
  await check('Default delay', 100, (watch) => watch({}).inactivityTime);
  await check('Numeric delay', 50, (watch) => watch(50).inactivityTime);
  await check('Update inactivityTime', 75, (watch) => {
    const w = watch({ inactivityTime: 30 });
    w.inactivityTime = 75;
    return w.inactivityTime;
  });
  for (const value of [0, -1, Infinity, NaN, '12', null]) {
    await check('Reject ' + JSON.stringify(String(value)) + ' in both forms', 2, (watch) => {
      let rejected = 0;
      for (const option of [value, { inactivityTime: value }]) {
        try {
          watch(option);
        } catch (error) {
          if (error.name === 'TypeError') rejected++;
        }
      }
      return rejected;
    });
  }
  await check(
    'Original scroll target',
    true,
    (watch, fire, target) => watch().scrollTarget === target,
  );
  await check('One stop per burst', '3,1', async (watch, fire) => {
    const w = watch();
    let events = 0,
      stops = 0;
    w.onScroll(() => events++);
    w.onStop(() => stops++);
    fire();
    fire();
    fire();
    await settle();
    return [events, stops].join();
  });
  await check('Stop before queued tasks', 'stop,C,B,A', async (watch, fire) => {
    const w = watch(),
      order = [];
    for (const label of ['A', 'B', 'C']) w.doAfterScroll(() => order.push(label));
    w.onStop(() => order.push('stop'));
    fire();
    await settle();
    return order.join();
  });
  await check('Defer newly queued work', '1,0,1', async (watch, fire) => {
    const w = watch();
    let calls = 0;
    w.doAfterScroll(() => w.doAfterScroll(() => calls++));
    fire();
    await settle();
    const first = [w.afterScrollQueueSize, calls];
    fire();
    await settle();
    return [...first, calls].join();
  });
  await check('Detach scroll and stop listeners', 0, async (watch, fire) => {
    const w = watch();
    let calls = 0;
    const fn = () => calls++;
    w.onScroll(fn);
    w.onStop(fn);
    w.offScroll(fn);
    w.offStop(fn);
    fire();
    await settle();
    return calls;
  });
  await check('Shared listener isolation', 1, (watch, fire) => {
    const a = watch(),
      b = watch();
    let calls = 0;
    const fn = () => calls++;
    a.onScroll(fn);
    b.onScroll(fn);
    a.destroy();
    fire();
    return calls;
  });
  await check('Destroy cancels pending work', 0, async (watch, fire) => {
    const w = watch();
    let calls = 0;
    w.onStop(() => calls++);
    w.doAfterScroll(() => calls++);
    fire();
    w.destroy();
    w.destroy();
    await settle();
    return calls;
  });
  await check('Queued work waits for movement', 1, async (watch) => {
    const w = watch();
    w.doAfterScroll(() => {});
    await settle();
    return w.afterScrollQueueSize;
  });
  await check('Reject invalid delay updates', 10, (watch) => {
    const w = watch();
    try {
      w.inactivityTime = 0;
    } catch (error) {
      if (error.name === 'TypeError') return w.inactivityTime;
      throw error;
    }
    return 'accepted';
  });
  await check('Hold through both thumb releases', '0,0,0,1', async (watch, fire, target) => {
    const scrollbar = createScrollbar();
    const control = { target, axis: 'vertical' };
    let w;
    try {
      w = watch({ scrollbar, inactivityTime: 10 });
      let stops = 0;
      w.onStop(() => stops++);
      const horizontal = { target, axis: 'horizontal' };
      scrollbar.emit('dragStart', control, {});
      scrollbar.emit('dragEnd', control, 1);
      await settle();
      const counts = [stops];
      scrollbar.emit('dragStart', control, {});
      scrollbar.emit('dragStart', horizontal, {});
      fire();
      await settle();
      counts.push(stops);
      scrollbar.emit('dragEnd', control, 1);
      await settle();
      counts.push(stops);
      scrollbar.emit('dragEnd', horizontal, 2);
      await settle();
      return [...counts, stops].join();
    } finally {
      w?.destroy();
      scrollbar.destroy();
    }
  });
  return results;
}
