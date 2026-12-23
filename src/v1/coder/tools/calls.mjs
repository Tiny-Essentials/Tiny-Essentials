/**
 * @fileoverview Workspace requests accepted by TinyCoder.tool and returned by model adapters.
 * Paths resolve relative to the configured workspace root.
 */

/**
 * Read text or copy a file into the shared attachment collection.
 * @typedef {Object} FileCall
 * @property {'read'|'jsdoc'|'attach'} name Operation to perform.
 * @property {string} file Source file inside the workspace.
 */

/**
 * Apply tiny-edit operations in order to one text file.
 * @typedef {Object} EditCall
 * @property {'edit'} name Select the editor.
 * @property {string} file Existing workspace file.
 * @property {Parameters<typeof import('../../bin/edit/index.mjs').edit>[1]} operations Ordered transformations, such as literal replacements or line insertions.
 * @property {boolean} [write=false] Persist changed text and record edit history. Omit to preview.
 */

/**
 * List shared workspace records across conversations.
 * @typedef {Object} ListCall
 * @property {'history'|'comments'|'tasks'|'attachments'} name Collection to read. Attachment listings contain metadata only.
 */

/**
 * Add a workspace note attributed to the conversation.
 * @typedef {Object} CommentCall
 * @property {'comment'} name Create a comment.
 * @property {string} text Nonempty note text.
 */

/**
 * Create an empty checklist attributed to the conversation.
 * @typedef {Object} TaskCall
 * @property {'task'} name Create a task list.
 * @property {string} title Nonempty checklist title.
 */

/**
 * Compare two directory trees using verifyHash.
 * @typedef {Object} VerifyHashCall
 * @property {'verifyHash'} name Request a comparison report.
 * @property {string} reference Directory containing the expected files.
 * @property {string} target Directory to compare against the reference.
 */

/**
 * Use the name field to select the arguments required by each operation.
 * @typedef {FileCall|EditCall|ListCall|CommentCall|TaskCall|VerifyHashCall} ToolCall
 */
export {};
