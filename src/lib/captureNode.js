// Turns an on-screen graphic into a canvas for download or sharing.
// It uses the browser's own layout (html-to-image), so the saved image matches the preview: no overlapping
// names, scores or labels. If that fails (for example an image host without CORS), it falls back to html2canvas.
// Same call shape as html2canvas: capture(node, { scale, backgroundColor }).
let fontsReady;
function waitForFonts() {
  if (!fontsReady) fontsReady = (document.fonts?.ready || Promise.resolve()).catch(() => {});
  return Promise.race([fontsReady, new Promise((r) => setTimeout(r, 2500))]);
}
async function waitForImages(node) {
  const imgs = [...node.querySelectorAll('img')].filter((i) => !i.complete);
  await Promise.race([Promise.all(imgs.map((i) => new Promise((r) => { i.addEventListener('load', r, { once: true }); i.addEventListener('error', r, { once: true }); }))), new Promise((r) => setTimeout(r, 4000))]);
}
const BLANK = 'data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==';

export default async function capture(node, options = {}) {
  if (!node) throw new Error('Graphic is not ready');
  const { scale = 2, backgroundColor = null } = options;
  await waitForFonts();
  await waitForImages(node);
  try {
    const { toCanvas } = await import('html-to-image');
    const width = node.offsetWidth || node.scrollWidth, height = node.offsetHeight || node.scrollHeight;
    // Stop entrance animations so the export is not caught mid-motion.
    return await toCanvas(node, { pixelRatio: scale, width, height, backgroundColor: backgroundColor || undefined, cacheBust: false, imagePlaceholder: BLANK, style: { animation: 'none', transition: 'none', transform: 'none', margin: '0' } });
  } catch (error) {
    console.warn('[SKOR capture] falling back to html2canvas', error);
    const html2canvas = (await import('html2canvas')).default;
    return html2canvas(node, { useCORS: true, allowTaint: false, logging: false, ...options });
  }
}
