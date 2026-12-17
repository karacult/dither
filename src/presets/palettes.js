// The 30 built-in antlii gradient palettes (colorPalette from allpresets.js v0.30.2).
// Each entry: { id, colors:[5 hex], use:[5 bool], reverse }.
import { PALETTES_DATA } from './palettes-data.js';

export const PALETTES = PALETTES_DATA;

export function getPalette(id) {
  const num = Number(id);
  return PALETTES.find((p) => p.id === num) || PALETTES[0];
}

function hexToRgbArr(hex) {
  let h = String(hex || '#000000').replace(/^#/, '');
  if (h.length === 3) h = h.split('').map((c) => c + c).join('');
  const n = parseInt(h, 16);
  if (Number.isNaN(n) || h.length !== 6) return [0, 0, 0];
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

// Piecewise-linear gradient sample at brightness t in [0,1].
// Active colors (use !== false) are placed at evenly spaced stops; reverse flips the order.
// Port of createGradientTexture() in the original gradient.js: active colors become
// addColorStop(i/(n-1)); when reverse is set the gradient texture is rotated 180 degrees,
// which is equivalent to reversing the array here.
export function sampleGradientColors(colors, use, reverse, t) {
  let active = (colors || []).filter((_, i) =>
    Array.isArray(use) ? use[i] !== false : true
  );
  if (active.length === 0) active = (colors || []).slice(0, 1);
  if (active.length === 0) return [0, 0, 0];
  if (reverse) active = [...active].reverse();

  const x = Math.max(0, Math.min(1, t));
  const seg = active.length - 1;
  if (seg === 0) return hexToRgbArr(active[0]);

  const pos = x * seg;
  const i = Math.min(seg - 1, Math.floor(pos));
  const f = pos - i;
  const a = hexToRgbArr(active[i]);
  const b = hexToRgbArr(active[i + 1]);
  return [
    a[0] + (b[0] - a[0]) * f,
    a[1] + (b[1] - a[1]) * f,
    a[2] + (b[2] - a[2]) * f,
  ];
}
