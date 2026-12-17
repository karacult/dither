// Loads the antlii blue-noise textures (void-and-cluster), which tile seamlessly.
// Paths match noiseTexturePaths in the original system.js; texture index is 1..4.

const BASE = `${(import.meta.env && import.meta.env.BASE_URL) || './'}textures/`;

const NOISE_FILES = {
  noise16: ['HDR_L_32.png', 'LDR_LLL1_11.png', 'HDR_LA_11.png', 'HDR_LA_6.png'],
  noise32: ['HDR_L_30.png', 'LDR_LLL1_10.png', 'HDR_LA_4.png', 'HDR_LA_9.png'],
  noise64: ['HDR_L_14.png', 'LDR_LLL1_6.png', 'HDR_LA_3.png', 'HDR_LA_7.png'],
  noise128: ['HDR_L_4.png', 'LDR_LLL1_8.png', 'HDR_LA_5.png', 'HDR_LA_12.png'],
};

// Cache: noise64 -> [ {size, data: Uint8ClampedArray(r)}, ... ]
const cache = {};
let loadingPromise = null;

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`texture load failed: ${src}`));
    img.src = src;
  });
}

async function loadOne(file) {
  const img = await loadImage(BASE + file);
  const size = img.naturalWidth;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(img, 0, 0);
  const pixels = ctx.getImageData(0, 0, size, size).data;
  // The gradient pass only needs the red channel (gradFrag samples dithBuffer.r;
  // for the gray noise textures R=G=B).
  const r = new Uint8ClampedArray(size * size);
  for (let i = 0, j = 0; i < pixels.length; i += 4, j++) r[j] = pixels[i];
  return { size, data: r };
}

export function ensureTextures() {
  if (loadingPromise) return loadingPromise;
  loadingPromise = (async () => {
    await Promise.all(
      Object.entries(NOISE_FILES).map(async ([setName, files]) => {
        const loaded = await Promise.all(files.map((f) => loadOne(f)));
        cache[setName] = loaded;
      })
    );
    return cache;
  })();
  return loadingPromise;
}

// Synchronous access after ensureTextures() resolves. textureIndex is 1..4 (dither.texture).
export function getNoiseTexture(noiseSet, textureIndex) {
  const set = cache[noiseSet] || cache.noise64;
  if (!set) return null;
  const idx = Math.max(1, Math.min(4, Number(textureIndex) || 1)) - 1;
  return set[idx] || set[0] || null;
}
