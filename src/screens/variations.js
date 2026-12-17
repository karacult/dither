import { renderTile, TILE_PX } from '../dither/tiles.js';
import {
  randomPreset,
  colorVariations,
  randomSeed,
  mulberry32,
} from '../dither/random.js';
import { listPresets } from '../presets/store.js';
import { uid } from '../dither/util.js';

const INITIAL_RANDOM = 5;
const ADD_BATCH = 5;

export function variationsFor(state, imageId) {
  if (!state.variations[imageId]) state.variations[imageId] = [];
  return state.variations[imageId];
}

function savedIdSet(state, imageId) {
  if (!state.savedTileIds) state.savedTileIds = {};
  if (!state.savedTileIds[imageId]) state.savedTileIds[imageId] = new Set();
  return state.savedTileIds[imageId];
}

// Tiles from saved/imported presets. Dedupe by store __id within one photo.
export function addPresetTiles(state, imageId, presets) {
  const list = variationsFor(state, imageId);
  const set = savedIdSet(state, imageId);
  const seeds = presets && presets.length ? presets : listPresets();
  for (const seed of seeds) {
    list.push({ id: uid(), preset: seed });
    if (seed && seed.__id) set.add(seed.__id);
  }
  return list;
}

// All saved presets not yet in this photo's grid. Returns the number added.
export function addSavedVariations(state, imageId) {
  const list = variationsFor(state, imageId);
  const set = savedIdSet(state, imageId);
  let added = 0;
  for (const p of listPresets()) {
    const sid = p && p.__id;
    if (sid && set.has(sid)) continue;
    list.push({ id: uid(), preset: p });
    if (sid) set.add(sid);
    added++;
  }
  return added;
}

// Initial generation: random tiles plus all saved presets. With no saved presets,
// add extra random tiles so the grid is never empty.
export function ensureVariations(state, imageId) {
  const list = variationsFor(state, imageId);
  if (list.length) return list;

  const rng = mulberry32(randomSeed());
  for (let i = 0; i < INITIAL_RANDOM; i++) {
    list.push({ id: uid(), preset: randomPreset(rng) });
  }

  const saved = listPresets();
  const set = savedIdSet(state, imageId);
  if (saved.length) {
    for (const p of saved) {
      list.push({ id: uid(), preset: p });
      if (p.__id) set.add(p.__id);
    }
  } else {
    for (let i = 0; i < INITIAL_RANDOM; i++) {
      list.push({ id: uid(), preset: randomPreset(rng) });
    }
  }
  return list;
}

export function addRandomVariations(state, imageId) {
  const list = variationsFor(state, imageId);
  const rng = mulberry32(randomSeed());
  for (let i = 0; i < ADD_BATCH; i++) {
    list.push({ id: uid(), preset: randomPreset(rng) });
  }
  return list;
}

// Five variations from a chosen color; dither settings come from the anchor.
export function addColorVariations(state, imageId, baseHex, anchorPreset) {
  const list = variationsFor(state, imageId);
  const rng = mulberry32(randomSeed());
  const anchor = anchorPreset || list[list.length - 1]?.preset || null;
  const generated = colorVariations(baseHex, anchor, rng);
  for (const preset of generated) list.push({ id: uid(), preset });
  return list;
}

export function initVariations(ctx) {
  const grid = document.getElementById('var-grid');

  grid.addEventListener('click', (e) => {
    const tile = e.target.closest('.tile');
    if (!tile) return;
    const imageId = ctx.state.activeImageId;
    const variationId = tile.dataset.variationId;
    if (imageId && variationId) ctx.openEditor(imageId, variationId);
  });

  document.getElementById('btn-add5').addEventListener('click', () => {
    const imageId = ctx.state.activeImageId;
    if (!imageId) return;
    addRandomVariations(ctx.state, imageId);
    refreshVariations(ctx);
    ctx.toast('Added 5 random variations');
  });

  const btnMine = document.getElementById('btn-mine');
  if (btnMine) {
    btnMine.addEventListener('click', () => {
      const imageId = ctx.state.activeImageId;
      if (!imageId) return;
      const added = addSavedVariations(ctx.state, imageId);
      refreshVariations(ctx);
      ctx.toast(added ? `Added ${added} presets` : 'All saved presets are already in the grid');
    });
  }

  document.getElementById('btn-color5').addEventListener('click', () => {
    const imageId = ctx.state.activeImageId;
    if (!imageId) return;
    const baseHex = document.getElementById('base-color').value || '#ff7b00';

    const vars = variationsFor(ctx.state, imageId);
    const anchorId = ctx.state.activeVariationId;
    const anchor =
      (anchorId && vars.find((v) => v.id === anchorId)?.preset) ||
      vars[vars.length - 1]?.preset ||
      null;

    addColorVariations(ctx.state, imageId, baseHex, anchor);
    refreshVariations(ctx);
    ctx.toast('Added 5 color variations');
  });

  document.getElementById('btn-import').addEventListener('click', () => {
    document.getElementById('file-presets').click();
  });

  // Tile zoom: change the column-size CSS variable without re-rendering canvases.
  const zoom = document.getElementById('tile-zoom');
  if (zoom) {
    const apply = () => grid.style.setProperty('--tile-min', `${zoom.value}px`);
    zoom.addEventListener('input', apply);
    apply();
  }
}

export function refreshVariations(ctx) {
  const grid = document.getElementById('var-grid');
  const title = document.getElementById('var-title');
  const image = ctx.activeImage();
  const imageId = ctx.state.activeImageId;

  title.textContent = image ? `Variations · ${image.name}` : 'Variations';
  grid.innerHTML = '';
  if (!image || !imageId) return;

  const list = ensureVariations(ctx.state, imageId);
  const frag = document.createDocumentFragment();

  for (const variation of list) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'tile';
    btn.dataset.variationId = variation.id;

    const canvasWrap = document.createElement('div');
    canvasWrap.className = 'tile-canvas';
    const canvas = document.createElement('canvas');
    canvas.width = TILE_PX;
    canvas.height = TILE_PX;
    canvasWrap.appendChild(canvas);

    const label = document.createElement('span');
    label.className = 'tile-label';
    label.textContent = variation.preset.name || 'Variation';
    label.title = label.textContent;

    btn.append(canvasWrap, label);
    frag.appendChild(btn);

    try {
      renderTile(canvas, image.img, variation.preset);
    } catch (err) {
      console.error('tile render failed', err);
    }
  }

  grid.appendChild(frag);
}
