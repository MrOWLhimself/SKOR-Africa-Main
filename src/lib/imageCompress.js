// Shrinks photos in the browser before upload: longest edge capped, re-encoded as WebP (JPEG where WebP is unsupported).
// A typical 4–8 MB phone photo becomes about 150–400 KB at 1600 px with no visible loss on a phone screen.

const canvasFor = (w, h) => {
  if (typeof OffscreenCanvas !== 'undefined') return new OffscreenCanvas(w, h);
  const c = document.createElement('canvas'); c.width = w; c.height = h; return c;
};

async function toBlob(canvas, type, quality) {
  if (canvas.convertToBlob) return canvas.convertToBlob({ type, quality });
  return new Promise((resolve) => canvas.toBlob(resolve, type, quality));
}

async function decode(file) {
  if (typeof createImageBitmap === 'function') {
    try { return await createImageBitmap(file, { imageOrientation: 'from-image' }); } catch { /* fall back */ }
  }
  const url = URL.createObjectURL(file);
  try {
    const img = new Image(); img.decoding = 'async'; img.src = url;
    await img.decode();
    return img;
  } finally { URL.revokeObjectURL(url); }
}

/**
 * @param {File|Blob} file image file
 * @param {{maxEdge?: number, quality?: number, maxBytes?: number}} opts
 * @returns {Promise<{blob: Blob, width: number, height: number, type: string}>}
 */
export async function compressImage(file, { maxEdge = 1600, quality = 0.8, maxBytes = 950 * 1024 } = {}) {
  const src = await decode(file);
  const sw = src.width || src.naturalWidth, sh = src.height || src.naturalHeight;
  let edge = maxEdge, q = quality, out = null, w = sw, h = sh;
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const scale = Math.min(1, edge / Math.max(sw, sh));
    w = Math.max(1, Math.round(sw * scale)); h = Math.max(1, Math.round(sh * scale));
    const canvas = canvasFor(w, h);
    const ctx = canvas.getContext('2d');
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(src, 0, 0, w, h);
    let blob = await toBlob(canvas, 'image/webp', q);
    if (!blob || blob.type !== 'image/webp') blob = await toBlob(canvas, 'image/jpeg', q);
    out = blob;
    if (out && out.size <= maxBytes) break;
    q = Math.max(0.5, q - 0.12); edge = Math.round(edge * 0.85);
  }
  if (src.close) src.close();
  if (!out) throw new Error('This photo could not be processed. Try a JPG or PNG.');
  return { blob: out, width: w, height: h, type: out.type };
}

/** True for photos worth shrinking (not SVG/GIF, which lose their meaning when redrawn). */
export const isCompressibleImage = (file) => /^image\/(jpeg|jpg|png|webp|heic|heif)$/i.test(file?.type || '');

export const formatBytes = (n) => (n >= 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);
