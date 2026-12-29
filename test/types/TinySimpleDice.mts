import TinySimpleDice from '../../dist/v1/libs/math/TinySimpleDice.mjs';

const { modifiers } = TinySimpleDice.parseString('1d6+(1|2)');
const result = TinySimpleDice.applyModifiers([3], modifiers);
result.final.toFixed();
result.steps[0].rawTokens[0].toUpperCase();
// @ts-expect-error A total is numeric.
result.final.trim();
// @ts-expect-error Dice modifiers require the original expression.
TinySimpleDice.applyModifiers([3], [{ expression: '1d6' }]);
