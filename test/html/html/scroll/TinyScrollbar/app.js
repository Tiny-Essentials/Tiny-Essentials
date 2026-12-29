import TinyScrollbar from '/src/v1/libs/html/scroll/TinyScrollbar.mjs';
const panel = document.querySelector('section');
for (let i = 1; i <= 50; i++) {
  const row = document.createElement('p');
  row.textContent = 'Row ' + i + ' — Scroll horizontally to inspect the remaining columns.';
  panel.append(row);
}
const value = (id) => document.getElementById(id).valueAsNumber;
function createBar() {
  return new TinyScrollbar({
    className: 'violet',
    width: 24,
    vertical: {
      thumbSize: value('length'),
      thumbThickness: value('thickness'),
      trackThickness: value('rail'),
      trackInset: value('inset'),
    },
    horizontal: {
      thumbSize: '24%',
      maxThumb: 110,
      thumbThickness: 10,
      trackThickness: 4,
      trackInset: 6,
      buttons: false,
    },
    height: 16,
    trackClick: 'jump',
    customize(el, part, axis) {
      if (part === 'increment') el.textContent = axis === 'vertical' ? '↓' : '→';
    },
  });
}
let bar = createBar().mount();
document.querySelector('fieldset').addEventListener('input', () => {
  const mounted = bar.mounted;
  bar.destroy();
  bar = createBar();
  if (mounted) bar.mount();
  window.scrollbarDemo = bar;
});
window.scrollbarDemo = bar;
const button = document.querySelector('#toggle');
button.onclick = () => {
  if (bar.mounted) bar.destroy();
  else bar.mount();
  button.textContent = bar.mounted ? 'Destroy' : 'Mount';
};
