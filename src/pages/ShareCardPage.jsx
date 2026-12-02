import React, { useEffect } from "react";
import { Link, useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { ArrowRight, Copy, Download, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/lib/supabase";
import { usePageMeta } from "@/hooks/usePageMeta";
import { cardEvent, shareLinks } from "@/lib/shareCardDelivery";

/** /card/:id: one shared card. The link preview (WhatsApp, Telegram, X, Facebook) is the card image. */
export default function ShareCardPage() {
  const { id } = useParams();
  const { data: card, isLoading } = useQuery({ queryKey: ["share-card", id], enabled: /^[0-9a-f-]{36}$/i.test(id || ""),
    queryFn: async () => { const { data } = await supabase.from("share_cards").select("id,kind,title,caption,image_url,match_id,tournament_id,created_at,views,shares").eq("id", id).maybeSingle(); return data; } });
  const { data: t } = useQuery({ queryKey: ["share-card-t", card?.tournament_id], enabled: !!card?.tournament_id,
    queryFn: async () => { const { data } = await supabase.from("tournaments").select("id,name,slug,competition_id").eq("id", card.tournament_id).maybeSingle(); return data; } });
  const { data: sponsor } = useQuery({ queryKey: ["share-card-sponsor", card?.tournament_id], enabled: !!card?.tournament_id,
    queryFn: async () => { const { data } = await supabase.from("share_card_settings").select("sponsor_name,sponsor_logo_url,sponsor_url").eq("tournament_id", card.tournament_id).maybeSingle(); return data?.sponsor_name ? data : null; } });
  useEffect(() => {
    if (!card?.id) return;
    cardEvent(card.id, "view");
    // Remember the card for 30 days so a new account created from here is credited to it.
    try { if (!globalThis.localStorage.getItem("skor_card_ref")) globalThis.localStorage.setItem("skor_card_ref", JSON.stringify({ id: card.id, at: Date.now() })); } catch { /* storage unavailable */ }
  }, [card?.id]);
  const url = `https://skor.africa/card/${id}`;
  usePageMeta({ title: card ? `${card.title} | SKOR Africa` : "SKOR Africa", description: (card?.caption || "Live scores, player stats and records on SKOR Africa.").slice(0, 200), image: card?.image_url, url, robots: "noindex, follow" });
  if (isLoading) return <div className="grid min-h-[60vh] place-items-center"><Loader2 className="h-8 w-8 animate-spin text-primary" /></div>;
  if (!card) return <div className="mx-auto max-w-xl p-10 text-center"><h1 className="font-heading text-3xl">Card not found</h1><Link to="/" className="mt-4 inline-block font-bold text-primary">Go to SKOR Africa</Link></div>;
  const text = card.caption || card.title;
  const links = shareLinks(url, text);
  const download = async () => {
    try { const b = await (await fetch(card.image_url)).blob(); const a = document.createElement("a"); a.href = URL.createObjectURL(b); a.download = `skor-${card.kind}.png`; a.click(); cardEvent(card.id, "download"); }
    catch { window.open(card.image_url, "_blank", "noopener"); }
  };
  const shareNative = async () => {
    try {
      const b = await (await fetch(card.image_url)).blob(); const file = new File([b], `skor-${card.kind}.png`, { type: "image/png" });
      if (navigator.canShare?.({ files: [file] })) { await navigator.share({ files: [file], text: `${text}\n${url}` }); cardEvent(card.id, "share"); return; }
    } catch (e) { if (e?.name === "AbortError") return; }
    await navigator.clipboard.writeText(`${text}\n${url}`).catch(() => {}); toast.success("Caption and link copied");
  };
  const out = (k) => { cardEvent(card.id, "share"); window.open(links[k], "_blank", "noopener"); };
  return (
    <main className="min-h-screen bg-[#080d0a] text-white">
      <div className="mx-auto grid max-w-5xl gap-8 px-4 py-8 md:grid-cols-[1fr_380px]">
        <img src={card.image_url} alt={card.title} className="w-full rounded-3xl border border-white/10 shadow-2xl" />
        <div className="space-y-5">
          <div>
            {t?.name && <p className="text-xs font-black uppercase tracking-[.2em] text-[#BFFE00]">{t.name}</p>}
            <h1 className="mt-1 font-heading text-3xl uppercase">{card.title}</h1>
            {card.caption && <p className="mt-3 whitespace-pre-line text-sm leading-6 text-white/70">{card.caption}</p>}
          </div>
          <div className="grid grid-cols-2 gap-2">
            <button type="button" onClick={() => out("whatsapp")} className="min-h-11 rounded-xl bg-[#25D366] font-black text-black">WhatsApp</button>
            <button type="button" onClick={() => out("telegram")} className="min-h-11 rounded-xl bg-[#2AABEE] font-black text-black">Telegram</button>
            <button type="button" onClick={() => out("x")} className="min-h-11 rounded-xl border border-white/20 font-bold">X</button>
            <button type="button" onClick={() => out("facebook")} className="min-h-11 rounded-xl border border-white/20 font-bold">Facebook</button>
            <button type="button" onClick={shareNative} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-white/20 font-bold"><Copy className="h-4 w-4" />Share / copy</button>
            <button type="button" onClick={download} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-white/20 font-bold"><Download className="h-4 w-4" />Download</button>
          </div>
          <div className="flex flex-wrap gap-3 text-sm">
            {card.match_id && <Link to={`/matches/${encodeURIComponent(card.match_id)}`} className="font-bold text-[#BFFE00]">Match centre →</Link>}
            {t?.slug && <Link to={`/competition/${t.slug}`} className="font-bold text-[#BFFE00]">Competition page →</Link>}
          </div>
          {sponsor && (
            <a href={sponsor.sponsor_url || undefined} target="_blank" rel="noopener noreferrer sponsored" className="flex items-center gap-3 rounded-2xl border border-white/10 bg-white/[.03] p-3">
              {sponsor.sponsor_logo_url && <img src={sponsor.sponsor_logo_url} alt={sponsor.sponsor_name} className="h-10 max-w-[120px] rounded bg-white object-contain p-1" />}
              <span><span className="block text-[10px] font-black uppercase tracking-widest text-white/45">Presented by</span><b>{sponsor.sponsor_name}</b></span>
            </a>
          )}
          <div className="rounded-2xl border border-[#BFFE00]/30 bg-[#BFFE00]/[.06] p-5">
            <p className="text-[11px] font-black uppercase tracking-widest text-[#BFFE00]">Made with SKOR</p>
            <p className="mt-2 font-heading text-2xl uppercase">Run your competition like this</p>
            <p className="mt-1 text-sm text-white/65">Registration, live scores, player profiles, tables and ready-to-post graphics, in every sport. Free to start.</p>
            <Link to={`/create/competition?ref=card&card=${card.id}`} className="mt-4 inline-flex min-h-11 items-center gap-2 rounded-xl bg-[#BFFE00] px-4 font-black text-black">Start a competition <ArrowRight className="h-4 w-4" /></Link>
          </div>
        </div>
      </div>
    </main>
  );
}
