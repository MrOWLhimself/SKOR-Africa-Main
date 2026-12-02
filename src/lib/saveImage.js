/* global document, window, navigator, URL, File, Blob, fetch, setTimeout */
// Saving an image so it lands in the phone's Photos / Gallery, not as a file in Downloads.
// Websites cannot write to the gallery directly, so on phones we use the two routes that do reach it:
//  1. the phone's share sheet with just the image ("Save Image" on iPhone, "Save to gallery/Photos" on Android);
//  2. if the share sheet is not available, a full-screen preview: press and hold the image, then "Save to Photos" /
//     "Download image" (both save into the gallery).
// On computers the normal download is kept.

export const isPhone = () => {
  const ua = navigator.userAgent || '';
  return /Android|iPhone|iPad|iPod|Mobile/i.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
};

async function toBlob(img) {
  if (img instanceof Blob) return img;
  if (typeof img === 'string') return (await fetch(img)).blob(); // data: or blob: URL
  if (img && typeof img.toBlob === 'function') return new Promise((res) => img.toBlob((b) => res(b), 'image/png')); // canvas
  throw new Error('Nothing to save');
}

function desktopDownload(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = filename; a.rel = 'noopener'; a.style.display = 'none';
  document.body.appendChild(a); a.click();
  setTimeout(() => { a.remove(); URL.revokeObjectURL(url); }, 60000);
}

/** Full-screen "press and hold to save" preview (no React needed, works from any button). */
function holdToSave(blob, filename) {
  const url = URL.createObjectURL(blob);
  const ios = /iPhone|iPad|iPod|Macintosh/i.test(navigator.userAgent || '');
  const wrap = document.createElement('div');
  wrap.setAttribute('role', 'dialog'); wrap.setAttribute('aria-label', 'Save image');
  wrap.style.cssText = 'position:fixed;inset:0;z-index:2147483000;background:#050505;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:14px;padding:20px 16px;font-family:system-ui,sans-serif;color:#fff;text-align:center';
  wrap.innerHTML = `
    <p style="margin:0;font-weight:800;font-size:17px">Save to your ${ios ? 'Photos' : 'gallery'}</p>
    <p style="margin:0;font-size:14px;opacity:.8;max-width:340px">Press and hold the image, then tap <b>${ios ? 'Save to Photos' : 'Download image'}</b>.</p>
    <img alt="" style="max-width:100%;max-height:64vh;border-radius:12px;box-shadow:0 10px 40px rgba(0,0,0,.6);-webkit-touch-callout:default;user-select:auto">
    <div style="display:flex;gap:10px">
      <button type="button" data-a="close" style="min-height:44px;padding:0 22px;border-radius:12px;border:0;background:#BFFE00;color:#071008;font-weight:800;font-size:15px">Done</button>
      <button type="button" data-a="file" style="min-height:44px;padding:0 16px;border-radius:12px;border:1px solid rgba(255,255,255,.3);background:transparent;color:#fff;font-size:13px">Save as file</button>
    </div>`;
  wrap.querySelector('img').src = url;
  const close = () => { wrap.remove(); setTimeout(() => URL.revokeObjectURL(url), 1000); };
  wrap.addEventListener('click', (e) => {
    const a = e.target?.getAttribute?.('data-a');
    if (a === 'close' || e.target === wrap) close();
    if (a === 'file') desktopDownload(blob, filename);
  });
  document.body.appendChild(wrap);
}

/**
 * Saves an image (Blob, data URL or canvas) to the device.
 * Returns 'shared' (share sheet used), 'preview' (press-and-hold preview shown), 'downloaded' (computer) or 'cancelled'.
 */
export async function saveImageToDevice(img, filename = 'skor.png') {
  const blob = await toBlob(img);
  const name = /\.(png|jpe?g|webp)$/i.test(filename) ? filename : `${filename}.png`;
  if (!isPhone()) { desktopDownload(blob, name); return 'downloaded'; }
  const file = new File([blob], name, { type: blob.type || 'image/png' });
  if (navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file] }); return 'shared'; } // image only, so "Save Image" shows in the sheet
    catch (e) { if (e?.name === 'AbortError') return 'cancelled'; }
  }
  holdToSave(blob, name);
  return 'preview';
}

/** Short message for a toast after saving. */
export const savedMessage = (how) => ({ shared: 'Choose "Save Image" to put it in your Photos.', preview: '', downloaded: 'Image downloaded.', cancelled: '' }[how] || '');
