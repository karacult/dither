import { clamp, clone } from '../dither/util.js';

export const PRESET_VERSION = 2;

export const DEFAULT_COLORS = ['#2e3336', '#358e7e', '#e57e3a', '#f883d6', '#cad2d6'];

export const DEFAULT_PRESET = {
  version: PRESET_VERSION,
  name: 'My preset',
  dither: {
    type: 'matrix', // "noise" (blue-noise threshold) | "matrix" (Bayer)
    matrix: 4, // 2 | 4 | 8, for type=matrix
    noise: 'noise64', // noise16 | noise32 | noise64 | noise128
    texture: 2, // 1..4, noise texture variant
    pixel: 1, // block size / u_scale (Dither Scale)
    levels: 14, // Posterization (dither.step); u_steps = 0.2 + levels*0.1
    contrast: 1.03, // raw value as in the antlii UI; the curve is applied in the engine
    brightness: 1.0,
    saturation: 1, // 1 = grayscale + gradient map; 0 = original colors
    invert: false,
  },
  color: {
    mode: 'gradient', // gradient (gradient map) | original (color dithering)
    paletteId: null, // built-in palette id 1..30, or null for custom colors
    colors: [...DEFAULT_COLORS],
    use: [true, true, true, true, true],
    reverse: false,
    background: '#ffffff',
  },
};

const isHex = (v) => typeof v === 'string' && /^#?[0-9a-fA-F]{3,8}$/.test(v.trim());

function normalizeColors(colors, fallback = DEFAULT_COLORS) {
  const out = [];
  if (Array.isArray(colors)) {
    for (const c of colors) {
      if (isHex(c)) out.push(c.startsWith('#') ? c : `#${c}`);
    }
  }
  while (out.length < 5) out.push(fallback[out.length] || '#000000');
  return out.slice(0, 5);
}

function normalizeUse(use, colorsLen = 5) {
  const out = [];
  for (let i = 0; i < colorsLen; i++) {
    out.push(Array.isArray(use) && use[i] === false ? false : true);
  }
  return out;
}

const NOISE_SETS = ['noise16', 'noise32', 'noise64', 'noise128'];

// Migrates v1 -> v2 and normalizes an incoming preset.
export function normalizePreset(input) {
  const base = clone(DEFAULT_PRESET);
  if (!input || typeof input !== 'object') return base;

  const p = input;
  const dIn = p.dither && typeof p.dither === 'object' ? p.dither : {};
  const cIn = p.color && typeof p.color === 'object' ? p.color : {};

  // --- dither ---
  const hasNoise =
    dIn.type === 'noise' || (typeof dIn.noise === 'string' && dIn.type !== 'matrix');
  const type = hasNoise ? 'noise' : 'matrix';
  const matrix = [2, 4, 8].includes(Number(dIn.matrix)) ? Number(dIn.matrix) : 4;
  const noise = NOISE_SETS.includes(dIn.noise) ? dIn.noise : 'noise64';
  const texture = clamp(Math.round(Number(dIn.texture) || 2), 1, 4);
  const pixel = clamp(Math.round(Number(dIn.pixel) || 1), 1, 24);
  const levels = clamp(Math.round(Number(dIn.levels) || 14), 1, 256);
  const contrast = clamp(Number(dIn.contrast) || 1, 0.5, 4);
  const brightness = clamp(Number(dIn.brightness) || 1, 0.2, 2);
  const invert = Boolean(dIn.invert);

  // v1: mode "palette" | "original"; there was no saturation field.
  const oldMode = cIn.mode;
  const mode = oldMode === 'original' || dIn.saturation === 0 ? 'original' : 'gradient';
  const saturation = mode === 'original' ? 0 : 1;

  // --- color ---
  const colors = normalizeColors(cIn.colors);
  const use = normalizeUse(cIn.use, colors.length);
  const reverse = Boolean(cIn.reverse);
  const background = isHex(cIn.background) ? cIn.background : base.color.background;
  let paletteId = null;
  if (cIn.paletteId != null && cIn.paletteId !== '') {
    const id = Number(cIn.paletteId);
    if (Number.isInteger(id) && id >= 1 && id <= 30) paletteId = id;
  }

  const preset = {
    version: PRESET_VERSION,
    name:
      typeof p.name === 'string' && p.name.trim()
        ? p.name.trim().slice(0, 60)
        : base.name,
    dither: {
      type,
      matrix,
      noise,
      texture,
      pixel,
      levels,
      contrast,
      brightness,
      saturation,
      invert,
    },
    color: {
      mode,
      paletteId,
      colors,
      use,
      reverse,
      background,
    },
  };

  // Keep the original antlii object so mode-specific fields (ascii/halftone/3D) are not lost.
  if (p.raw && typeof p.raw === 'object') preset.raw = p.raw;
  else if (p.__antliiRaw && typeof p.__antliiRaw === 'object') preset.raw = p.__antliiRaw;

  return preset;
}

// A preset of any supported version, 1 or 2.
export function isOurPreset(o) {
  return (
    o &&
    typeof o === 'object' &&
    (o.version === 1 || o.version === 2) &&
    o.dither &&
    o.color
  );
}
