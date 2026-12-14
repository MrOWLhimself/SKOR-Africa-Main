import React, { useCallback, useEffect, useRef, useState } from "react";
import { Download, Expand, Loader2, Minimize, Minus, Plus } from "lucide-react";
import { loadPdfJs } from "@/lib/pdfjs";

// In-page PDF reader that works on phones (Android Chrome cannot show PDFs in an iframe).
// Pages render when they scroll near the screen; each page keeps its space so the page never jumps.
function PdfPage({ doc, number, width, zoom, ratio, onVisible }) {
  const holder = useRef(null);
  const canvas = useRef(null);
  const [near, setNear] = useState(number <= 2);
  const [done, setDone] = useState(false);
  const [r, setR] = useState(ratio);

  useEffect(() => {
    const el = holder.current;
    if (!el) return undefined;
    const io = new IntersectionObserver((entries) => {
      for (const e of entries) {
        if (e.isIntersecting) setNear(true);
        if (e.intersectionRatio > 0.5) onVisible(number);
      }
    }, { rootMargin: "800px 0px", threshold: [0, 0.5] });
    io.observe(el);
    return () => io.disconnect();
  }, [number, onVisible]);

  useEffect(() => {
    if (!near || !width) return undefined;
    let task = null; let cancelled = false;
    (async () => {
      const page = await doc.getPage(number);
      if (cancelled) return;
      const base = page.getViewport({ scale: 1 });
      setR(base.width / base.height);
      const cssWidth = width * zoom;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const viewport = page.getViewport({ scale: (cssWidth / base.width) * dpr });
      const c = canvas.current;
      if (!c) return;
      c.width = Math.floor(viewport.width); c.height = Math.floor(viewport.height);
      task = page.render({ canvasContext: c.getContext("2d", { alpha: false }), viewport });
      await task.promise.catch(() => {});
      if (!cancelled) setDone(true);
    })();
    return () => { cancelled = true; task?.cancel?.(); };
  }, [doc, number, near, width, zoom]);

  return (
    <div ref={holder} data-page={number} className="relative mx-auto overflow-hidden rounded-[10px] bg-white shadow-[0_18px_50px_-20px_rgba(0,0,0,.7)]"
      style={{ width: width * zoom, aspectRatio: String(r) }}>
      <canvas ref={canvas} aria-label={`Page ${number}`} className="block h-full w-full" />
      {!done && <div className="absolute inset-0 grid place-items-center bg-neutral-100 text-neutral-400"><Loader2 className="h-6 w-6 animate-spin" /></div>}
    </div>
  );
}

export default function PdfViewer({ url, downloadUrl, fileName = "report.pdf", onDownload, initialPages = null }) {
  const shell = useRef(null);
  const frame = useRef(null);
  const [doc, setDoc] = useState(null);
  const [error, setError] = useState("");
  const [ratio, setRatio] = useState(1 / 1.414);
  const [width, setWidth] = useState(0);
  const [zoom, setZoom] = useState(1);
  const [current, setCurrent] = useState(1);
  const [full, setFull] = useState(false);

  useEffect(() => {
    let cancelled = false; let loaded = null;
    setDoc(null); setError("");
    loadPdfJs().then((lib) => lib.getDocument({ url, isEvalSupported: false, disableAutoFetch: true }).promise)
      .then(async (d) => {
        loaded = d;
        const first = await d.getPage(1);
        const v = first.getViewport({ scale: 1 });
        if (!cancelled) { setRatio(v.width / v.height); setDoc(d); }
      })
      .catch(() => { if (!cancelled) setError("This report could not be displayed here."); });
    return () => { cancelled = true; loaded?.destroy?.(); };
  }, [url]);

  useEffect(() => {
    const el = frame.current;
    if (!el) return undefined;
    const ro = new ResizeObserver(([e]) => setWidth(Math.max(240, Math.min(e.contentRect.width - 24, 1000))));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    const on = () => setFull(document.fullscreenElement === shell.current);
    document.addEventListener("fullscreenchange", on);
    return () => document.removeEventListener("fullscreenchange", on);
  }, []);

  const onVisible = useCallback((n) => setCurrent(n), []);
  const pages = doc?.numPages || initialPages || 0;
  const toggleFull = () => {
    if (document.fullscreenElement) document.exitFullscreen?.();
    else shell.current?.requestFullscreen?.().catch(() => {});
  };
  const btn = "grid h-10 w-10 place-items-center rounded-full text-white/80 transition hover:bg-white/10 hover:text-white disabled:opacity-30";

  return (
    <section ref={shell} aria-label="Report reader" className={`relative overflow-hidden rounded-[22px] border border-white/10 bg-[#0c1210] ${full ? "flex h-screen flex-col rounded-none" : ""}`}>
      <div className="sticky top-0 z-10 flex items-center justify-between gap-2 border-b border-white/10 bg-[#0c1210]/90 px-3 py-2 backdrop-blur-xl">
        <p className="min-w-0 truncate pl-2 text-xs font-bold uppercase tracking-[.18em] text-white/50" aria-live="polite">
          {pages ? <>Page <span className="text-white">{current}</span> of {pages}</> : "Opening report"}
        </p>
        <div className="flex items-center gap-1">
          <button type="button" className={btn} onClick={() => setZoom((z) => Math.max(0.6, +(z - 0.2).toFixed(1)))} disabled={zoom <= 0.6} aria-label="Zoom out"><Minus size={16} /></button>
          <span className="hidden w-12 text-center text-xs font-bold tabular-nums text-white/60 sm:block">{Math.round(zoom * 100)}%</span>
          <button type="button" className={btn} onClick={() => setZoom((z) => Math.min(2.4, +(z + 0.2).toFixed(1)))} disabled={zoom >= 2.4} aria-label="Zoom in"><Plus size={16} /></button>
          <button type="button" className={btn} onClick={toggleFull} aria-label={full ? "Exit full screen" : "Full screen"}>{full ? <Minimize size={16} /> : <Expand size={16} />}</button>
          <a href={downloadUrl || url} download={fileName} onClick={onDownload} className="ml-1 inline-flex h-10 items-center gap-2 rounded-full bg-[#BFFE00] px-4 text-xs font-black uppercase tracking-wider text-[#07110D] hover:brightness-110">
            <Download size={15} /><span className="hidden sm:inline">Download</span>
          </a>
        </div>
      </div>
      <div ref={frame} className={`overflow-auto bg-[radial-gradient(ellipse_at_top,#18221d,#0a0f0d_70%)] px-3 py-6 ${full ? "flex-1" : "max-h-[82vh]"}`}>
        {error ? (
          <div className="mx-auto max-w-md py-16 text-center text-white/70">
            <p>{error}</p>
            <a href={url} target="_blank" rel="noopener" className="mt-4 inline-block font-bold text-[#BFFE00] underline">Open the PDF</a>
          </div>
        ) : !doc || !width ? (
          <div className="mx-auto rounded-[10px] bg-white/5" style={{ width: width || "100%", aspectRatio: String(ratio) }}>
            <div className="grid h-full place-items-center text-white/40"><Loader2 className="h-7 w-7 animate-spin" /></div>
          </div>
        ) : (
          <div className="space-y-5" style={{ minWidth: width * zoom }}>
            {Array.from({ length: doc.numPages }, (_, i) => (
              <PdfPage key={i + 1} doc={doc} number={i + 1} width={width} zoom={zoom} ratio={ratio} onVisible={onVisible} />
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
