import { normalizePreset, isOurPreset, DEFAULT_COLORS } from './schema.js';
import { uid } from '../dither/util.js';
import { ANTLII_VAR_NAMES } from './antlii-names.js';

// Checks that an object looks like an antlii preset (v0.30.x).
export function isAntliiPreset(o) {
  return (
    o &&
    typeof o === 'object' &&
    !isOurPreset(o) &&
    (Boolean(o.dither) || Boolean(o.colorPalette) || Boolean(o.gradient))
  );
}

function parseMatrix(value, ditherType) {
  const s = String(value || ditherType || '').toLowerCase();
  if (s.includes('bayer2')) return 2;
  if (s.includes('bayer8') || s.includes('bayer16') || s.includes('noise')) return 8;
  if (s.includes('bayer4')) return 4;
  if (s.includes('pixel') || s.includes('custom')) return 4;
  if (s.includes('bayer')) return 4;
  return 4;
}

// Selected gradient palette: g.palette is 1..30, colorPalette[N] holds colors/use/reverse.
function pickPalette(a) {
  const palettes = a.colorPalette;
  const g = a.gradient || {};
  const paletteId = g.palette != null && g.palette !== '' ? Number(g.palette) : null;
  const empty = {
    colors: null,
    use: [true, true, true, true, true],
    reverse: false,
    paletteId: Number.isInteger(paletteId) ? paletteId : null,
  };
  if (!palettes || typeof palettes !== 'object') return empty;

  let selected = null;
  if (paletteId != null && palettes[paletteId]) selected = palettes[paletteId];
  if (!selected) {
    const keys = Object.keys(palettes);
    if (keys.length) selected = palettes[keys[0]];
  }
  if (!selected || !Array.isArray(selected.color)) return empty;

  const colors = selected.color.filter((c) => typeof c === 'string');
  const use = Array.isArray(selected.use)
    ? selected.use.slice(0, 5).map((v) => v !== false)
    : [true, true, true, true, true];
  while (use.length < 5) use.push(true);

  return {
    colors: colors.length ? colors : null,
    use,
    reverse: !!selected.reverse,
    paletteId: Number.isInteger(paletteId) ? paletteId : null,
  };
}

// Maps one antlii preset into our v2 schema.
export function mapAntliiPreset(a, keyName) {
  const d = a.dither || {};
  const g = a.gradient || {};
  // noise/ascii/halftone types render through the shared threshold path; matrix uses Bayer.
  const type = d.type === 'matrix' ? 'matrix' : 'noise';
  const { colors, use, reverse, paletteId } = pickPalette(a);
  const background = a.obj && a.obj.canvas ? a.obj.canvas : '#ffffff';
  const gradientMode = g.type !== 'original';

  const mapped = {
    version: 2,
    name:
      ANTLII_VAR_NAMES[keyName] ||
      keyName ||
      a.name ||
      d.type ||
      'antlii preset',
    dither: {
      type,
      matrix: parseMatrix(d.matrix, d.type),
      noise: d.noise || 'noise64',
      texture: d.texture ?? 2,
      pixel: Math.max(1, Math.round(Number(d.scale) || 1)),
      levels: Math.max(1, Math.round(Number(d.step) || 14)),
      contrast: Number(d.contrast) || 1,
      brightness: Number(d.brightness) || 1,
      saturation: gradientMode ? 1 : 0,
      invert: false,
    },
    color: {
      mode: gradientMode ? 'gradient' : 'original',
      paletteId,
      colors: colors || [...DEFAULT_COLORS],
      use,
      reverse,
      background,
    },
    __antliiRaw: a,
  };

  const preset = normalizePreset(mapped);
  preset.__id = uid();
  return preset;
}

// Extracts `var NAME = { ... };` objects from allpresets.js text without executing code.
// Returns [{ name, object }].
export function extractPresetDeclarations(text) {
  const results = [];
  const re = /(?:var|let|const)\s+([A-Za-z_$][\w$]*)\s*=\s*/g;
  let m;
  while ((m = re.exec(text))) {
    const name = m[1];
    let i = re.lastIndex;
    while (i < text.length && text[i] !== '{' && text[i] !== ';') i++;
    if (text[i] !== '{') continue;

    let depth = 0;
    let inStr = false;
    let quote = '';
    let escaped = false;
    const start = i;
    for (; i < text.length; i++) {
      const ch = text[i];
      if (inStr) {
        if (escaped) escaped = false;
        else if (ch === '\\') escaped = true;
        else if (ch === quote) inStr = false;
        continue;
      }
      if (ch === '"' || ch === "'" || ch === '`') {
        inStr = true;
        quote = ch;
      } else if (ch === '{') depth++;
      else if (ch === '}') {
        depth--;
        if (depth === 0) {
          const slice = text.slice(start, i + 1);
          const parsed = tryParseObjectLiteral(slice);
          if (parsed) results.push({ name, object: parsed });
          break;
        }
      }
    }
  }
  return results;
}

// Decodes a JS string literal (including surrounding quotes) into its value.
// Needed for single/backtick strings that are not valid JSON, e.g. ASCII art
// containing a double quote inside single quotes.
function decodeJSStringLiteral(raw) {
  const inner = raw.slice(1, -1);
  let out = '';
  for (let i = 0; i < inner.length; i++) {
    const ch = inner[i];
    if (ch !== '\\') {
      out += ch;
      continue;
    }
    const next = inner[i + 1];
    if (next === undefined) {
      out += '\\';
      break;
    }
    i++;
    switch (next) {
      case 'n': out += '\n'; break;
      case 't': out += '\t'; break;
      case 'r': out += '\r'; break;
      case 'b': out += '\b'; break;
      case 'f': out += '\f'; break;
      case 'v': out += '\v'; break;
      case '0': out += '\0'; break;
      case 'x': {
        const hex = inner.slice(i + 1, i + 3);
        if (/^[0-9a-fA-F]{2}$/.test(hex)) {
          out += String.fromCharCode(parseInt(hex, 16));
          i += 2;
        } else {
          out += next;
        }
        break;
      }
      case 'u': {
        if (inner[i + 2] === '{') {
          const end = inner.indexOf('}', i + 3);
          const code = end > -1 ? inner.slice(i + 3, end) : '';
          if (/^[0-9a-fA-F]+$/.test(code)) {
            out += String.fromCodePoint(parseInt(code, 16));
            i = end;
          } else {
            out += next;
          }
        } else {
          const hex = inner.slice(i + 2, i + 6);
          if (/^[0-9a-fA-F]{4}$/.test(hex)) {
            out += String.fromCharCode(parseInt(hex, 16));
            i += 4;
          } else {
            out += next;
          }
        }
        break;
      }
      default:
        // \' \" \\ \/ \` and others: keep the character after the backslash.
        out += next;
    }
  }
  return out;
}

// Splits text into string literals and code; quotes keys only in code so that
// string contents (ASCII art, hex colors, font names) are never modified.
function quoteUnquotedKeys(src) {
  const parts = [];
  const n = src.length;
  let i = 0;
  let last = 0;
  while (i < n) {
    const ch = src[i];
    if (ch === '"' || ch === "'" || ch === '`') {
      let j = i + 1;
      while (j < n) {
        if (src[j] === '\\') {
          j += 2;
          continue;
        }
        if (src[j] === ch) {
          j++;
          break;
        }
        j++;
      }
      parts.push({ str: false, text: src.slice(last, i) });
      parts.push({ str: true, text: src.slice(i, j) });
      i = j;
      last = j;
    } else {
      i++;
    }
  }
  parts.push({ str: false, text: src.slice(last) });

  return parts
    .map((p) => {
      if (p.str) return JSON.stringify(decodeJSStringLiteral(p.text));
      return p.text
        .replace(/([{,]\s*)([A-Za-z_$][\w$]*|\d+)(\s*):/g, '$1"$2"$3:')
        .replace(/,(\s*[}\]])/g, '$1'); // trailing commas are invalid in JSON
    })
    .join('');
}

// Turns a JS object literal (unquoted/numeric keys) into JSON and parses it.
function tryParseObjectLiteral(src) {
  try {
    return JSON.parse(src);
  } catch {
    /* continue with key quoting */
  }
  try {
    return JSON.parse(quoteUnquotedKeys(src));
  } catch {
    return null;
  }
}

// Parses already-parsed JSON (or .js text) into an array of our presets.
export function parseImportedData(data, rawText) {
  const out = [];

  const pushAny = (value, key) => {
    if (!value) return;
    if (isOurPreset(value)) {
      const p = normalizePreset(value);
      p.__id = uid();
      out.push(p);
    } else if (isAntliiPreset(value)) {
      out.push(mapAntliiPreset(value, key));
    }
  };

  if (typeof data === 'string' && rawText == null) {
    // Text was passed: try JSON first, then JS declarations.
    rawText = data;
    data = null;
  }

  if (data == null && rawText != null) {
    let parsed = null;
    try {
      parsed = JSON.parse(rawText);
    } catch {
      parsed = null;
    }
    if (parsed != null) {
      parseImportedData(parsed, null).forEach((p) => out.push(p));
    } else {
      for (const { name, object } of extractPresetDeclarations(rawText)) {
        if (isAntliiPreset(object)) out.push(mapAntliiPreset(object, name));
      }
    }
    return out;
  }

  if (Array.isArray(data)) {
    data.forEach((item, i) => pushAny(item, item && item.name ? item.name : `preset${i + 1}`));
    return out;
  }

  if (data && typeof data === 'object') {
    // A single preset.
    if (isOurPreset(data) || isAntliiPreset(data)) {
      pushAny(data, data.name);
      return out;
    }
    // A collection: name -> preset (allpresets export or a preset pack).
    for (const [key, value] of Object.entries(data)) {
      if (value && typeof value === 'object') {
        if (isOurPreset(value) || isAntliiPreset(value)) pushAny(value, key);
      }
    }
  }
  return out;
}
