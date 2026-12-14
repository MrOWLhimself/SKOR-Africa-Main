// PDF.js, loaded only on report pages. The worker is bundled from the same origin (CSP: worker-src 'self').
let ready = null;
export function loadPdfJs() {
  if (!ready) {
    ready = Promise.all([
      import('pdfjs-dist/build/pdf.min.mjs'),
      import('pdfjs-dist/build/pdf.worker.min.mjs?url'),
    ]).then(([lib, worker]) => {
      lib.GlobalWorkerOptions.workerSrc = worker.default;
      return lib;
    }).catch((e) => { ready = null; throw e; });
  }
  return ready;
}
