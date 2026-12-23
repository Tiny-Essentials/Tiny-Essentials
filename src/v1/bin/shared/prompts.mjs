/**
 * Agent instructions shared by shell commands and browser hosts.
 * @since — v1.30.16
 */
export const prompts = Object.freeze({
  edit: 'Read with tiny-edit view <file> --json. Locate the declaration with tiny-jsdoc <file> list --name /^symbol$/ --json. Preview replace with --literal --expect 1 --dry-run --diff. Stop on ambiguous matches. Review before applying once without --dry-run, then re-read and test.',
  jsdoc:
    'Inspect tiny-jsdoc <file> list --name /^symbol$/ --json and tiny-edit view <file> --json. For missing blocks use coverage --no-jsdoc. After source edits refresh line numbers. Preview edit without --fix, verify scope and tags, apply once with --fix and repeat list. Leave @since to tiny-check-since.',
  coder:
    'Use tiny-coder --env <file> list, then show <id> or create <title>. Keep credentials out of messages. Use a host model with run() and approve each tool request separately. Inspect JSDoc and preview edits before authorizing write:true. Verify the diff and tests.',
});
