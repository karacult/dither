import { renderToCanvas } from './engine.js';
import { downloadBlob } from './util.js';

export const TILE_PX = 260;
const EDITOR_RENDER_MAX = 1600;

// Render one variation tile into a square canvas using cover crop, with no background or bars.
export function renderTile(canvas, image, preset) {
  return renderToCanvas(canvas, image, preset, {
    square: true,
    maxW: TILE_PX,
    maxH: TILE_PX,
  });
}

// Editor render: canvas matches the photo aspect ratio (contain), with no background fill.
// Internal resolution is high (up to 1600px) so CSS zoom stays sharp.
export function renderEditorView(canvas, image, preset) {
  return renderToCanvas(canvas, image, preset, {
    square: false,
    maxW: EDITOR_RENDER_MAX,
    maxH: EDITOR_RENDER_MAX,
  });
}

// Full-resolution PNG export (capped at 4096px on the long edge).
export function exportFullPNG(image, preset, filename) {
  const off = document.createElement('canvas');
  renderToCanvas(off, image, preset, { full: true, maxFull: 4096 });
  return new Promise((resolve, reject) => {
    off.toBlob((blob) => {
      if (!blob) {
        reject(new Error('toBlob returned no data'));
        return;
      }
      downloadBlob(blob, filename);
      resolve();
    }, 'image/png');
  });
}

export function safeFilePart(name) {
  return (
    String(name || 'dither')
      .replace(/\.[^.]+$/, '')
      .replace(/[^\p{L}\p{N}_-]+/gu, '_')
      .slice(0, 60) || 'dither'
  );
}
