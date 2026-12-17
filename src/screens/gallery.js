// Source gallery screen: 5-per-row grid, removal, click a photo to open its variations.
export function initGallery(ctx) {
  const grid = document.getElementById('gallery-grid');

  grid.addEventListener('click', (e) => {
    const removeBtn = e.target.closest('.g-remove');
    const thumb = e.target.closest('.g-thumb');
    if (!thumb && !removeBtn) return;

    const item = e.target.closest('.g-item');
    const imageId = item?.dataset.imageId;
    if (!imageId) return;

    if (removeBtn) {
      e.stopPropagation();
      ctx.removeImage(imageId);
      return;
    }
    if (thumb) {
      ctx.openImage(imageId);
    }
  });
}

export function refreshGallery(ctx) {
  const grid = document.getElementById('gallery-grid');
  const count = document.getElementById('gallery-count');
  const images = ctx.state.images;

  count.textContent = images.length ? `· ${images.length}` : '';
  grid.innerHTML = '';

  const frag = document.createDocumentFragment();
  for (const image of images) {
    const fig = document.createElement('figure');
    fig.className = 'g-item';
    fig.dataset.imageId = image.id;

    const thumb = document.createElement('button');
    thumb.className = 'g-thumb';
    thumb.type = 'button';
    thumb.title = `Variations: ${image.name}`;
    const im = document.createElement('img');
    im.src = image.url;
    im.alt = image.name;
    im.loading = 'lazy';
    thumb.appendChild(im);

    const cap = document.createElement('figcaption');
    const name = document.createElement('span');
    name.className = 'g-name';
    name.textContent = image.name;
    name.title = image.name;

    const remove = document.createElement('button');
    remove.className = 'g-remove';
    remove.type = 'button';
    remove.title = 'Remove photo';
    remove.textContent = '×';

    cap.append(name, remove);
    fig.append(thumb, cap);
    frag.appendChild(fig);
  }
  grid.appendChild(frag);
}
