import { clamp, lerp } from './util.js';

export function hexToRgb(hex) {
  if (Array.isArray(hex)) return hex;
  let h = String(hex || '#000000').trim().replace(/^#/, '');
  if (h.length === 3) h = h.split('').map((c) => c + c).join('');
  const n = parseInt(h, 16);
  if (Number.isNaN(n) || h.length !== 6) return [0, 0, 0];
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export function rgbToHex(r, g, b) {
  const to = (v) => clamp(Math.round(v), 0, 255).toString(16).padStart(2, '0');
  return `#${to(r)}${to(g)}${to(b)}`;
}

export function rgbToHsl(r, g, b) {
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  let h = 0, s = 0;
  const l = (max + min) / 2;
  const d = max - min;
  if (d !== 0) {
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    switch (max) {
      case r: h = (g - b) / d + (g < b ? 6 : 0); break;
      case g: h = (b - r) / d + 2; break;
      default: h = (r - g) / d + 4;
    }
    h *= 60;
  }
  return { h, s, l };
}

export function hslToRgb(h, s, l) {
  h = ((h % 360) + 360) % 360;
  s = clamp(s, 0, 1); l = clamp(l, 0, 1);
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = l - c / 2;
  let r = 0, g = 0, b = 0;
  if (h < 60) [r, g, b] = [c, x, 0];
  else if (h < 120) [r, g, b] = [x, c, 0];
  else if (h < 180) [r, g, b] = [0, c, x];
  else if (h < 240) [r, g, b] = [0, x, c];
  else if (h < 300) [r, g, b] = [x, 0, c];
  else [r, g, b] = [c, 0, x];
  return [(r + m) * 255, (g + m) * 255, (b + m) * 255];
}

export function hexToHsl(hex) {
  const [r, g, b] = hexToRgb(hex);
  return rgbToHsl(r, g, b);
}

export function hslToHex(h, s, l) {
  return rgbToHex(...hslToRgb(h, s, l));
}

export function rotateHue(hex, degrees) {
  const { h, s, l } = hexToHsl(hex);
  return hslToHex(h + degrees, s, l);
}

export function luminance(hex) {
  const [r, g, b] = hexToRgb(hex).map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

// Sort colors from dark to light so the palette reads as a brightness gradient.
export function sortByLuminance(colors) {
  return [...colors].sort((a, b) => luminance(a) - luminance(b));
}

export function samplePalette(palette, t) {
  const pal = palette.length ? palette : [[0, 0, 0]];
  const p = clamp(t, 0, 1) * (pal.length - 1);
  const i = Math.floor(p);
  if (i >= pal.length - 1) return pal[pal.length - 1];
  const f = p - i;
  const a = pal[i], b = pal[i + 1];
  return [lerp(a[0], b[0], f), lerp(a[1], b[1], f), lerp(a[2], b[2], f)];
}

// Five harmonious colors built from a base color. Returns 5 hex values (unsorted).
const HARMONIES = {
  monochromatic: {
    dh: [0, 0, 0, 0, 0],
    dl: [-0.34, -0.14, 0, 0.16, 0.32],
  },
  analogous: {
    dh: [-40, -20, 0, 20, 40],
    dl: [-0.1, 0.06, 0, 0.08, -0.04],
  },
  complementary: {
    dh: [0, 0, 180, 180, 180],
    dl: [-0.16, 0.14, -0.18, 0.08, 0.3],
  },
  split: {
    dh: [0, 150, 150, 210, 210],
    dl: [0, -0.14, 0.14, -0.14, 0.14],
  },
  triadic: {
    dh: [0, 120, 120, 240, 240],
    dl: [0, -0.14, 0.14, -0.14, 0.14],
  },
};

export const HARMONY_NAMES = {
  monochromatic: 'Monochrome',
  analogous: 'Analogous',
  complementary: 'Complementary',
  split: 'Split',
  triadic: 'Triadic',
};

export function harmonyColors(baseHex, type) {
  const { h, s, l } = hexToHsl(baseHex);
  const baseS = s < 0.18 ? 0.55 : s; // a gray base makes harmonies meaningless
  const def = HARMONIES[type] || HARMONIES.analogous;
  const colors = def.dh.map((dh, i) => {
    const hue = h + dh;
    const sat = clamp(baseS + (i % 2 === 0 ? 0.05 : -0.05), 0.25, 0.95);
    const light = clamp(l + def.dl[i], 0.08, 0.92);
    return hslToHex(hue, sat, light);
  });
  return sortByLuminance(colors);
}

// Neutral frame/background that contrasts with the palette's average lightness.
export function contrastBackground(colors) {
  const avg = colors.reduce((sum, c) => sum + luminance(c), 0) / colors.length;
  return avg > 0.5 ? '#141414' : '#f2f2f2';
}
