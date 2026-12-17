import { clamp, clone, uid } from './util.js';
import {
  harmonyColors,
  contrastBackground,
  rotateHue,
  hslToHex,
  HARMONY_NAMES,
} from './color.js';
import { DEFAULT_PRESET, normalizePreset } from '../presets/schema.js';

// Deterministic PRNG (mulberry32) so variations can be replayed from a seed.
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function randomSeed() {
  return Math.floor(Math.random() * 0xffffffff) >>> 0;
}

const NOISE_SETS = ['noise16', 'noise32', 'noise64', 'noise128'];
const MATRICES = [2, 4, 4, 8, 8];
const HARMONY_TYPES = ['monochromatic', 'analogous', 'complementary', 'split', 'triadic'];

function randomHarmonyType(rng) {
  return HARMONY_TYPES[Math.floor(rng() * HARMONY_TYPES.length)];
}

// Fully random v2 preset: parameters plus a harmonious palette.
export function randomPreset(rng = Math.random, name) {
  const hue = rng() * 360;
  const type = randomHarmonyType(rng);
  const baseHex = hslToHex(hue, 0.65 + rng() * 0.2, 0.45 + rng() * 0.2);
  const colors = harmonyColors(baseHex, type);
  const useOriginal = rng() < 0.15;
  const useNoise = rng() < 0.7;

  const preset = clone(DEFAULT_PRESET);
  preset.name = name || `Random · ${HARMONY_NAMES[type]}`;

  const d = preset.dither;
  if (useNoise) {
    d.type = 'noise';
    d.noise = randomNoiseSet(rng);
    d.texture = 1 + Math.floor(rng() * 4);
    d.matrix = 4;
  } else {
    d.type = 'matrix';
    d.matrix = MATRICES[Math.floor(rng() * MATRICES.length)];
    d.noise = 'noise64';
    d.texture = 2;
  }
  d.pixel = 1 + Math.floor(rng() * 6); // 1..6 (Dither Scale)
  d.levels = 2 + Math.floor(rng() * 18); // Posterization / step
  d.contrast = Number((0.9 + rng() * 0.45).toFixed(2)); // raw antlii value
  d.brightness = Number((0.9 + rng() * 0.2).toFixed(2));
  d.saturation = useOriginal ? 0 : 1;
  d.invert = rng() < 0.12;

  preset.color.mode = useOriginal ? 'original' : 'gradient';
  preset.color.paletteId = null; // custom harmony, not a built-in palette
  preset.color.colors = colors;
  preset.color.use = [true, true, true, true, true];
  preset.color.reverse = false;
  preset.color.background = contrastBackground(colors);

  preset.__id = uid();
  return normalizePreset(preset);
}

function randomNoiseSet(rng) {
  // Prefer the pleasant 64 blue-noise most of the time, other sizes less often.
  const r = rng();
  if (r < 0.6) return 'noise64';
  return NOISE_SETS[Math.floor(rng() * NOISE_SETS.length)];
}

// Mutate an existing preset: jitter numbers, shift hues, occasionally swap texture.
export function mutatePreset(source, rng = Math.random) {
  const p = normalizePreset(source);
  const d = p.dither;
  const jitter = (v, amt, min, max) => clamp(v + (rng() * 2 - 1) * amt, min, max);

  d.pixel = Math.round(jitter(d.pixel, 2, 1, 16));
  d.levels = Math.round(jitter(d.levels, 3, 1, 64));
  d.contrast = Number(jitter(d.contrast, 0.12, 0.5, 4).toFixed(2));
  d.brightness = Number(jitter(d.brightness, 0.08, 0.5, 1.5).toFixed(2));
  if (rng() < 0.25) {
    if (d.type === 'noise') d.texture = 1 + Math.floor(rng() * 4);
    else d.matrix = MATRICES[Math.floor(rng() * MATRICES.length)];
  }
  if (rng() < 0.1) d.invert = !d.invert;

  if (p.color.mode === 'gradient' && p.color.colors.length) {
    const shift = (rng() * 2 - 1) * 35;
    p.color.colors = p.color.colors.map((c) =>
      rng() < 0.7 ? rotateHue(c, shift + (rng() * 2 - 1) * 12) : c
    );
    if (rng() < 0.4) {
      const idx = Math.floor(rng() * p.color.colors.length);
      const fresh = harmonyColors(p.color.colors[0], randomHarmonyType(rng));
      p.color.colors[idx] = fresh[Math.floor(rng() * fresh.length)];
    }
    // Manual color mutation no longer matches a built-in palette.
    p.color.paletteId = null;
    p.color.background = contrastBackground(p.color.colors);
  }

  p.name = `${source.name || 'preset'} ↳`;
  p.__id = uid();
  delete p.raw; // a mutation is already our format; drop the original antlii raw
  return normalizePreset(p);
}

// Five color variations from a chosen color: one per harmony type.
// Dither settings and color mode are reused from the anchor (the current tile).
export function colorVariations(baseHex, anchor, rng = Math.random) {
  const types = HARMONY_TYPES;
  return types.map((type) => {
    const base = anchor ? normalizePreset(anchor) : clone(DEFAULT_PRESET);
    const colors = harmonyColors(baseHex, type);
    base.name = `Color · ${HARMONY_NAMES[type]}`;
    base.color = base.color || {};
    base.color.mode = 'gradient';
    base.color.paletteId = null; // custom harmony
    base.color.colors = colors;
    base.color.use = [true, true, true, true, true];
    base.color.reverse = false;
    base.color.background = contrastBackground(colors);
    base.__id = uid();
    delete base.raw;
    return normalizePreset(base);
  });
}

export function makeVariation(preset) {
  return { id: uid(), preset: normalizePreset(preset) };
}
