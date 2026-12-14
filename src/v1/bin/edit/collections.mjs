/**
 * Share comment and task operations between the CLI and JavaScript API.
 * @fileoverview Local comments and task lists managed by tiny-edit.
 */
import { randomUUID } from 'node:crypto';
import { existsSync, lstatSync, readdirSync, readFileSync, unlinkSync } from 'node:fs';
import { resolve } from 'node:path';
import { has, value } from './args.mjs';
import { writeFileAtomic } from './io.mjs';

/**
 * One entry in a checklist.
 * @typedef {{id:string, text:string, done:boolean}} TaskItem - Stable item ID, editable text and completion state.
 */
/**
 * Fields shared by comments and lists.
 * @typedef {{id:string, author:string, createdAt:string}} Metadata - Record ID, author and ISO creation timestamp.
 */
/**
 * A project note stored as a single JSON document.
 * @typedef {Metadata & {text:string}} Comment - Comment text and its original attribution.
 */
/**
 * A checklist stored independently of other lists.
 * @typedef {Metadata & {title:string,description:string,items:TaskItem[]}} TaskList - List metadata, title, description and ordered items.
 */

const uuid = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/;

/**
 * Reject missing or blank input without trimming stored text.
 * @param {string} input - Text supplied by the caller.
 * @param {string} label - Field name to include in the error.
 * @returns {string} - Original text with whitespace preserved.
 */
function required(input, label) {
  if (!input?.trim()) throw new Error('Missing ' + label);
  return input;
}

/**
 * Format a record with the IDs needed for subsequent commands.
 * @param {Comment|TaskList} record - Comment or task list to display.
 * @returns {string} - Human-readable text with item checkboxes for lists.
 */
function format(record) {
  const header = `${record.id}  ${record.createdAt}  ${record.author}`;
  if ('text' in record) return header + '  ' + record.text;
  return [
    header + '  ' + record.title,
    record.description,
    ...record.items.map((item) => `  [${item.done ? 'x' : ' '}] ${item.id}  ${item.text}`),
  ]
    .filter(Boolean)
    .join('\n');
}

/**
 * Apply one change to a task list.
 * @param {TaskList} list - Checklist to update in place.
 * @param {string} action - Item operation to perform.
 * @param {string[]} params - New text for additions, otherwise the item ID and any replacement text.
 */
function changeItem(list, action, params) {
  if (action === 'add') {
    list.items.push({ id: randomUUID(), text: required(params[0], 'item text'), done: false });
    return;
  }
  const [id, text] = params;
  const item = list.items.find((entry) => entry.id === id);
  if (!item) throw new Error('Item not found: ' + id);
  switch (action) {
    case 'edit':
      item.text = required(text, 'item text');
      break;
    case 'remove':
      list.items.splice(list.items.indexOf(item), 1);
      break;
    case 'done':
    case 'undone':
      item.done = action === 'done';
      break;
    default:
      throw new Error('Unknown task action: ' + action);
  }
}

/**
 * Control how a collection reads and saves records.
 * @typedef {Object} CollectionOptions - Directory, author, path guard and write policy.
 * @property {string} [dir] Collection directory relative to the working directory, or absolute.
 * @property {boolean} [write] Persist changes only when explicitly true.
 * @property {string} [author] Author of new records.
 * @property {(path:string)=>string} [guard] Optional path guard from createSandbox.
 */

/**
 * Shared storage for one record type. Reads always reflect the current disk state.
 * @template {Comment|TaskList} T - Record shape stored in each file.
 * @param {'comments'|'tasks'} kind - Collection that determines the default folder and filename prefix.
 * @param {CollectionOptions} options - Directory, author and access policy for this collection.
 */
function storage(kind, { dir, write, author, guard = (path) => path }) {
  const folder = resolve(dir || '.tiny-edit-' + kind);
  const prefix = kind === 'tasks' ? 'task-' : 'comment-';
  /**
   * Resolve a record path through the configured guard.
   * @param {string} id - Full record ID.
   * @returns {string} Guarded absolute filename.
   */
  const pathFor = (id) => guard(resolve(guard(folder), prefix + id + '.json'));
  /**
   * Load one regular file and verify its identity and record shape.
   * @param {string} id - Full record ID.
   * @returns {T} - Saved comment or checklist.
   */
  function show(id) {
    if (!uuid.test(id)) throw new Error('Invalid ID: ' + id);
    const path = pathFor(id);
    if (!lstatSync(path, { throwIfNoEntry: false })?.isFile())
      throw new Error('Record not found: ' + id);
    const record = JSON.parse(readFileSync(path, 'utf8'));
    if (
      record?.id !== id ||
      (kind === 'tasks' ? !Array.isArray(record.items) : !('text' in record))
    )
      throw new Error('Invalid record: ' + path);
    return record;
  }
  /**
   * Read the files belonging to this collection.
   * @returns {T[]} Records ordered by creation time, newest first.
   */
  function list() {
    const path = guard(folder);
    return (existsSync(path) ? readdirSync(path) : [])
      .filter((name) => name.startsWith(prefix) && name.endsWith('.json'))
      .map((name) => name.slice(prefix.length, -5))
      .filter((id) => uuid.test(id))
      .map(show)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }
  /**
   * Attribute a new record to the specified author or system user.
   * @returns {Metadata} New record identity and attribution.
   */
  function metadata() {
    return {
      id: randomUUID(),
      createdAt: new Date().toISOString(),
      author: required(author ?? process.env.USER ?? process.env.USERNAME ?? 'anonymous', 'author'),
    };
  }
  /**
   * Return the proposed record and persist it only when writes are enabled.
   * @param {T} record - Complete record to preview or save.
   * @returns {T} Proposed or saved record.
   */
  function save(record) {
    const path = pathFor(record.id);
    if (write === true) writeFileAtomic(path, JSON.stringify(record, null, 2) + '\n');
    return record;
  }
  /**
   * Read the record before optionally deleting its file.
   * @param {string} id - Full ID of the record to delete.
   * @returns {T} Record as it appeared before deletion.
   */
  function remove(id) {
    const record = show(id);
    if (write === true) unlinkSync(pathFor(id));
    return record;
  }
  return { list, show, metadata, save, delete: remove };
}

/**
 * Open project comments. Mutations return a preview unless write is true.
 * @param {CollectionOptions} [options] Storage and attribution settings.
 * @since — v1.30.9
 */
export function comments(options = {}) {
  const store =
    /**
     * Restrict record operations to project comments.
     * @type {ReturnType<typeof storage<Comment>>} - Storage for comment records.
     */ (storage('comments', options));
  return {
    list: store.list,
    show: store.show,
    delete: store.delete,
    /**
     * Create a comment with a new ID and creation time.
     * @param {string} text Comment body.
     * @returns {Comment} New comment.
     */
    add(text) {
      return store.save({ ...store.metadata(), text: required(text, 'comment') });
    },
    /**
     * Replace a comment body while preserving its original metadata.
     * @param {string} id Comment ID.
     * @param {string} text Replacement body.
     * @returns {Comment} Updated comment.
     */
    edit(id, text) {
      return store.save({ ...store.show(id), text: required(text, 'comment') });
    },
  };
}

/**
 * Open task lists. Item operations return the entire resulting list.
 * @param {CollectionOptions} [options] Storage and attribution settings. Writes default to false.
 * @since — v1.30.9
 */
export function tasks(options = {}) {
  const store =
    /**
     * Keep each checklist in its own file.
     * @type {ReturnType<typeof storage<TaskList>>} - Storage for task list records.
     */ (storage('tasks', options));
  /**
   * Load a list and apply a single item operation.
   * @param {string} id List ID.
   * @param {string} action Item operation.
   * @param {string[]} params Item arguments.
   * @returns {TaskList} List after the item operation.
   */
  function update(id, action, ...params) {
    const list = store.show(id);
    changeItem(list, action, params);
    return store.save(list);
  }
  return {
    list: store.list,
    show: store.show,
    delete: store.delete,
    /**
     * Create an empty checklist with a new ID.
     * @param {string} title List title.
     * @param {string} [description] List description.
     * @returns {TaskList} Newly created list.
     */
    create(title, description = '') {
      return store.save({
        ...store.metadata(),
        title: required(title, '--title'),
        description,
        items: [],
      });
    },
    /**
     * Append an unchecked item with a stable ID.
     * @param {string} id List ID.
     * @param {string} text Item text.
     * @returns {TaskList} Complete list after the change.
     */
    add(id, text) {
      return update(id, 'add', text);
    },
    /**
     * Replace item text without changing its completion state.
     * @param {string} id List ID.
     * @param {string} item Item ID.
     * @param {string} text Replacement text.
     * @returns {TaskList} Complete list after the change.
     */
    edit(id, item, text) {
      return update(id, 'edit', item, text);
    },
    /**
     * Mark the selected item as complete.
     * @param {string} id List ID.
     * @param {string} item Item ID.
     * @returns {TaskList} Complete list after the change.
     */
    done(id, item) {
      return update(id, 'done', item);
    },
    /**
     * Reopen a completed item.
     * @param {string} id List ID.
     * @param {string} item Item ID.
     * @returns {TaskList} Complete list after the change.
     */
    undone(id, item) {
      return update(id, 'undone', item);
    },
    /**
     * Remove one item while retaining the list and its other items.
     * @param {string} id List ID.
     * @param {string} item Item ID.
     * @returns {TaskList} Complete list after the change.
     */
    remove(id, item) {
      return update(id, 'remove', item);
    },
  };
}

/**
 * Run a comments or tasks command. Only generated names belong to the collection.
 * @param {{args:import('./args.mjs').ParsedArgs,json:boolean,quiet:boolean}} context - Parsed arguments and output preferences.
 * @param {string|undefined} configuredDir - Project directory setting before command-line overrides.
 * @param {(path:string)=>string} guard - Resolve and authorize a collection path.
 * @returns {number} Exit code.
 * @since — v1.30.9
 */
export function collectionCommand({ args, json, quiet }, configuredDir, guard) {
  const kind = args.command;
  const isTasks = kind === 'tasks';
  const flag = '--' + kind;
  for (const name of [flag, '--title', '--description', '--author']) {
    if (args.flags.has(name)) throw new Error('Missing value for ' + name);
  }
  const folder = value(args, flag) ?? configuredDir;
  const [action = 'list', ...params] = args.positional;
  const arity = new Map([
    ['list', 0],
    ['show', 1],
    ['delete', 1],
    ['add', isTasks ? 2 : 1],
    ['edit', isTasks ? 3 : 2],
  ]);
  if (isTasks) arity.set('create', 0).set('done', 2).set('undone', 2).set('remove', 2);
  if (arity.get(action) !== params.length)
    throw new Error(`Invalid ${kind} ${action} arguments. See --help.`);
  const mutation = action !== 'show' && action !== 'list';
  const check = mutation && has(args, '--check');
  const dryRun = mutation && has(args, '--dry-run');
  const options = { dir: folder, guard, author: value(args, '--author'), write: !dryRun && !check };
  const collection = isTasks ? tasks(options) : comments(options);
  if (action === 'list') {
    const records = collection.list();
    if (json) console.log(JSON.stringify(records, null, 2));
    else if (!quiet) console.log(records.map(format).join('\n') || 'No ' + kind + '.');
    return 0;
  }
  const record =
    action === 'create' && 'create' in collection
      ? collection.create(value(args, '--title'), value(args, '--description'))
      : collection[action](...params);
  if (json)
    console.log(JSON.stringify(mutation ? { action, dryRun, check, record } : record, null, 2));
  else if (!quiet) console.log((check || dryRun ? 'Preview ' : '') + action + ' ' + format(record));
  return check ? 1 : 0;
}
