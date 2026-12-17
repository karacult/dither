import { uid } from './dither/util.js';

// Loads image files into HTMLImageElement with object URLs.
// Returns { images, failed }: the loaded images and the names of files that failed.
export function loadImageFiles(fileList) {
  const files = Array.from(fileList || []).filter(
    (f) => f && f.type && f.type.startsWith('image/')
  );

  const tasks = files.map(
    (file) =>
      new Promise((resolve) => {
        const url = URL.createObjectURL(file);
        const img = new Image();
        img.onload = () => resolve({ ok: true, image: { id: uid(), name: file.name, img, url } });
        img.onerror = () => {
          URL.revokeObjectURL(url);
          resolve({ ok: false, name: file.name });
        };
        img.src = url;
      })
  );

  return Promise.all(tasks).then((results) => {
    const images = [];
    const failed = [];
    for (const r of results) {
      if (r.ok) images.push(r.image);
      else failed.push(r.name);
    }
    return { images, failed };
  });
}
