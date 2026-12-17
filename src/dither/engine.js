import { clamp } from './util.js';
import { sampleGradientColors } from '../presets/palettes.js';
import { getNoiseTexture, ensureTextures } from './textures.js';

// Exact port of the antlii v0.30.2 fragment shaders (dithFrag + gradFrag).
// Source: https://antlii.github.io/dithr-tool/scripts/shader.js
//
// dithFrag:
//   img = (src.rgba - 0.5 + (brightness-1)) * contrastMapped + 0.5  // all 4 channels
//   gray = dot(img.rgb, vec3(0.299,0.587,0.114)) * img.a
//   mixed = mix(img.rgb, vec3(gray), saturation)  // gradient map -> saturation=1
//   processed = mixed - mod(mixed, 1/u_steps)
//   dither = step(noiseLimit, (mixed-processed)*u_steps) / u_steps
//   out = processed + dither
// gradFrag: the result (brightness) is sampled as UV.x in the 5-color gradient.

export { ensureTextures };

// Recursive Bayer matrix of size 2/4/8 (threshold (v+0.5)/(n^2)).
function buildBayer(size) {
  if (size === 2) {
    return [
      [0, 2],
      [3, 1],
    ];
  }
  const k = size / 2;
  const prev = buildBayer(k);
  const m = Array.from({ length: size }, () => new Array(size).fill(0));
  for (let y = 0; y < k; y++) {
    for (let x = 0; x < k; x++) {
      const v = prev[y][x] * 4;
      m[y][x] = v;
      m[y][x + k] = v + 2;
      m[y + k][x] = v + 3;
      m[y + k][x + k] = v + 1;
    }
  }
  return m;
}

const BAYER = { 2: buildBayer(2), 4: buildBayer(4), 8: buildBayer(8) };

function bayerThreshold(size, x, y) {
  const mat = BAYER[size] || BAYER[4];
  const n = mat.length;
  const v = mat[((y % n) + n) % n][((x % n) + n) % n];
  return (v + 0.5) / (n * n);
}

// GLSL mod: x - y*floor(x/y). Correct for negative x (shadows when brightness<1).
function glslMod(x, y) {
  return x - y * Math.floor(x / y);
}

function mapRange(v, a, b, c, d) {
  return c + ((d - c) * (v - a)) / (b - a);
}

// Non-linear contrast curve from antlii drawCanvas() (main.js:67-70).
function contrastMapped(contrast) {
  const c = Number(contrast) || 1;
  if (c <= 1) return mapRange(c, 0.5, 1, 0.25, 1);
  return mapRange(c, 1, 4, 1, 12);
}

let workCanvas = null;
function getWorkCanvas(w, h) {
  if (!workCanvas) workCanvas = document.createElement('canvas');
  if (workCanvas.width !== w || workCanvas.height !== h) {
    workCanvas.width = w;
    workCanvas.height = h;
  }
  return workCanvas;
}

function sourceSize(source) {
  return {
    w: source.naturalWidth || source.videoWidth || source.width || 0,
    h: source.naturalHeight || source.videoHeight || source.height || 0,
  };
}

// Output canvas size and source crop rectangle.
// square=true: square with cover crop (tiles, no bars/background); otherwise contain by photo.
function computeGeometry(iw, ih, opts) {
  const { full = false, square = false, maxW = 320, maxH = 320, maxFull = 4096 } = opts;
  if (full) {
    const s = Math.min(1, maxFull / Math.max(iw, ih));
    const dw = Math.max(1, Math.round(iw * s));
    const dh = Math.max(1, Math.round(ih * s));
    return { viewW: dw, viewH: dh, sx: 0, sy: 0, sw: iw, sh: ih, dw, dh };
  }
  if (square) {
    const S = Math.max(1, Math.round(maxW));
    const side = Math.min(iw, ih);
    return {
      viewW: S,
      viewH: S,
      sx: (iw - side) / 2,
      sy: (ih - side) / 2,
      sw: side,
      sh: side,
      dw: S,
      dh: S,
    };
  }
  const s = Math.min(maxW / iw, maxH / ih);
  const dw = Math.max(1, Math.round(iw * s));
  const dh = Math.max(1, Math.round(ih * s));
  return { viewW: dw, viewH: dh, sx: 0, sy: 0, sw: iw, sh: ih, dw, dh };
}

/**
 * Renders antlii dithering into the target canvas. If noise textures are not
 * loaded yet, uses a Bayer threshold fallback; re-render after ensureTextures().
 */
export function renderToCanvas(canvas, source, preset, opts = {}) {
  const { w: iw, h: ih } = sourceSize(source);
  if (!iw || !ih) return canvas;

  const d = preset.dither || {};
  const col = preset.color || {};

  const type = d.type === 'matrix' ? 'matrix' : 'noise';
  const matrixSize = [2, 4, 8].includes(Number(d.matrix)) ? Number(d.matrix) : 4;
  const noiseSet = d.noise || 'noise64';
  const textureIndex = d.texture ?? 2;
  const scale = Math.max(1, Math.round(d.pixel ?? 1));

  const levels = Math.max(1, Math.round(d.levels ?? 14));
  const uSteps = 0.2 + levels * 0.1; // exact antlii formula (main.js:72)
  const invSteps = 1 / uSteps;
  const brightness = Number(d.brightness) || 1;
  const contrast = contrastMapped(d.contrast);
  const gradientMode = col.mode !== 'original';
  const saturation = gradientMode ? 1 : 0; // gradient.type!=="original" ? 1 : map(...)

  const use = Array.isArray(col.use) ? col.use : [true, true, true, true, true];
  const reverse = !!col.reverse;

  const noise = type === 'noise' ? getNoiseTexture(noiseSet, textureIndex) : null;
  const noiseSize = noise ? noise.size : 0;
  const noiseData = noise ? noise.data : null;

  const geo = computeGeometry(iw, ih, opts);
  const { viewW, viewH, sx, sy, sw, sh, dw, dh } = geo;

  canvas.width = viewW;
  canvas.height = viewH;
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingEnabled = false;
  // No background fill: the canvas matches the image area exactly (no letterbox).
  ctx.clearRect(0, 0, viewW, viewH);

  const gw = Math.max(1, Math.ceil(dw / scale));
  const gh = Math.max(1, Math.ceil(dh / scale));
  const work = getWorkCanvas(gw, gh);
  const wctx = work.getContext('2d', { willReadFrequently: true });
  wctx.imageSmoothingEnabled = true;
  wctx.clearRect(0, 0, gw, gh);
  wctx.drawImage(source, sx, sy, sw, sh, 0, 0, gw, gh);

  const imageData = wctx.getImageData(0, 0, gw, gh);
  const data = imageData.data;
  const brightnessAdd = brightness - 1;

  for (let y = 0; y < gh; y++) {
    for (let x = 0; x < gw; x++) {
      const idx = (y * gw + x) * 4;

      // img = (rgba - 0.5 + (brightness-1)) * contrast + 0.5, for all 4 channels.
      const adj = (v) => (v / 255 - 0.5 + brightnessAdd) * contrast + 0.5;
      const ir = adj(data[idx]);
      const ig = adj(data[idx + 1]);
      const ib = adj(data[idx + 2]);
      const ia = adj(data[idx + 3] / 255);

      // grayscale = dot(img.rgb, luma) * img.a
      const gray = (0.299 * ir + 0.587 * ig + 0.114 * ib) * ia;

      // Threshold: tiling blue-noise texture or Bayer.
      let limit;
      if (noiseData) {
        const nx = ((x % noiseSize) + noiseSize) % noiseSize;
        const ny = ((y % noiseSize) + noiseSize) % noiseSize;
        limit = noiseData[ny * noiseSize + nx] / 255;
      } else {
        limit = bayerThreshold(matrixSize, x, y);
      }

      // step(edge=limit, x=fracScaled): 1/u_steps when fracScaled >= limit.
      const ditherStep = (mixed, processed) => {
        const fracScaled = (mixed - processed) * uSteps;
        return fracScaled >= limit ? invSteps : 0;
      };

      if (gradientMode) {
        // saturation=1 -> mixed = vec3(gray), all channels equal.
        const mixed = gray;
        const processed = mixed - glslMod(mixed, invSteps);
        const dithVal = clamp(processed + ditherStep(mixed, processed), 0, 1);
        const [pr, pg, pb] = sampleGradientColors(col.colors || [], use, reverse, dithVal);
        data[idx] = pr;
        data[idx + 1] = pg;
        data[idx + 2] = pb;
      } else {
        // Original colors: saturation=0, mixed = img.rgb, per-channel dithering.
        const channels = [ir, ig, ib];
        for (let ch = 0; ch < 3; ch++) {
          const mixed = channels[ch];
          const processed = mixed - glslMod(mixed, invSteps);
          const v = clamp(processed + ditherStep(mixed, processed), 0, 1) * 255;
          data[idx + ch] = v;
        }
      }
      // Alpha is preserved from the source (data[idx+3] is not overwritten).
    }
  }

  wctx.putImageData(imageData, 0, 0);
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(work, 0, 0, gw, gh, 0, 0, dw, dh);
  return canvas;
}
