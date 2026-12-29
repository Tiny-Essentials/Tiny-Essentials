import TinyScrollbar from '/src/v1/libs/html/scroll/TinyScrollbar.mjs';
const panel = document.querySelector('section');
for (let i = 1; i <= 50; i++) {
  const row = document.createElement('p');
  row.textContent = 'Row ' + i + ' — Scroll horizontally to inspect the remaining columns.';
  panel.append(row);
}
const bar = new TinyScrollbar({
  className: 'violet',
  width: 18,
  height: 16,
  trackClick: 'jump',
  customize(el, part, axis) {
    if (part === 'increment') el.textContent = axis === 'vertical' ? '↓' : '→';
  },
}).mount();
window.scrollbarDemo = bar;
const button = document.querySelector('#toggle');
button.onclick = () => {
  if (bar.mounted) bar.destroy();
  else bar.mount();
  button.textContent = bar.mounted ? 'Destroy' : 'Mount';
};
