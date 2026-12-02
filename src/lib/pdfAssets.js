/* global fetch, AbortController, FileReader, Image */
// Shared image helpers for PDF documents.
// Each image URL is fetched once per session (logos repeat on every page), slow hosts time out instead of
// blocking the document, large images are shrunk before embedding, and QR codes are drawn on the device.
const images = new Map();
const qrs = new Map();

function readAsDataUrl(blob) {
  return new Promise((resolve, reject) => { const fr = new FileReader(); fr.onload = () => resolve(fr.result); fr.onerror = reject; fr.readAsDataURL(blob); });
}

function shrink(dataUrl, max) {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const scale = Math.min(1, max / Math.max(img.width || 1, img.height || 1));
      if (scale >= 1 && dataUrl.startsWith('data:image/png')) { resolve(dataUrl); return; }
      const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(img.width * scale)); c.height = Math.max(1, Math.round(img.height * scale));
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      try { resolve(c.toDataURL('image/png')); } catch { resolve(dataUrl); }
    };
    img.onerror = () => resolve(null);
    img.src = dataUrl;
  });
}

/** PNG data URL for an image, or null when it cannot load within the timeout. */
export function pdfImage(url, { max = 400, timeout = 6000 } = {}) {
  if (!url) return Promise.resolve(null);
  if (String(url).startsWith('data:')) return Promise.resolve(url);
  const key = `${url}|${max}`;
  if (!images.has(key)) {
    images.set(key, (async () => {
      const ctl = typeof AbortController !== 'undefined' ? new AbortController() : null;
      const timer = setTimeout(() => ctl?.abort(), timeout);
      try {
        const r = await fetch(url, { mode: 'cors', signal: ctl?.signal });
        if (!r.ok) return null;
        return await shrink(await readAsDataUrl(await r.blob()), max);
      } catch { return null; } finally { clearTimeout(timer); }
    })());
  }
  return images.get(key);
}

/** QR code drawn locally (no network). */
export function pdfQr(text, { dark = '#000000', light = '#FFFFFF', size = 300 } = {}) {
  if (!text) return Promise.resolve(null);
  const key = `${text}|${dark}|${light}|${size}`;
  if (!qrs.has(key)) qrs.set(key, import('qrcode').then(({ default: QR }) => QR.toDataURL(String(text), { width: size, margin: 1, errorCorrectionLevel: 'M', color: { dark, light } })).catch(() => null));
  return qrs.get(key);
}

/** Stable jsPDF alias so a repeated image is embedded once, not once per page. */
export function imageAlias(dataUrl) {
  let h = 0; const s = String(dataUrl || ''); const step = Math.max(1, Math.floor(s.length / 2000));
  for (let i = 0; i < s.length; i += step) h = (h * 31 + s.charCodeAt(i)) | 0;
  return `img${s.length}_${h >>> 0}`;
}

// Names typed with "fancy" Unicode letters (𝐎𝐋𝐔𝐅𝐄𝐌𝐈) or emoji show on phones but print blank in PDFs, because the
// PDF fonts have no such characters. Every string a PDF prints goes through this: fancy letters become ordinary
// letters (NFKC) and emoji/invisible joiners are dropped.
const EMOJI = /[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE00}-\u{FE0F}\u{200B}-\u{200D}\u{2060}\u{E0000}-\u{E007F}]/gu;
export function pdfClean(value) {
  if (typeof value !== 'string') return value;
  let s = value;
  try { s = s.normalize('NFKC'); } catch { /* old browsers */ }
  return s.replace(EMOJI, '').replace(/[ \t]{2,}/g, ' ');
}
const cleanArg = (t) => (Array.isArray(t) ? t.map(cleanArg) : pdfClean(t));

let engine;
function patchDoc(doc) {
  for (const name of ['text', 'splitTextToSize', 'getTextWidth', 'getStringUnitWidth', 'textWithLink']) {
    const orig = doc[name]; if (typeof orig !== 'function' || orig.__skorClean) continue;
    const cleaned = function cleaned(t, ...rest) { return orig.call(this, cleanArg(t), ...rest); };
    cleaned.__skorClean = true; doc[name] = cleaned;
  }
  return doc;
}
/** jsPDF whose documents clean every string they print (see pdfClean). Use exactly like jsPDF: new jsPDF({...}). */
export function loadJsPDF() {
  if (!engine) engine = import('jspdf').then((mod) => {
    const Base = mod.jsPDF;
    function jsPDF(...args) { return patchDoc(new Base(...args)); }
    Object.assign(jsPDF, Base); jsPDF.API = Base.API; jsPDF.prototype = Base.prototype;
    return { ...mod, jsPDF, default: jsPDF };
  }).catch((e) => { engine = null; throw e; });
  return engine;
}
