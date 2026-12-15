# Binary plugins

> 🏷️ **Since v1.30.9**

All nine commands expose a native Node.js EventEmitter. Import `events` from an
individual API or use the same instance through `binEvents` from
`tiny-essentials/bin/events`. Each installed package instance has its own registry.

## Observe a command

Save this module as `plugin.mjs` in a project with Tiny Essentials installed.

```js
import { binEvents } from 'tiny-essentials/bin/events';

for (const channel of Object.values(binEvents)) {
  channel.on('complete', ({ binary, operation }, result) => {
    if (operation === 'cli') console.error(binary, 'exited with', result);
  });
  channel.on('failure', ({ binary, operation }, error) => {
    console.error(binary, operation, error);
  });
}
```

```sh
node --import ./plugin.mjs ./node_modules/.bin/tiny-check-exports --json
```

Preload the registry before the CLI starts. Keep diagnostics on stderr so stdout
remains machine-readable. Use the same installation for the plugin and command.

## JavaScript API

```js
import { events, checkExports } from 'tiny-essentials/bin/checkExports';

const report = ({ operation }, result) => console.log(operation, result);
events.on('complete', report);
try {
  await checkExports({ cwd: '.' });
} finally {
  events.off('complete', report);
}
```

| Registry key | Main API operation                                           |
| ------------ | ------------------------------------------------------------ |
| checkExports | checkExports                                                 |
| syncExports  | syncExports                                                  |
| checkSince   | checkSince                                                   |
| removeSince  | removeSinceFiles (also called via removeSince)               |
| edit         | edit                                                         |
| traceUsage   | traceUsage                                                   |
| browse       | browse                                                       |
| verifyHash   | verifyHash                                                   |
| jsdoc        | parseSource and JsdocManager methods including load and save |
| fork         | fork                                                         |

Each invocation creates a context with `binary`, `operation` and `args`.
CLI invocations use operation `cli`, the command arguments and a numeric exit code.
API calls use the supplied arguments and the returned value, awaiting promise settlement.
The same context object identifies a call across events, including concurrent calls.
Nested operations can emit their own events. Filter by operation to count only CLI runs.
Low-level helper exports have no general lifecycle guarantee.

| Event    | Listener arguments | Timing                                                                 |
| -------- | ------------------ | ---------------------------------------------------------------------- |
| start    | context            | Before the operation body                                              |
| complete | context, result    | Normal return, including a nonzero exit code or a report with findings |
| failure  | context, error     | A throw or rejection escaping the operation, before propagation        |

Listeners run synchronously in registration order. Handle plugin errors locally.
A thrown listener can interrupt the command and returned promises are ignored.
Treat arguments and results as read-only. They may include source text or private paths.
Use `once` for one invocation or `off` to detach a long-lived plugin.
