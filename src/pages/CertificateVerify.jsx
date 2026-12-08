import React, { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { BadgeCheck, Download, FileDown, Frame, Loader2, Lock, Share2, ShieldAlert, X } from "lucide-react";
import { toast } from "sonner";
import { usePageMeta } from "@/hooks/usePageMeta";
import { KIND_LABEL, buyPdfPass, naira, pdfAccess, verifyCertificate, verifyPdfPass } from "@/lib/certificates";
import { saveCertificatePdf, saveCertificatePng, shareCertificate } from "@/lib/certificateExport";
import { savedMessage } from "@/lib/saveImage";
import { ScaledCertificate } from "@/components/certificates/CertificateArt";
import PrintOrderSheet from "@/components/certificates/PrintOrderSheet";

const fmt = (d) => (d ? new Date(d).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" }) : "");

/** Public page behind the QR code: proves a certificate is genuine, and lets anyone download, share or frame it. */
export default function CertificateVerify() {
  const { code } = useParams();
  const art = useRef(null);
  const [busy, setBusy] = useState("");
  const [ordering, setOrdering] = useState(false);
  const { data: c, isLoading } = useQuery({ queryKey: ["cert-verify", code], queryFn: () => verifyCertificate(code), retry: false });
  const label = c?.found ? String(c.honour || KIND_LABEL[c.kind] || "Certificate").split(" — ")[0] : "";
  usePageMeta(c?.found ? { title: `${c.player_name}: ${label} · ${c.competition} | SKOR Africa`, description: `Verified SKOR certificate ${c.code}: ${c.player_name}, ${label}, ${c.competition}${c.season ? ` ${c.season}` : ""}.`, url: `https://skor.africa/certificate/${c.code}`, robots: "noindex" }
    : { title: "Certificate check | SKOR Africa", robots: "noindex" });
  const run = async (what, fn) => { setBusy(what); try { const r = await fn(); if (typeof r === "string" && savedMessage(r)) toast.success(savedMessage(r)); } catch (e) { toast.error(e.message || "Could not save"); } finally { setBusy(""); } };

  if (isLoading) return <main className="grid min-h-[70vh] place-items-center"><Loader2 className="h-6 w-6 animate-spin text-primary" /></main>;
  if (!c?.found) return (
    <main className="mx-auto grid min-h-[70vh] max-w-md place-items-center px-4 text-center">
      <div><ShieldAlert className="mx-auto h-12 w-12 text-red-400" /><h1 className="mt-4 font-heading text-3xl">No certificate found</h1>
        <p className="mt-2 text-sm text-muted-foreground">There is no SKOR certificate with the code <b className="font-mono">{String(code).toUpperCase()}</b>. Check the code, or ask the organiser.</p></div>
    </main>
  );
  const revoked = c.status === "revoked";
  return (
    <main className="mx-auto max-w-5xl space-y-4 px-4 py-6 pb-28">
      <div className={`flex items-start gap-3 rounded-2xl border p-4 ${revoked ? "border-red-500/40 bg-red-500/10" : "border-emerald-500/40 bg-emerald-500/10"}`}>
        {revoked ? <ShieldAlert className="h-6 w-6 shrink-0 text-red-400" /> : <BadgeCheck className="h-6 w-6 shrink-0 text-emerald-400" />}
        <div className="min-w-0 text-sm">
          <p className="font-bold">{revoked ? "This certificate was cancelled" : "Genuine certificate, verified on SKOR"}</p>
          <p className="text-muted-foreground">{revoked ? (c.revoked_reason || "The organiser cancelled it.") : <>Issued to <b className="text-foreground">{c.player_name}</b>{c.team_name ? ` (${c.team_name})` : ""} by {c.organiser || "the organisers of the"} {c.competition}{c.issued_at ? ` on ${fmt(c.issued_at)}` : ""}. Code <span className="font-mono">{c.code}</span>.</>}</p>
        </div>
      </div>
      <div className="overflow-hidden rounded-2xl border border-border shadow-2xl"><ScaledCertificate cert={c} artRef={art} /></div>
      {!revoked && <div className="grid gap-2 sm:grid-cols-4">
        <button type="button" disabled={!!busy} onClick={() => run("png", () => saveCertificatePng(art.current, c))} className="flex min-h-12 items-center justify-center gap-2 rounded-xl border border-border text-sm font-bold disabled:opacity-60">{busy === "png" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}Save image</button>
        <PdfButton cert={c} busy={busy} onDownload={() => run("pdf", () => saveCertificatePdf(art.current, c))} />
        <button type="button" disabled={!!busy} onClick={() => run("share", () => shareCertificate(c, art.current))} className="flex min-h-12 items-center justify-center gap-2 rounded-xl border border-border text-sm font-bold disabled:opacity-60"><Share2 className="h-4 w-4" />Share</button>
        <button type="button" onClick={() => setOrdering(true)} className="flex min-h-12 items-center justify-center gap-2 rounded-xl bg-primary text-sm font-black text-primary-foreground"><Frame className="h-4 w-4" />Order a framed copy</button>
      </div>}
      {c.player?.url && <p className="text-center text-sm"><Link to={c.player.url} className="font-bold text-primary">See {c.player_name.split(" ")[0]}'s profile →</Link></p>}
      {ordering && <PrintOrderSheet cert={c} onClose={() => setOrdering(false)} />}
    </main>
  );
}

const until = (d) => new Date(d).toLocaleString("en-GB", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

/** The image is free; the print-ready PDF is a paid pass that lets this account download it for 7 days. */
function PdfButton({ cert, busy, onDownload }) {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [params, setParams] = useSearchParams();
  const [offer, setOffer] = useState(false);
  const [paying, setPaying] = useState(false);
  const [checking, setChecking] = useState("");
  const { data: access, isLoading } = useQuery({ queryKey: ["cert-pdf-access", cert.code], queryFn: () => pdfAccess(cert.code), retry: false });
  const reference = params.get("reference") || params.get("trxref") || "";

  const check = async (ref) => {
    setChecking(ref);
    try {
      const r = await verifyPdfPass(ref);
      await qc.invalidateQueries({ queryKey: ["cert-pdf-access", cert.code] });
      toast.success(r.expires_at ? `PDF unlocked until ${until(r.expires_at)}.` : "PDF unlocked.");
      setParams((p) => { const n = new URLSearchParams(p); n.delete("reference"); n.delete("trxref"); return n; }, { replace: true });
      setChecking("");
    } catch (e) { toast.error(`${e.message}. If you paid, refresh this page in a minute.`); setChecking(""); }
  };
  useEffect(() => { if (reference.startsWith("SKPDF-")) check(reference); }, [reference]); // eslint-disable-line react-hooks/exhaustive-deps

  const pay = async () => {
    if (!access?.signed_in) { navigate(`/login?next=${encodeURIComponent(`/certificate/${cert.code}`)}`); return; }
    setPaying(true);
    try { await buyPdfPass(cert.code); } catch (e) { toast.error(e.message); setPaying(false); }
  };

  const base = "flex min-h-12 items-center justify-center gap-2 rounded-xl border border-border text-sm font-bold disabled:opacity-60";
  if (checking) return <button type="button" disabled className={base}><Loader2 className="h-4 w-4 animate-spin" />Confirming payment…</button>;
  if (access?.active) return (
    <button type="button" disabled={!!busy} onClick={onDownload} className={`${base} flex-col gap-0`}>
      <span className="flex items-center gap-2">{busy === "pdf" ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileDown className="h-4 w-4" />}Download PDF</span>
      {!access.free && access.expires_at && <span className="text-[10px] font-semibold text-muted-foreground">Unlocked until {until(access.expires_at)}</span>}
    </button>
  );
  return (
    <>
      <button type="button" disabled={isLoading} onClick={() => setOffer(true)} className={`${base} flex-col gap-0`}>
        <span className="flex items-center gap-2"><Lock className="h-4 w-4" />PDF to print</span>
        {access && <span className="text-[10px] font-semibold text-muted-foreground">{naira(access.price_minor)} · {access.days} days</span>}
      </button>
      {offer && access && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 sm:items-center" onClick={() => !paying && setOffer(false)}>
          <div role="dialog" aria-modal="true" aria-label="Print-ready PDF" onClick={(e) => e.stopPropagation()} className="w-full max-w-sm rounded-t-3xl border border-border bg-background p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] sm:rounded-3xl">
            <div className="flex items-start justify-between gap-3"><h2 className="font-heading text-2xl">Print-ready PDF</h2><button type="button" aria-label="Close" onClick={() => setOffer(false)} className="grid h-10 w-10 place-items-center rounded-full hover:bg-secondary"><X className="h-4 w-4" /></button></div>
            <p className="mt-1 text-sm text-muted-foreground">{cert.player_name} · {cert.competition}</p>
            <ul className="mt-4 space-y-2 text-sm">
              <li>• A4, full quality, ready for any print shop</li>
              <li>• Download it as many times as you like for <b>{access.days} days</b></li>
              <li>• After {access.days} days, a new pass is {naira(access.price_minor)}</li>
              <li className="text-muted-foreground">• The image download stays free</li>
            </ul>
            <button type="button" disabled={paying} onClick={pay} className="mt-5 min-h-12 w-full rounded-xl bg-primary text-sm font-black text-primary-foreground disabled:opacity-60">{paying ? "Opening payment…" : access.signed_in ? `Pay ${naira(access.price_minor)}` : "Sign in to buy"}</button>
            <p className="mt-2 text-center text-[11px] text-muted-foreground">Secure payment by Paystack: card, bank transfer or USSD.</p>
          </div>
        </div>
      )}
    </>
  );
}
