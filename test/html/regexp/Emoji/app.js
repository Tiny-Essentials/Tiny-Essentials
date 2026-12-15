import * as emoji from '/src/v1/regexp/Emoji.mjs';

window.emoji = emoji;
const text = document.querySelector('#text');
const strict = document.querySelector('#strict');
const matches = document.querySelector('#matches');

function render() {
  matches.textContent = JSON.stringify(emoji.parseEmojis(text.value, strict.checked), null, 2);
}

document.addEventListener('input', render);
render();
