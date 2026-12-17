// Upload screen: drag and drop, file picker, and the global "Add photos" button.
export function initUpload(ctx) {
  const dz = document.getElementById('dropzone');
  const fileInput = document.getElementById('file-photos');
  const addBtn = document.getElementById('btn-add-photos');

  const openPicker = () => fileInput.click();

  addBtn.addEventListener('click', openPicker);
  dz.addEventListener('click', openPicker);
  dz.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      openPicker();
    }
  });

  fileInput.addEventListener('change', async () => {
    if (fileInput.files && fileInput.files.length) {
      await ctx.loadImageFiles(fileInput.files);
    }
    fileInput.value = '';
  });

  const setOver = (on) => dz.classList.toggle('over', on);
  ['dragenter', 'dragover'].forEach((ev) =>
    dz.addEventListener(ev, (e) => {
      e.preventDefault();
      setOver(true);
    })
  );
  ['dragleave', 'dragend'].forEach((ev) =>
    dz.addEventListener(ev, (e) => {
      e.preventDefault();
      setOver(false);
    })
  );
  dz.addEventListener('drop', async (e) => {
    e.preventDefault();
    setOver(false);
    if (e.dataTransfer?.files?.length) {
      await ctx.loadImageFiles(e.dataTransfer.files);
    }
  });

  // Stop the browser from opening a file dropped outside the drop zone.
  window.addEventListener('dragover', (e) => e.preventDefault());
  window.addEventListener('drop', (e) => e.preventDefault());
}
