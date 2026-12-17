import { Pane } from 'tweakpane';
import { renderEditorView, exportFullPNG, safeFilePart } from '../dither/tiles.js';
import { addPreset, exportPreset } from '../presets/store.js';
import { normalizePreset } from '../presets/schema.js';
import { PALETTES } from '../presets/palettes.js';

let pane = null;
let current = null; // { image, variation, preset, params }
let rafId = 0;
let zoom = { mode: 'fit', z: 1 };

const MATRIX_OPTIONS = { 'Bayer 2x2': 2, 'Bayer 4x4': 4, 'Bayer 8x8': 8 };
const NOISE_OPTIONS = {
  'Noise 16': 'noise16',
  'Noise 32': 'noise32',
  'Noise 64': 'noise64',
  'Noise 128': 'noise128',
};
const TYPE_OPTIONS = { 'Noise (blue-noise)': 'noise', 'Bayer matrix': 'matrix' };
const MODE_OPTIONS = { 'Gradient map': 'gradient', 'Original colors': 'original' };

function buildParams(preset) {
  const params = {
    type: preset.dither.type,
    noise: preset.dither.noise,
    texture: preset.dither.texture,
    matrix: preset.dither.matrix,
    pixel: preset.dither.pixel,
    levels: preset.dither.levels,
    contrast: preset.dither.contrast,
    brightness: preset.dither.brightness,
    invert: preset.dither.invert,
    mode: preset.color.mode,
    background: preset.color.background,
    reverse: preset.color.reverse,
  };
  preset.color.colors.forEach((c, i) => {
    params[`c${i}`] = c;
  });
  preset.color.use.forEach((u, i) => {
    params[`u${i}`] = u;
  });
  return params;
}

function commit(params, preset) {
  const d = preset.dither;
  d.type = params.type;
  d.noise = params.noise;
  d.texture = params.texture;
  d.matrix = params.matrix;
  d.pixel = params.pixel;
  d.levels = params.levels;
  d.contrast = params.contrast;
  d.brightness = params.brightness;
  d.invert = params.invert;

  const c = preset.color;
  c.mode = params.mode;
  c.background = params.background;
  c.reverse = params.reverse;
  c.colors = c.colors.map((_, i) => params[`c${i}`]);
  c.use = c.use.map((_, i) => params[`u${i}`]);
  // Keep paletteId: manual color edits do not reset the selected palette number
  // (the selector in the original antlii behaves independently of color values).
}

function renderNow() {
  if (!current) return;
  const canvas = document.getElementById('editor-canvas');
  renderEditorView(canvas, current.image.img, current.preset);
  applyZoom();
}

function scheduleRender() {
  if (rafId) return;
  rafId = requestAnimationFrame(() => {
    rafId = 0;
    renderNow();
  });
}

function disposePane() {
  if (pane) {
    try {
      pane.dispose();
    } catch (e) {
      console.warn(e);
    }
    pane = null;
  }
  const container = document.getElementById('tweakpane');
  if (container) container.innerHTML = '';
}

function buildPane() {
  disposePane();
  const preset = current.preset;
  const params = current.params;

  pane = new Pane({ container: document.getElementById('tweakpane'), title: 'Settings' });

  const fDither = pane.addFolder({ title: 'Dither' });
  fDither.addInput(params, 'type', { label: 'Type', options: TYPE_OPTIONS });
  fDither.addInput(params, 'noise', { label: 'Noise size', options: NOISE_OPTIONS });
  fDither.addInput(params, 'texture', { label: 'Texture 1-4', min: 1, max: 4, step: 1 });
  fDither.addInput(params, 'matrix', { label: 'Bayer', options: MATRIX_OPTIONS });
  fDither.addInput(params, 'pixel', { label: 'Dither scale', min: 1, max: 16, step: 1 });
  fDither.addInput(params, 'levels', { label: 'Posterization', min: 1, max: 256, step: 1 });
  fDither.addInput(params, 'contrast', { label: 'Contrast', min: 0.5, max: 4, step: 0.01 });
  fDither.addInput(params, 'brightness', { label: 'Brightness', min: 0.5, max: 1.5, step: 0.01 });
  fDither.addInput(params, 'invert', { label: 'Invert' });

  const fColor = pane.addFolder({ title: 'Color' });
  fColor.addInput(params, 'mode', { label: 'Mode', options: MODE_OPTIONS });
  fColor.addInput(params, 'background', { label: 'Background' });
  fColor.addInput(params, 'reverse', { label: 'Reverse' });

  const fPalette = fColor.addFolder({ title: 'Colors' });
  preset.color.colors.forEach((_, i) => {
    fPalette.addInput(params, `c${i}`, { label: `Color ${i + 1}` });
  });

  const fUse = fColor.addFolder({ title: 'Use colors' });
  preset.color.use.forEach((_, i) => {
    fUse.addInput(params, `u${i}`, { label: `Color ${i + 1}` });
  });

  pane.on('change', () => {
    commit(params, preset);
    scheduleRender();
    updatePickerCurrent();
  });
}

// ---- Palette dropdown ----
function swatchHTML(colors, use) {
  return colors
    .map((c, i) => {
      const off = use && use[i] === false;
      return `<span style="background:${c};${off ? 'opacity:.25' : ''}"></span>`;
    })
    .join('');
}

function buildPickerDOM() {
  const root = document.getElementById('palette-picker');
  root.innerHTML = `
    <button class="palette-current" id="pc-current" type="button">
      <span class="pc-top">
        <span class="pc-name">Palette</span>
        <span class="pc-id muted"></span>
      </span>
      <span class="pc-swatch" id="pc-swatch"></span>
    </button>
    <div class="palette-pop" id="pc-pop"></div>
  `;
  const pop = root.querySelector('#pc-pop');
  pop.innerHTML = PALETTES.map(
    (p) => `
    <button class="palette-item" type="button" data-id="${p.id}">
      <span class="pi-id">#${p.id}</span>
      <span class="pi-swatch">${swatchHTML(p.colors, p.use)}</span>
      <span class="pi-rev">${p.reverse ? '⇄' : ''}</span>
    </button>`
  ).join('');

  root.querySelector('#pc-current').addEventListener('click', () => {
    pop.classList.toggle('open');
  });
  pop.addEventListener('click', (e) => {
    const item = e.target.closest('.palette-item');
    if (!item || !current) return;
    selectPalette(Number(item.dataset.id));
    pop.classList.remove('open');
  });
}

function updatePickerCurrent() {
  if (!current) return;
  const preset = current.preset;
  const id = preset.color.paletteId;
  const nameEl = document.querySelector('#palette-picker .pc-name');
  const idEl = document.querySelector('#palette-picker .pc-id');
  const sw = document.getElementById('pc-swatch');
  if (nameEl) nameEl.textContent = id ? `Palette #${id}` : 'Custom palette';
  if (idEl) idEl.textContent = preset.color.reverse ? '⇄ reverse' : '';
  if (sw) sw.innerHTML = swatchHTML(preset.color.colors, preset.color.use);

  document.querySelectorAll('#pc-pop .palette-item').forEach((el) => {
    el.classList.toggle('active', Number(el.dataset.id) === id);
  });
}

function selectPalette(id) {
  if (!current) return;
  const p = PALETTES.find((x) => x.id === id);
  if (!p) return;
  const color = current.preset.color;
  color.mode = 'gradient';
  color.paletteId = p.id;
  color.colors = [...p.colors];
  color.use = [...p.use];
  color.reverse = !!p.reverse;

  current.params = buildParams(current.preset);
  buildPane();
  renderNow();
  updatePickerCurrent();
}

// ---- Zoom ----
function fitWidth() {
  const wrap = document.querySelector('.canvas-wrap');
  const canvas = document.getElementById('editor-canvas');
  const availW = Math.max(120, wrap.clientWidth - 48);
  const availH = Math.max(120, wrap.clientHeight - 48);
  const aspect = canvas.width && canvas.height ? canvas.width / canvas.height : 1;
  return Math.min(availW, availH * aspect);
}

function applyZoom() {
  const canvas = document.getElementById('editor-canvas');
  const range = document.getElementById('zoom-range');
  const label = document.getElementById('zoom-label');
  if (!canvas.width) return;

  if (zoom.mode === 'fit') {
    canvas.style.maxWidth = '';
    canvas.style.maxHeight = '';
    canvas.style.width = '';
    canvas.style.height = '';
    if (range) range.value = 1;
    if (label) label.textContent = 'Fit';
    return;
  }

  const z = zoom.z;
  const fitW = fitWidth();
  const displayW = Math.max(40, fitW * z);
  canvas.style.maxWidth = 'none';
  canvas.style.maxHeight = 'none';
  canvas.style.width = `${displayW}px`;
  canvas.style.height = 'auto';
  if (range) range.value = Math.min(4, Math.max(0.5, z));
  if (label) label.textContent = `${Math.round(z * 100)}%`;
}

function setZoomScale(z) {
  zoom = { mode: 'scale', z: Math.min(4, Math.max(0.5, z)) };
  applyZoom();
}

export function rerenderEditor() {
  if (current) renderNow();
}

export function openEditor(ctx, imageId, variationId) {
  const image = ctx.state.images.find((im) => im.id === imageId);
  const vars = ctx.state.variations[imageId] || [];
  const variation = vars.find((v) => v.id === variationId);
  if (!image || !variation) {
    ctx.toast('Variation not found');
    return;
  }

  const preset = normalizePreset(variation.preset);
  variation.preset = preset;

  ctx.state.activeImageId = imageId;
  ctx.state.activeVariationId = variationId;

  current = { image, variation, preset, params: buildParams(preset) };
  zoom = { mode: 'fit', z: 1 };

  document.getElementById('editor-title').textContent = `${image.name} · ${preset.name}`;
  ctx.showScreen('editor');
  buildPane();
  updatePickerCurrent();
  requestAnimationFrame(() => requestAnimationFrame(renderNow));
}

export function closeEditor() {
  disposePane();
  current = null;
  if (rafId) {
    cancelAnimationFrame(rafId);
    rafId = 0;
  }
}

export function initEditor(ctx) {
  buildPickerDOM();

  document.getElementById('btn-editor-back').addEventListener('click', () => {
    const imageId = ctx.state.activeImageId;
    closeEditor();
    ctx.state.activeVariationId = null;
    ctx.showScreen('variations');
    if (imageId) ctx.screens.refreshVariations(ctx);
  });

  document.getElementById('btn-download').addEventListener('click', async () => {
    if (!current) return;
    const { image, preset } = current;
    try {
      await exportFullPNG(image.img, preset, `${safeFilePart(image.name)}-dither.png`);
      ctx.toast('PNG saved');
    } catch (e) {
      console.error(e);
      ctx.toast('Could not export PNG');
    }
  });

  document.getElementById('btn-save-preset').addEventListener('click', () => {
    if (!current) return;
    const defaultName = current.preset.name || 'My preset';
    const name = window.prompt('Preset name:', defaultName);
    if (name === null) return; // cancel
    const saved = addPreset(current.preset, name);
    current.preset.name = saved.name;
    document.getElementById('editor-title').textContent =
      `${current.image.name} · ${saved.name}`;
    if (typeof ctx.onPresetSaved === 'function') ctx.onPresetSaved(saved);
    ctx.toast(`Preset "${saved.name}" saved`);
  });

  document.getElementById('btn-export-json').addEventListener('click', () => {
    if (!current) return;
    exportPreset(current.preset);
    ctx.toast('Preset JSON exported');
  });

  // Zoom bar
  const range = document.getElementById('zoom-range');
  document.getElementById('zoom-in').addEventListener('click', () => {
    const base = zoom.mode === 'fit' ? 1 : zoom.z;
    setZoomScale(base + 0.2);
  });
  document.getElementById('zoom-out').addEventListener('click', () => {
    const base = zoom.mode === 'fit' ? 1 : zoom.z;
    setZoomScale(base - 0.2);
  });
  range.addEventListener('input', () => setZoomScale(parseFloat(range.value)));
  document.getElementById('zoom-fit').addEventListener('click', () => {
    zoom = { mode: 'fit', z: 1 };
    applyZoom();
  });
  document.getElementById('zoom-100').addEventListener('click', () => {
    const canvas = document.getElementById('editor-canvas');
    const fitW = fitWidth();
    if (canvas.width && fitW > 0) setZoomScale(canvas.width / fitW);
  });

  const wrap = document.querySelector('.canvas-wrap');
  if (wrap && typeof ResizeObserver !== 'undefined') {
    const ro = new ResizeObserver(() => {
      if (current && zoom.mode === 'scale') applyZoom();
    });
    ro.observe(wrap);
  }
}
