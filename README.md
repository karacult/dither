# Dither Studio

A local workbench for image dithering. Drop one or more photos in, browse a grid of generated variations, open any tile in the editor, and download the result at full resolution.

This is an independent rebuild of the DITHR web tool from antlii.work (version 0.30.2). It reproduces the original's core algorithms and workflow, but leaves out video, 3D models, and license checks.

## Features

- Multiple photos at once: drag and drop or file picker, gallery grid with five columns.
- Variations per photo: 5 random tiles plus 5 built from your saved presets. If you have no saved presets yet, the app generates extra random ones instead.
- The "+5 random" button adds a batch and also pulls in saved presets without duplicates. The "My presets" button adds them on demand.
- Color-based generation: pick a base color and get 5 harmony palettes: monochrome, analogous, complementary, split, and triadic.
- Tiles are square and the image fills them with no white bars. A slider controls grid size.
- Editor: large preview on the left, Tweakpane controls on the right. Settings include dither type (blue-noise or Bayer), texture size and index, scale, posterization, contrast, brightness, inversion, color mode, background, gradient reverse, five colors, and per-color use toggles.
- A dropdown with the 30 built-in antlii palettes, each shown as a gradient swatch.
- Preview zoom: plus/minus buttons, a 50% to 400% slider, and Fit / 100% modes.
- Full-resolution PNG export, up to 4096 px on the long edge. Named preset saving to localStorage, plus JSON import and export. The original antlii allpresets.js and regular preset JSON both import: the 24 built-in antlii sets are converted to the local format.
- All processing happens in the browser. Photos never leave your machine; there is no backend and no accounts.

## Quick start

Requires Node.js 18 or newer.

```bash
npm install
npm run dev
```

The dev server runs at http://localhost:5173.

Production build and local preview:

```bash
npm run build
npm run preview
```

The static output lands in `dist/` and can be hosted on any static file server.

## How to use

1. Drag photos onto the drop zone or click it to choose files. You can select several at once.
2. Click a photo in the gallery to open its variations.
3. Scroll the tiles. Add random, color, or saved-preset batches with the buttons above the grid.
4. Click a tile to open the editor. Dither, color, and palette settings are on the right, zoom controls are above the preview.
5. "Download PNG" saves the image. "Save preset" stores the current settings under a name; those tiles are mixed into the variations for every photo you open afterward.

## Presets and import

Use "Export JSON" to save your settings and "Import presets" to bring them back. Import accepts `.json` and `.js` files, including the original antlii `allpresets.js`. Antlii presets are converted to local schema v2. Fields specific to ASCII, halftone, and 3D modes are kept inside `raw`, but dedicated renderers for those modes are not implemented yet.

Saved presets live in the browser's localStorage. Clearing site data removes them, so export important sets to JSON.

## Credits and third-party assets

- The dithering algorithm, gradient palettes, and preset values were reproduced from the client-side code of DITHR Tool v0.30.2: https://antlii.work/dithr-tool and https://antlii.github.io/dithr-tool/ .
- The blue-noise textures were downloaded from the same site. They are the free blue-noise textures by Christoph Peters: https://momentsingraphics.de/BlueNoise.html .
- The 30 color palettes and preset display names were extracted from the public antlii `allpresets.js`.

This is an independent educational rebuild and is not affiliated with ANTLII. Trademarks, textures, and palettes belong to their authors and are used under the terms of the source resources. If a rights holder objects to the redistribution of these assets, open an issue and the assets will be removed or replaced.

## Limitations

There is no ASCII art, no halftone or CMYK renderer, no video processing, and no 3D (OBJ/STL) support, and no license checks. Imported presets of those types fall back to the shared noise/gradient path. This is a local tool with no server: presets and state exist only in your browser.
