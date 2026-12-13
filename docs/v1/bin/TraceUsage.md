# Trace Usage (`tiny-trace-usage`)

> **Beta.** The command is published as a beta: the interface may change in a backwards
> incompatible way. Every run prints a `beta` warning on stderr and `--version` reports
> `1.0.0-beta`; the exit code is never affected.

`tiny-trace-usage` answers a single question: **what does this function need in order to run?**

Given one or more JavaScript files and, optionally, the name of the functions to start from, it walks
the dependency graph and reports every file, import and external module that takes part in the
selected code.

```bash
npx tiny-trace-usage src/index.mjs                          # every function of the file
npx tiny-trace-usage src/index.mjs --function example1      # a single function
npx tiny-trace-usage src/a.mjs src/b.mjs -f run -f main     # more than one file and function
npx tiny-trace-usage src/index.mjs --only files,imports     # pick the sections
npx tiny-trace-usage src/index.mjs --json                   # machine readable report
```

## What the report shows

1. **Files** — every file that belongs to the root of the traced function, with the declarations
   that were reached and the line range each one occupies. When a declaration has a JSDoc block the
   range starts at the `/**` of the block and the entry is marked `(with JSDoc)`.
2. **Summary** — how many internal files, external modules and Node builtins feed the script.
3. **Imports** — every import used by the reached declarations, with the specifier, the line range
   of the statement and the local names it binds.
4. **External modules** — the packages that live in `node_modules`, printed with the special
   `@node_modules/<name>` prefix.
5. **Node builtins** — `node:fs`, `node:path`, ... printed with the `@node:` prefix.
6. **Source** — opt-in (`--source` or `--only source`). Prints the full source of every detected
   declaration, JSDoc included, so the whole root of the script can be read in one place.

When a chain reaches a package the path is rendered as `@node_modules/module-name`, so a
`file1 → file2 → node_modules` chain is immediately visible in the output.

## Options

| Option             | Description                                                                                                               |
| :----------------- | :------------------------------------------------------------------------------------------------------------------------ |
| `--function`, `-f` | Function to trace. Repeatable. Default: every top-level declaration of the given files.                                   |
| `--only <list>`    | Comma separated sections to print. Default: all. Values: `files`, `counts`, `imports`, `externals`, `builtins`, `source`. |
| `--hide <list>`    | Comma separated sections to hide.                                                                                         |
| `--ext <list>`     | Extensions tried when an import has no extension. Comma separated. Default: `.mjs,.js,.cjs,.mts,.cts,.ts,.jsx,.tsx`.      |
| `--kind <kind>`    | Only declarations of this kind. Repeatable, comma separated, aliases accepted.                                            |
| `--not-kind <k>`   | Exclude this kind. Repeatable.                                                                                            |
| `--name <pat>`     | Substring or `/regex/` matched against the declaration name.                                                              |
| `--in <name>`      | Only declarations nested in this scope.                                                                                   |
| `--modifier <m>`   | The declaration must carry this modifier.                                                                                 |
| `--source`         | Also print the source of every detected item. Off by default.                                                             |
| `--no-ranges`      | Do not print the line range of each declaration.                                                                          |
| `--json`           | Print the report as JSON.                                                                                                 |
| `--quiet`          | Only print errors.                                                                                                        |
| `--no-color`       | Disable ANSI colors.                                                                                                      |
| `--cwd <dir>`      | Base folder of the report. Default: the current folder.                                                                   |
| `--help`, `-h`     | Show the help message.                                                                                                    |
| `--version`, `-v`  | Show the version of the command.                                                                                          |

## Filtering the declarations

`--kind`, `--not-kind`, `--name`, `--in` and `--modifier` accept the same query language as
[`tiny-jsdoc`](./JsDoc-Manager.md) — the full reference is [**The filter language**](./Filters.md).
Files left without declarations are dropped from the report.

```bash
npx tiny-trace-usage src/index.mjs --kind function
npx tiny-trace-usage src/index.mjs --kind class --name Router
npx tiny-trace-usage src/index.mjs --not-kind const
```

The filter is applied **after** the trace, to the declarations it reached: it narrows the report,
it never changes which files are visited. A filter that matches nothing prints an empty report and
exits with `0`.

> **`--in` is different here.** The tracer only reports top-level declarations, so there is no
> enclosing scope to match against. `--in <name>` therefore keeps the declarations whose **own**
> name is `<name>`, which is the only useful meaning for a flat list.

## Exit codes

| Code | Meaning                                                    |
| :--: | :--------------------------------------------------------- |
| `0`  | The trace finished.                                        |
| `1`  | A requested function was not found.                        |
| `2`  | The command could not run (no file, unreadable file, ...). |

## How the trace works

The command never evaluates the file it inspects. It tokenizes the source, extracts the top-level
declarations and the `import` / `export ... from` statements, and then follows two kinds of edges:

- **local** — an identifier used by the body that matches another top-level declaration of the same
  file;
- **import** — an identifier used by the body that was bound by an `import` statement, which pulls
  the target module into the graph.

Each requested name must exist in at least one entry file. The command reports missing names
with exit code `1` before printing the graph. Output filters apply after name resolution.
`--quiet` suppresses JSON output too, and `--no-ranges` also applies to source headings.

The tracer follows local helpers recursively and merges requests for different exports of the
same module. Cycles terminate when no new names are requested. A shared module appears once.
For namespace imports, a static access such as `api.read()` selects the named member. Passing
the namespace itself or indexing it dynamically can include the entire target module.

The token-based analysis recognizes template substitutions, simple function and arrow parameters,
and comma-separated variable names. Nested scopes and destructuring can still produce imprecise
results.
