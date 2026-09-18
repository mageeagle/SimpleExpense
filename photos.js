// Photo pipeline. Pure sizing helper is Node-testable; processPhoto is browser-only.
(function () {
  const MAX_SIDE = 1600;
  const JPEG_QUALITY = 0.75;

  function computeTargetSize(width, height, maxSide = MAX_SIDE) {
    const scale = Math.min(1, maxSide / Math.max(width, height));
    return {
      width: Math.round(width * scale),
      height: Math.round(height * scale),
    };
  }

  async function processPhoto(source, opts = {}) {
    const bitmap = await createImageBitmap(source);
    try {
      const { width, height } = computeTargetSize(bitmap.width, bitmap.height);
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(bitmap, 0, 0, width, height);
      if (opts.grayscale) {
        const img = ctx.getImageData(0, 0, width, height);
        const d = img.data;
        for (let i = 0; i < d.length; i += 4) {
          const gray = Math.round(0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]);
          d[i] = d[i + 1] = d[i + 2] = gray;
        }
        ctx.putImageData(img, 0, 0);
      }
      const blob = await new Promise((res, rej) =>
        canvas.toBlob(b => (b ? res(b) : rej(new Error('toBlob returned null'))), 'image/jpeg', JPEG_QUALITY)
      );
      return { blob, width, height };
    } finally {
      bitmap.close();
    }
  }

  const api = { computeTargetSize, processPhoto };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else window.SEPhotos = api;
})();
