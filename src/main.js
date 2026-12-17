import './styles.css';
import { loadImageFiles } from './images.js';
import { initUpload } from './screens/upload.js';
import { initGallery, refreshGallery } from './screens/gallery.js';
import {
  initVariations,
  refreshVariations,
  ensureVariations,
  addPresetTiles,
  addSavedVariations,
  addRandomVariations,
} from './screens/variations.js';
import { initEditor, openEditor, closeEditor, rerenderEditor } from './screens/editor.js';
import { importFiles } from './presets/store.js';
import { ensureTextures } from './dither/engine.js';

const state = {
  images: [], // { id, name, img, url }
  activeImageId: null,
  activeVariationId: null,
  variations: {}, // imageId -> [{ id, preset }]
  savedTileIds: {}, // imageId -> Set<storePresetId>
};

const screens = {
  upload: document.getElementById('screen-upload'),
  gallery: document.getElementById('screen-gallery'),
  variations: document.getElementById('screen-variations'),
  editor: document.getElementById('screen-editor'),
};

let toastTimer = 0;
function toast(message) {
  const el = document.getElementById('toast');
  el.textContent = message;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 2800);
}

function showScreen(name) {
  for (const [key, el] of Object.entries(screens)) {
    el.classList.toggle('active', key === name);
  }
  window.scrollTo(0, 0);
}

function activeImage() {
  return state.images.find((im) => im.id === state.activeImageId) || null;
}

async function handleFiles(fileList) {
  const { images, failed } = await loadImageFiles(fileList);
  if (images.length) {
    state.images.push(...images);
    const onGallery = screens.gallery.classList.contains('active');
    refreshGallery(ctx);
    if (!onGallery) showScreen('gallery');
    toast(`Loaded ${images.length} photo(s)`);
  }
  if (failed.length) {
    toast(`Could not load: ${failed.join(', ')}`);
  }
}

function removeImage(imageId) {
  const idx = state.images.findIndex((im) => im.id === imageId);
  if (idx === -1) return;
  const [removed] = state.images.splice(idx, 1);
  URL.revokeObjectURL(removed.url);
  delete state.variations[imageId];
  delete state.savedTileIds[imageId];

  if (state.activeImageId === imageId) {
    state.activeImageId = null;
    state.activeVariationId = null;
    closeEditor();
  }

  refreshGallery(ctx);
  if (!state.images.length) {
    showScreen('upload');
  } else if (
    screens.variations.classList.contains('active') ||
    screens.editor.classList.contains('active')
  ) {
    showScreen('gallery');
  }
}

function openImage(imageId) {
  const image = state.images.find((im) => im.id === imageId);
  if (!image) return;
  state.activeImageId = imageId;
  state.activeVariationId = null;
  ensureVariations(state, imageId);
  showScreen('variations');
  refreshVariations(ctx);
}

function backToGallery() {
  state.activeImageId = null;
  state.activeVariationId = null;
  closeEditor();
  showScreen('gallery');
  refreshGallery(ctx);
}

// A preset saved in the editor is immediately added as a tile to the current photo.
function onPresetSaved(saved) {
  const imageId = state.activeImageId;
  if (!imageId || !saved) return;
  addPresetTiles(state, imageId, [saved]);
  if (screens.variations.classList.contains('active')) refreshVariations(ctx);
}

const ctx = {
  state,
  toast,
  showScreen,
  activeImage,
  loadImageFiles: handleFiles,
  removeImage,
  openImage,
  onPresetSaved,
  openEditor: (imageId, variationId) => openEditor(ctx, imageId, variationId),
  screens: { refreshVariations },
};

// "Back" navigation via buttons with data-back.
document.querySelectorAll('[data-back]').forEach((btn) => {
  btn.addEventListener('click', () => {
    if (btn.dataset.back === 'gallery') backToGallery();
  });
});

// "+5 random": always fill the grid with all saved presets (no duplicates).
document.getElementById('btn-add5').addEventListener('click', () => {
  const imageId = state.activeImageId;
  if (!imageId) return;
  addRandomVariations(state, imageId);
  const addedSaved = addSavedVariations(state, imageId);
  refreshVariations(ctx);
  toast(
    addedSaved
      ? `+5 random and ${addedSaved} saved`
      : 'Added 5 random variations'
  );
});

// Preset import (button in variations + hidden input).
document.getElementById('file-presets').addEventListener('change', async (e) => {
  const files = e.target.files;
  if (files && files.length) {
    const { added, errors } = await importFiles(files);
    const messages = [];

    if (added.length) {
      messages.push(`Imported ${added.length} presets`);
      const imageId = state.activeImageId;
      if (imageId && screens.variations.classList.contains('active')) {
        addPresetTiles(state, imageId, added);
        refreshVariations(ctx);
        requestAnimationFrame(() => {
          document
            .querySelector('#var-grid .tile:last-child')
            ?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        });
      }
    }
    if (errors.length) messages.push(errors.join('; '));
    if (messages.length) toast(messages.join('. '));
  }
  e.target.value = '';
});

initUpload(ctx);
initGallery(ctx);
initVariations(ctx);
initEditor(ctx);
refreshGallery(ctx);
showScreen('upload');

// Blue-noise textures load asynchronously; re-render the current screen once ready.
ensureTextures()
  .then(() => {
    if (screens.variations.classList.contains('active')) refreshVariations(ctx);
    if (screens.editor.classList.contains('active')) rerenderEditor();
  })
  .catch((e) => console.warn('textures load failed, using bayer fallback', e));
