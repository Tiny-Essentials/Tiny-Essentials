import { applyTagOperations, parseSource } from '../../dist/v1/bin/jsdoc/index.mjs';

const block = parseSource('/** @param {string} text */').blocks[0];
const edited = applyTagOperations(
  block,
  [{ op: 'set', tag: 'param', name: 'text', description: 'Input.' }],
  { prefix: '-' },
);
edited.toUpperCase();
// @ts-expect-error A description prefix must be text.
applyTagOperations(block, [], { prefix: 42 });
