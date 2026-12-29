import TinyScrollbar from '/src/v1/libs/html/scroll/TinyScrollbar.mjs';
const panel = document.querySelector('section');
for (let i = 1; i <= 50; i++) {
  const row = document.createElement('p');
  row.textContent = 'Row ' + i + ' — Scroll horizontally to inspect the remaining columns.';
  panel.append(row);
}
const value = (id) => document.getElementById(id).valueAsNumber;
const preset = document.querySelector('#preset');
const accent = document.querySelector('#accent');
const sizes = document.querySelector('#sizes');
const part = document.querySelector('#part');
const color = document.querySelector('#background');
const cssValue = document.querySelector('#css-value');
const arrows = document.querySelector('#arrows');
const palettes = new Map();
function palette() {
  if (!palettes.has(preset.value))
    palettes.set(preset.value, {
      accent: '#6355ce',
      buttons: ['classic', 'custom'].includes(preset.value),
      theme: {},
    });
  return palettes.get(preset.value);
}
function loadBackground() {
  const current = palette();
  accent.value = current.accent;
  arrows.checked = current.buttons;
  cssValue.value = current.theme[part.value] ?? '';
  cssValue.setCustomValidity('');
  color.value = /^#[a-f0-9]{6}$/i.test(cssValue.value) ? cssValue.value : '#e9e6fa';
}
function saveBackground() {
  const css = cssValue.value.trim();
  const invalid = css && !CSS.supports('background', css);
  cssValue.setCustomValidity(invalid ? 'Enter a valid CSS background.' : '');
  if (invalid) return;
  if (css) palette().theme[part.value] = css;
  else delete palette().theme[part.value];
  updateStyle();
}
loadBackground();
function createBar() {
  const auto = document.querySelector('#auto-length').checked;
  document.querySelector('#length').disabled = auto;
  sizes.hidden = preset.value !== 'custom';
  const { buttons, theme } = palette();
  if (sizes.hidden)
    return new TinyScrollbar({ preset: preset.value, thumbColor: accent.value, buttons, theme });
  return new TinyScrollbar({
    className: 'violet',
    buttons,
    theme,
    width: 24,
    vertical: {
      theme: { thumb: 'linear-gradient(#a478f8, ' + accent.value + ')', hover: accent.value },
      thumbSize: auto ? 'auto' : value('length'),
      thumbThickness: value('thickness'),
      trackThickness: value('rail'),
      trackInset: value('inset'),
    },
    horizontal: {
      theme: { track: theme.track },
      thumbSize: auto ? 'auto' : '24%',
      maxThumb: auto ? undefined : 110,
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
function updateStyle() {
  const mounted = bar.mounted;
  bar.destroy();
  bar = createBar();
  if (mounted) bar.mount();
  window.scrollbarDemo = bar;
}
sizes.addEventListener('input', updateStyle);
preset.addEventListener('input', () => {
  loadBackground();
  updateStyle();
});
part.addEventListener('input', loadBackground);
accent.addEventListener('input', () => {
  palette().accent = accent.value;
  updateStyle();
});
arrows.addEventListener('input', () => {
  palette().buttons = arrows.checked;
  updateStyle();
});
color.addEventListener('input', () => {
  cssValue.value = color.value;
  saveBackground();
});
cssValue.addEventListener('input', () => {
  if (/^#[a-f0-9]{6}$/i.test(cssValue.value)) color.value = cssValue.value;
  saveBackground();
});
document.querySelector('#reset-background').onclick = () => {
  cssValue.value = '';
  saveBackground();
  loadBackground();
};
window.scrollbarDemo = bar;
const button = document.querySelector('#toggle');
button.onclick = () => {
  if (bar.mounted) bar.destroy();
  else bar.mount();
  button.textContent = bar.mounted ? 'Destroy' : 'Mount';
};
