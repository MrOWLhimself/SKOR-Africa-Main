import React, { useEffect, useRef, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { openCertificate } from "@/lib/certificates";
import { saveCertificatePng, shareCertificate } from "@/lib/certificateExport";
import { savedMessage } from "@/lib/saveImage";
import { CertificateArt } from "@/components/certificates/CertificateArt";
import PrintOrderSheet from "@/components/certificates/PrintOrderSheet";

const GOLD = "#d6ba78";
const serif = { fontFamily: "'Playfair Display', Georgia, serif" };

/** The gift box: a quiet, premium moment when a player (or coach, or referee) receives their certificate. */
export default function CertificateGift() {
  const { id } = useParams();
  const art = useRef(null);
  const [stage, setStage] = useState("closed"); // closed -> opening -> letter
  const [ordering, setOrdering] = useState(false);
  const [busy, setBusy] = useState(false);
  const { data: c, isLoading, error } = useQuery({ queryKey: ["cert-open", id], queryFn: () => openCertificate(id), retry: false, staleTime: Infinity });
  useEffect(() => { if (c?.first_open === false) setStage("letter"); }, [c?.first_open]);
  useEffect(() => { if (stage === "opening") { const t = setTimeout(() => setStage("letter"), 2600); return () => clearTimeout(t); } return undefined; }, [stage]);

  if (isLoading) return <Dark><Loader2 className="h-6 w-6 animate-spin" style={{ color: GOLD }} /></Dark>;
  if (error) return <Dark><p className="max-w-xs text-center text-sm text-white/60">{error.message === "Certificate not found" ? "This certificate isn't yours, or it no longer exists." : error.message}</p><Link to="/certificates" className="mt-4 text-sm font-bold" style={{ color: GOLD }}>My certificates</Link></Dark>;
  if (c?.status === "awaiting_profile") return (
    <Dark>
      <div className="w-full max-w-sm rounded-3xl border border-white/10 bg-white/[.03] p-6 text-center">
        <Box small />
        <h1 className="mt-6 text-2xl text-white" style={serif}>Your certificate is waiting</h1>
        <p className="mt-2 text-sm text-white/60">It's boxed and ready. Finish your profile and it's yours:</p>
        <ul className="mt-4 space-y-2 text-left text-sm">{(c.readiness?.missing || []).map((m) => <li key={m.key} className="flex gap-2 text-white/80"><span style={{ color: GOLD }}>○</span>{m.label}</li>)}</ul>
        <Link to="/profile/complete" className="mt-6 block min-h-12 rounded-full py-3 text-sm font-semibold text-black" style={{ background: GOLD }}>Complete my profile</Link>
      </div>
    </Dark>
  );
  const first = String(c.player_name || "").split(" ")[0];
  const firstName = first.charAt(0).toUpperCase() + first.slice(1).toLowerCase();
  const paragraphs = String(c.note || "").split(/\n\n+/);
  const save = async () => { setBusy(true); try { const how = await saveCertificatePng(art.current, c); if (savedMessage(how)) toast.success(savedMessage(how)); } catch (e) { toast.error(e.message); } finally { setBusy(false); } };

  return (
    <Dark>
      {/* Off-screen full-size certificate, used for saving and sharing the image. */}
      <div aria-hidden style={{ position: "fixed", left: -20000, top: 0 }}><CertificateArt cert={c} ref={art} /></div>
      {stage !== "letter" ? (
        <div className="flex w-full max-w-sm flex-col items-center text-center">
          <p className="text-[10px] font-medium uppercase tracking-[.4em] text-white/45">{c.competition}</p>
          <div className="relative mt-16 h-[300px] w-full">
            {stage === "opening" && <>
              <div className="pointer-events-none absolute left-1/2 top-0 h-[300px] w-[260px] -translate-x-1/2 blur-xl" style={{ background: "linear-gradient(0deg,rgba(214,186,120,.35),transparent)", animation: "skorFade 1.2s ease-out both" }} />
              <div className="absolute left-1/2 top-6 w-[230px] -translate-x-1/2 rounded-sm bg-[#faf6ea] p-2 shadow-2xl" style={{ animation: "skorRise 1.6s cubic-bezier(.2,.8,.2,1) .5s both" }}>
                <div className="border border-[#c2a24f] px-3 py-5 text-center text-[#0f3d2a]"><div className="text-lg font-bold tracking-[.2em]" style={serif}>CERTIFICATE</div><div className="mt-3 text-sm font-bold text-black" style={serif}>{c.player_name}</div></div>
              </div>
            </>}
            <div className="absolute bottom-0 left-1/2 -translate-x-1/2"><Box opening={stage === "opening"} branded={c.skor_branding !== false} label={c.competition} /></div>
          </div>
          <h1 className="mt-10 text-[28px] leading-tight text-white" style={serif}>{stage === "opening" ? "For every moment you gave." : <>{firstName}, this one<br />is yours.</>}</h1>
          {stage === "closed" && <><p className="mt-2 text-sm text-white/50">Earned on the pitch.</p>
            <button type="button" onClick={() => setStage("opening")} className="mt-10 h-12 w-40 rounded-full border text-sm tracking-[.2em]" style={{ borderColor: GOLD, color: GOLD }}>OPEN</button></>}
        </div>
      ) : (
        <div className="w-full max-w-md" style={{ animation: "skorFade .8s ease-out both" }}>
          <article className="rounded-[20px] bg-[#fbf8f0] px-6 py-8 text-[15.5px] leading-[1.7] text-[#2a2722]" style={serif}>
            {c.skor_branding !== false ? <img src="/icon-192.png" alt="" className="mx-auto mb-5 h-10 w-10 rounded-[10px]" /> : c.template?.logo_url ? <img src={c.template.logo_url} alt="" className="mx-auto mb-5 h-12 w-12 object-contain" /> : null}
            {paragraphs.map((p, i) => {
              if (p.startsWith("P.S.")) return <p key={i} className="mt-3 text-[13px] italic text-[#8a7a55]">{p}</p>;
              if (/^With (pride|gratitude|love)/.test(p) || i === paragraphs.length - 1 && !p.startsWith("Dear")) return <p key={i} className="mt-4 whitespace-pre-line italic text-[#0f3d2a]">{p}</p>;
              return <p key={i} className="mt-3 first:mt-0">{p}</p>;
            })}
          </article>
          <button type="button" onClick={() => shareCertificate(c, art.current)} className="mt-5 min-h-[52px] w-full rounded-full text-[15px] font-semibold text-black" style={{ background: GOLD }}>Share your certificate</button>
          <div className="mt-4 flex items-center justify-center gap-3 text-[13px] text-white/60">
            <button type="button" disabled={busy} onClick={save}>{busy ? "Saving…" : "Download"}</button><span>·</span>
            <Link to={`/certificate/${c.code}`}>View certificate</Link><span>·</span>
            <button type="button" onClick={() => setOrdering(true)}>Order a framed copy</button>
          </div>
        </div>
      )}
      {ordering && <PrintOrderSheet cert={c} onClose={() => setOrdering(false)} />}
      <style>{`@keyframes skorRise{from{transform:translate(-50%,160px);opacity:0}to{transform:translate(-50%,0);opacity:1}}@keyframes skorFade{from{opacity:0}to{opacity:1}}@keyframes skorLid{to{transform:translateY(-220px) rotate(-8deg);opacity:0}}`}</style>
    </Dark>
  );
}

function Dark({ children }) {
  return <main className="flex min-h-screen flex-col items-center justify-center px-5 py-10" style={{ background: "radial-gradient(ellipse 60% 40% at 50% 46%,rgba(214,186,120,.14),transparent 70%),#0a0a0a" }}>{children}</main>;
}

function Box({ opening, small, branded = true, label = "" }) {
  const w = small ? 150 : 220;
  return (
    <div style={{ width: w }}>
      <div style={{ height: small ? 30 : 44, borderRadius: "6px 6px 3px 3px", background: "linear-gradient(180deg,#2a2a2a,#151515)", border: "1px solid rgba(214,186,120,.55)", animation: opening ? "skorLid .9s ease-in .1s forwards" : undefined, margin: "0 auto" }} />
      <div className="relative" style={{ height: small ? 100 : 150, borderRadius: "3px 3px 8px 8px", background: "linear-gradient(180deg,#141414,#0d0d0d)", border: "1px solid rgba(214,186,120,.25)", borderTop: "none", boxShadow: "0 40px 60px rgba(0,0,0,.7)" }}>
        {branded && <img src="/icon-512.png" alt="" className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-xl" style={{ width: small ? 44 : 62, mixBlendMode: "screen" }} />}
        <div className="absolute inset-x-3 bottom-4 truncate text-center tracking-[.4em]" style={{ fontFamily: "'Bebas Neue',sans-serif", fontSize: small ? 10 : 14, color: "rgba(214,186,120,.85)" }}>{branded ? "SKÔR AFRICA" : label}</div>
      </div>
    </div>
  );
}
