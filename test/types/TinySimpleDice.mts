import TinySimpleDice from '../../dist/v1/libs/math/TinySimpleDice.mjs';

const { modifiers } = TinySimpleDice.parseString('1d6+(1|2)');
const result = TinySimpleDice.applyModifiers([3], modifiers);
result.final.toFixed();
result.steps[0].rawTokens[0].toUpperCase();
// @ts-expect-error A total is numeric.
result.final.trim();
// @ts-expect-error Dice modifiers require the original expression.
TinySimpleDice.applyModifiers([3], [{ expression: '1d6' }]);

const limits = { maxDiceCount: 3 };
const limited = TinySimpleDice.parseString('2d6+d8', limits);
TinySimpleDice.applyModifiers([1, 2, 3], limited.modifiers, limits).final.toFixed();
TinySimpleDice.replaceValues('d6', [1], limits).toUpperCase();
TinySimpleDice.tokenizeValues('d6', [1], limits).text.toUpperCase();
// @ts-expect-error Dice counts must be numeric.
TinySimpleDice.parseString('d6', { maxDiceCount: '3' });
// @ts-expect-error Pass an options object, not a bare number.
TinySimpleDice.applyModifiers([], modifiers, 3);
