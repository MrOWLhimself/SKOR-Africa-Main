import React from "react";
import { X } from "lucide-react";

export function Chip({ active, onClick, children, tone = "", className = "", disabled = false }) {
  return <button type="button" disabled={disabled} onClick={onClick} className={`min-h-11 rounded-xl border px-3 text-sm font-bold transition disabled:opacity-40 ${active ? "border-[#BFFE00] bg-[#BFFE00] text-black" : `border-white/15 bg-white/[.04] text-white hover:bg-white/10 ${tone}`} ${className}`}>{children}</button>;
}

export function Sheet({ title, onClose, children }) {
  return (
    <div className="fixed inset-0 z-[70] flex items-end justify-center bg-black/70 sm:items-center sm:p-4" onClick={onClose}>
      <div className="max-h-[92dvh] w-full max-w-2xl overflow-y-auto rounded-t-3xl border border-white/10 bg-[#0d1410] p-4 text-white sm:rounded-3xl" onClick={(e) => e.stopPropagation()}>
        <div className="mb-3 flex items-center justify-between gap-3"><h3 className="text-lg font-black">{title}</h3><button type="button" onClick={onClose} aria-label="Close" className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-white/10"><X className="h-5 w-5" /></button></div>
        {children}
      </div>
    </div>
  );
}

export const TONE = {
  good: "border-emerald-400/40 bg-emerald-400/10 text-emerald-100 hover:bg-emerald-400/20",
  bad: "border-rose-400/40 bg-rose-400/10 text-rose-100 hover:bg-rose-400/20",
  warn: "border-amber-300/40 bg-amber-300/10 text-amber-100 hover:bg-amber-300/20",
  info: "border-sky-400/40 bg-sky-400/10 text-sky-100 hover:bg-sky-400/20",
};
