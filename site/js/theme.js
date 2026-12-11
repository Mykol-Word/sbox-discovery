// theme colors: purple by default, plus s&box blue, dark, red and a custom accent, in dark or light mode, saved in
// localStorage. a plain script in the head, so the saved theme is applied before the page first paints. every accent
// tinted color is derived from the accent: it keeps its lightness and takes the accent's hue and a share of its
// saturation, so a theme recolors buttons, bands, surfaces and text together. the s&box game derives the same
// palette (Theme.cs)
const THEME_KEY = 'theme';
const BASE = {
  'primary': '#8b5cf6',
  'primary-hover': '#9d74f8',
  'accent': '#a78bfa',
  'accent-bright': '#ddd0ff',
  'ink': '#09080c',
  'tone-hero': '#18132a',
  'tone-ink': '#0f0d15',
  'tone-deep': '#15121c',
  'hero-top': '#1f1836',
  'text-color': '#b4aec4',
  'text-hero': '#c3b9de',
  'text-strong': '#f3f1f8',
  'text-muted': '#8a849c',
  'surface': '#17151d',
  'surface-2': '#221f2b',
  'surface-hover': '#2d2939',
  'surface-2-deep': '#27232f',
  'surface-hover-deep': '#312c3c',
  'surface-2-hero': '#2a2245',
  'surface-hover-hero': '#352b56',
};
// the same colors for light mode: soft lavender greys rather than white, with dark text
const LIGHT = {
  'primary': '#8b5cf6',
  'primary-hover': '#7a48ec',
  'accent': '#6b3fd6',
  'accent-bright': '#4f2bb0',
  'ink': '#dcd7e6',
  'tone-hero': '#e4ddf5',
  'tone-ink': '#efedf4',
  'tone-deep': '#e6e3ed',
  'hero-top': '#d8cef2',
  'text-color': '#4b4659',
  'text-hero': '#4a3f6b',
  'text-strong': '#1a1723',
  'text-muted': '#736d84',
  'surface': '#f7f6fa',
  'surface-2': '#e2dfe9',
  'surface-hover': '#d7d3e0',
  'surface-2-deep': '#dad6e2',
  'surface-hover-deep': '#cfcad9',
  'surface-2-hero': '#d6ccef',
  'surface-hover-hero': '#cabeea',
};
// colors that are not tinted by the accent, dark then light: hairlines and the shadows behind spotlight text
const NEUTRAL = {
  'line': ['rgb(255 255 255 / 0.08)', 'rgb(26 20 51 / 0.1)'],
  'line-strong': ['rgb(255 255 255 / 0.16)', 'rgb(26 20 51 / 0.18)'],
  'hero-shadow': ['rgb(0 0 0 / 0.6)', 'rgb(255 255 255 / 0.35)'],
  'hero-shadow-strong': ['rgb(0 0 0 / 0.8)', 'rgb(255 255 255 / 0.4)'],
};
// every theme color, with its dark purple value
const COLORS = {
  ...BASE,
  ...Object.fromEntries(Object.entries(NEUTRAL).map(([name, [dark]]) => [name, dark])),
  'violet-soft': 'rgb(139 92 246 / 0.16)',
  'on-primary': '#fff',
};
// how long switching between dark and light mode fades the colors
const MODE_FADE_MS = 400;
const THEMES = [
  { key: 'purple', label: 'Purple', color: '#8b5cf6' },
  { key: 'blue', label: 's&box blue', color: '#3d8bff' },
  { key: 'dark', label: 'Dark', color: '#71717a' },
  { key: 'red', label: 'Red', color: '#ef4444' },
];
const CUSTOM_DEFAULT = '#22c55e';

// hue 0..360, saturation and lightness 0..1 of a #rrggbb color
function toHsl(hex) {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  const d = max - min;
  if (!d) {
    return [0, 0, l];
  }
  const s = d / (1 - Math.abs(2 * l - 1));
  const h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [(h * 60 + 360) % 360, s, l];
}

// #rrggbb of a hue, saturation and lightness
function toHex(h, s, l) {
  s = Math.min(Math.max(s, 0), 1);
  l = Math.min(Math.max(l, 0), 1);
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = l - c / 2;
  const [r, g, b] = h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x] : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x];
  return `#${[r, g, b].map((v) => Math.round((v + m) * 255).toString(16).padStart(2, '0')).join('')}`;
}

// relative luminance of a #rrggbb color, for picking readable text on it
function luminance(hex) {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const v = parseInt(hex.slice(i, i + 2), 16) / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

// every themed css variable for an accent color, in light or dark mode
function palette(accent, light) {
  const base = light ? LIGHT : BASE;
  const [ha, sa, la] = toHsl(accent);
  const [, sb, lb] = toHsl(base.primary);
  const tint = sa / sb;
  const colors = {};
  for (const [name, [dark, bright]] of Object.entries(NEUTRAL)) {
    colors[name] = light ? bright : dark;
  }
  for (const [name, hex] of Object.entries(base)) {
    const [, s, l] = toHsl(hex);
    colors[name] = toHex(ha, s * tint, name === 'primary-hover' ? la + (l - lb) : l);
  }
  colors.primary = accent;
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(accent.slice(i, i + 2), 16));
  colors['violet-soft'] = `rgb(${r} ${g} ${b} / 0.16)`;
  colors['on-primary'] = luminance(accent) > 0.45 ? '#111014' : '#fff';
  return colors;
}

// the saved theme: { key, custom, light }
function savedTheme() {
  try {
    return { key: 'purple', custom: CUSTOM_DEFAULT, light: false, ...JSON.parse(localStorage.getItem(THEME_KEY) || '{}') };
  } catch {
    return { key: 'purple', custom: CUSTOM_DEFAULT, light: false };
  }
}

// the accent color of a saved theme
function themeColor(theme) {
  return theme.key === 'custom' ? theme.custom : (THEMES.find((t) => t.key === theme.key) || THEMES[0]).color;
}

// sets the theme's colors on the page; dark purple clears them back to the stylesheet's own
function applyTheme(theme) {
  const root = document.documentElement.style;
  const colors = theme.key === 'purple' && !theme.light ? {} : palette(themeColor(theme), theme.light);
  for (const name of Object.keys(COLORS)) {
    if (colors[name]) {
      root.setProperty(`--${name}`, colors[name]);
    } else {
      root.removeProperty(`--${name}`);
    }
  }
  root.setProperty('color-scheme', theme.light ? 'light' : 'dark');
}

// saves and applies a theme, and marks its swatch and the dark mode switch
function chooseTheme(theme) {
  localStorage.setItem(THEME_KEY, JSON.stringify(theme));
  applyTheme(theme);
  document.querySelectorAll('.swatch').forEach((s) => s.classList.toggle('active', s.dataset.key === theme.key));
  document.querySelector('.mode-toggle')?.classList.toggle('on', !theme.light);
}

let modeFade;

// switches between dark and light mode. the colors are registered as animatable, so a short transition on them
// fades the whole page over, gradients and seams included (reduced motion turns transitions off)
function chooseMode(light) {
  const root = document.documentElement.style;
  root.setProperty('transition', Object.keys(COLORS).map((name) => `--${name} ${MODE_FADE_MS}ms ease`).join(', '));
  chooseTheme({ ...savedTheme(), light });
  clearTimeout(modeFade);
  modeFade = setTimeout(() => root.removeProperty('transition'), MODE_FADE_MS + 50);
}

// the theme control in the header: a palette icon that opens into the theme swatches on hover
function renderThemeSetting() {
  const theme = savedTheme();
  const setting = document.createElement('div');
  setting.className = 'setting';
  setting.innerHTML = '<div class="setting-body"></div><span class="icon setting-icon" title="Theme">palette</span>';
  const body = setting.querySelector('.setting-body');
  for (const t of THEMES) {
    const swatch = document.createElement('button');
    swatch.type = 'button';
    swatch.className = 'swatch';
    swatch.dataset.key = t.key;
    swatch.title = t.label;
    swatch.style.setProperty('--swatch', t.color);
    swatch.addEventListener('click', () => chooseTheme({ ...savedTheme(), key: t.key }));
    body.append(swatch);
  }
  const custom = document.createElement('label');
  custom.className = 'swatch swatch-custom';
  custom.dataset.key = 'custom';
  custom.title = 'Custom color';
  custom.innerHTML = '<span class="icon">colorize</span><input type="color">';
  const input = custom.querySelector('input');
  input.value = theme.custom;
  custom.style.setProperty('--swatch', theme.custom);
  input.addEventListener('input', () => {
    custom.style.setProperty('--swatch', input.value);
    chooseTheme({ key: 'custom', custom: input.value });
  });
  body.append(custom);
  const mode = document.createElement('button');
  mode.type = 'button';
  mode.className = 'mode-toggle';
  mode.title = 'Dark mode';
  mode.innerHTML = '<span class="icon">dark_mode</span><span class="switch"><span class="switch-knob"></span></span>';
  mode.addEventListener('click', () => chooseMode(!savedTheme().light));
  body.append(mode);
  const settings = document.createElement('div');
  settings.className = 'settings';
  settings.append(setting);
  document.querySelector('.searchbox').before(settings);
  chooseTheme(theme);
}

for (const [name, value] of Object.entries(COLORS)) {
  CSS.registerProperty({ name: `--${name}`, syntax: '<color>', inherits: true, initialValue: value });
}
applyTheme(savedTheme());
document.addEventListener('DOMContentLoaded', renderThemeSetting);
