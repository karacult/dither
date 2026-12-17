import { normalizePreset } from './schema.js';
import { parseImportedData } from './antlii.js';
import { uid, downloadText } from '../dither/util.js';

// v2 key: schema with noise/paletteId/use/reverse. The old v1 key is not reused so
// migrated presets without noise parameters do not get mixed into the new store.
const STORAGE_KEY = 'ditherstudio.presets.v2';

// Keep Unicode letters/digits in file and preset names without embedding literal
// non-ASCII ranges in the source.
const UNSAFE_NAME = /[^\p{L}\p{N}_-]+/gu;

export function listPresets() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const arr = JSON.parse(raw);
    return Array.isArray(arr) ? arr : [];
  } catch {
    return [];
  }
}

function saveAll(presets) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(presets));
    return true;
  } catch (e) {
    console.error('localStorage save failed', e);
    return false;
  }
}

function uniqueName(name, existing) {
  const names = new Set(existing.map((p) => p.name));
  if (!names.has(name)) return name;
  let i = 2;
  while (names.has(`${name} ${i}`)) i++;
  return `${name} ${i}`;
}

// Saves a preset. nameOverride is the name from the save dialog (entered by the user).
export function addPreset(input, nameOverride) {
  const presets = listPresets();
  const preset = normalizePreset(input);
  preset.__id = uid();
  const wanted = (nameOverride && String(nameOverride).trim()) || preset.name || 'My preset';
  preset.name = uniqueName(wanted.slice(0, 60), presets);
  presets.unshift(preset);
  saveAll(presets);
  return preset;
}

export function removePreset(id) {
  const presets = listPresets().filter((p) => p.__id !== id);
  saveAll(presets);
}

// Import files: .json (our v1/v2 or antlii) and .js (allpresets.js with var declarations).
export async function importFiles(fileList) {
  const files = Array.from(fileList || []);
  const added = [];
  const errors = [];

  for (const file of files) {
    try {
      const text = await file.text();
      const isJs = /\.js$/i.test(file.name);
      let parsed = [];
      if (isJs) {
        parsed = parseImportedData(null, text);
      } else {
        let data;
        try {
          data = JSON.parse(text);
        } catch {
          // It may be a JS object literal without a var wrapper.
          parsed = parseImportedData(null, text);
          data = undefined;
        }
        if (data !== undefined) parsed = parseImportedData(data, null);
      }

      if (!parsed.length) {
        errors.push(`${file.name}: no presets found`);
        continue;
      }

      const existing = listPresets();
      const knownNames = new Set(existing.map((p) => p.name));
      for (const p of parsed) {
        const preset = normalizePreset(p);
        preset.__id = uid();
        if (knownNames.has(preset.name)) {
          preset.name = uniqueName(preset.name, existing);
        }
        knownNames.add(preset.name);
        existing.unshift(preset);
        added.push(preset);
      }
      saveAll(existing);
    } catch (e) {
      console.error(e);
      errors.push(`${file.name}: read error`);
    }
  }

  return { added, errors };
}

// Clean export of our schema (no internal __id and no original antlii raw).
export function exportPreset(preset) {
  const clean = normalizePreset(preset);
  delete clean.__id;
  delete clean.raw;
  const blob = JSON.stringify(clean, null, 2);
  const safeName = (preset.name || 'dither-preset').replace(UNSAFE_NAME, '_');
  downloadText(blob, `${safeName}.json`);
}
