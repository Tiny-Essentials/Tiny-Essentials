import { truncateText, type TruncateTextOptions } from '../../dist/v1/basics/text.mjs';
const options: TruncateTextOptions = {
  position: 'middle',
  prefixRatio: 0.3,
  locale: ['pt-BR'],
  wholeWords: true,
};
const label: string = truncateText('example', 4, options);
// @ts-expect-error Unknown position.
truncateText('example', 4, { position: 'left' });
// @ts-expect-error Limits are numeric.
truncateText('example', '4');
// @ts-expect-error The result is a string.
truncateText('example', 4).toFixed();
