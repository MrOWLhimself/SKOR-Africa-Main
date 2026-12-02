import React, { useEffect, useRef, useState } from "react";
import { Camera, CameraOff, Loader2 } from "lucide-react";
import { qrDataUrl } from "@/lib/matchday";

/** A QR code drawn on the device. */
export function QrImage({ value, size = 220, className = "", alt = "QR code" }) {
  const [src, setSrc] = useState(null);
  useEffect(() => { let live = true; if (value) qrDataUrl(value, { size: size * 2 }).then((u) => live && setSrc(u), () => {}); return () => { live = false; }; }, [value, size]);
  return src ? <img src={src} alt={alt} width={size} height={size} className={`rounded-xl bg-white p-2 ${className}`} /> : <span style={{ width: size, height: size }} className={`grid place-items-center rounded-xl bg-white/10 ${className}`}><Loader2 className="h-5 w-5 animate-spin text-white/50" /></span>;
}

/** Back-camera QR scanner. Uses the browser's BarcodeDetector when present, jsQR otherwise. Same code within 3 s is ignored. */
export function QrScanner({ onScan, paused = false }) {
  const video = useRef(null);
  const canvas = useRef(null);
  const last = useRef({ v: null, t: 0 });
  const [state, setState] = useState("idle"); // idle | starting | on | denied | unsupported
  const stream = useRef(null);

  const stop = () => { stream.current?.getTracks().forEach((t) => t.stop()); stream.current = null; setState("idle"); };
  const start = async () => {
    if (!navigator.mediaDevices?.getUserMedia) { setState("unsupported"); return; }
    setState("starting");
    try {
      stream.current = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" } }, audio: false });
      video.current.srcObject = stream.current;
      await video.current.play();
      setState("on");
    } catch { setState("denied"); }
  };
  useEffect(() => () => stop(), []);

  useEffect(() => {
    if (state !== "on") return undefined;
    let raf, alive = true, detector = null, jsQR = null;
    (async () => {
      if ("BarcodeDetector" in window) { try { detector = new window.BarcodeDetector({ formats: ["qr_code"] }); } catch { detector = null; } }
      if (!detector) jsQR = (await import("jsqr")).default;
      const tick = async () => {
        if (!alive) return;
        const v = video.current;
        if (!paused && v && v.readyState >= 2) {
          let text = null;
          try {
            if (detector) { const codes = await detector.detect(v); text = codes[0]?.rawValue || null; }
            else {
              const c = canvas.current, w = 480, h = Math.round((v.videoHeight / v.videoWidth) * 480) || 360;
              c.width = w; c.height = h; const ctx = c.getContext("2d", { willReadFrequently: true });
              ctx.drawImage(v, 0, 0, w, h);
              const img = ctx.getImageData(0, 0, w, h);
              text = jsQR(img.data, w, h, { inversionAttempts: "dontInvert" })?.data || null;
            }
          } catch { text = null; }
          const now = Date.now();
          if (text && (text !== last.current.v || now - last.current.t > 3000)) { last.current = { v: text, t: now }; navigator.vibrate?.(60); onScan(text); }
        }
        raf = setTimeout(tick, 180);
      };
      tick();
    })();
    return () => { alive = false; clearTimeout(raf); };
  }, [state, paused, onScan]);

  return (
    <div className="relative overflow-hidden rounded-3xl border border-white/10 bg-black">
      <video ref={video} playsInline muted className={`aspect-[4/3] w-full object-cover ${state === "on" ? "" : "hidden"}`} />
      <canvas ref={canvas} className="hidden" />
      {state === "on" && <div aria-hidden="true" className="pointer-events-none absolute inset-0 grid place-items-center"><div className="h-2/3 w-2/3 max-w-[260px] rounded-3xl border-4 border-[#BFFE00]/80 shadow-[0_0_0_9999px_rgba(0,0,0,.35)]" /></div>}
      {state !== "on" && (
        <div className="grid aspect-[4/3] w-full place-items-center p-6 text-center text-white">
          {state === "starting" ? <Loader2 className="h-6 w-6 animate-spin text-[#BFFE00]" /> : (
            <div>
              {state === "denied" ? <CameraOff className="mx-auto h-8 w-8 text-amber-300" /> : <Camera className="mx-auto h-8 w-8 text-[#BFFE00]" />}
              <p className="mt-3 text-sm text-white/65">{state === "denied" ? "Camera blocked. Allow camera access in your browser settings, or type the pass code below." : state === "unsupported" ? "This browser cannot use the camera. Type the pass code below." : "Point the camera at a player pass or fan QR."}</p>
              {state !== "unsupported" && <button type="button" onClick={start} className="mt-4 min-h-11 rounded-xl bg-[#BFFE00] px-6 text-sm font-black text-black">{state === "denied" ? "Try again" : "Start camera"}</button>}
            </div>
          )}
        </div>
      )}
      {state === "on" && <button type="button" onClick={stop} className="absolute right-3 top-3 rounded-full bg-black/60 px-3 py-1.5 text-xs font-bold text-white">Stop</button>}
    </div>
  );
}
