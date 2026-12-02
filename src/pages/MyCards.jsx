import React, { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Eye, Loader2, Share2, Sparkles, Trophy } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/lib/supabase";
import { usePageMeta } from "@/hooks/usePageMeta";
import { cardEvent, saveCard, shareLinks } from "@/lib/shareCardDelivery";
import { slotClubRecap, slotPlayerRecap } from "@/lib/cardBuilders";

/** /my-cards: cards featuring me (as a player) or my teams (as a club manager), ready to post. */
export default function MyCards() {
  usePageMeta({ title: "My cards | SKOR Africa", description: "Your player and club graphics, ready to post.", robots: "noindex, nofollow" });
  const { data: cards = [], isLoading } = useQuery({ queryKey: ["my-share-cards"], queryFn: async () => { const { data, error } = await supabase.rpc("skor_my_share_cards", { p_limit: 100 }); if (error) throw error; return data || []; } });
  const navigate = useNavigate();
  const [making, setMaking] = useState("");
  const { data: opts } = useQuery({ queryKey: ["my-recap-options"], queryFn: async () => { const { data } = await supabase.rpc("skor_my_recap_options"); return data || { players: [], teams: [] }; } });
  const makeRecap = async (o, kind) => {
    const key = `${kind}-${o.player_id || o.team_id}`; setMaking(key);
    try {
      const [{ data: r, error }, { data: st }] = await Promise.all([
        supabase.rpc("skor_season_recap", { p_tournament_id: o.tournament_id, p_player_id: kind === "p" ? o.player_id : null, p_team_id: kind === "c" ? o.team_id : null }),
        supabase.from("share_card_settings").select("sponsor_name,sponsor_logo_url").eq("tournament_id", o.tournament_id).maybeSingle(),
      ]);
      if (error) throw error;
      const sponsor = st?.sponsor_name ? { name: st.sponsor_name, logo: st.sponsor_logo_url } : null;
      const slot = kind === "p" ? slotPlayerRecap(r, sponsor) : slotClubRecap(r, sponsor);
      if (!slot) throw new Error("No season data yet.");
      const blob = await slot.render("post");
      const saved = await saveCard({ blob, kind: slot.kind, tournamentId: o.tournament_id, title: slot.title, caption: slot.caption, teamIds: slot.teamIds, playerIds: slot.playerIds });
      toast.success("Your recap is ready to share"); navigate(`/card/${saved.id}`);
    } catch (e) { toast.error(e.message || "Could not make the recap"); } finally { setMaking(""); }
  };
  const post = (c, where) => {
    const url = `https://skor.africa/card/${c.id}`; const text = c.caption || c.title;
    cardEvent(c.id, "share");
    if (where === "copy") { navigator.clipboard.writeText(`${text}\n${url}`).then(() => toast.success("Caption and link copied")); return; }
    window.open(shareLinks(url, text)[where], "_blank", "noopener");
  };
  return (
    <div className="mx-auto max-w-6xl space-y-5 px-4 py-6">
      <div><p className="text-xs font-black uppercase tracking-[.25em] text-primary">My cards</p><h1 className="font-heading text-4xl">Your graphics, ready to post</h1>
        <p className="mt-1 max-w-2xl text-sm text-muted-foreground">Every card your competition makes with you or your team on it lands here: player of the match, top scorers, results, tables and awards. Post them on your Status, Instagram or X; each one links back to your SKOR profile.</p></div>
      {((opts?.players || []).length > 0 || (opts?.teams || []).length > 0) && (
        <section className="rounded-2xl border border-primary/30 bg-primary/[.05] p-4">
          <p className="flex items-center gap-2 font-heading text-2xl"><Sparkles className="h-5 w-5 text-primary" />Make your season recap</p>
          <p className="mt-1 text-sm text-muted-foreground">Your games, goals, assists and awards on one card, ready for your Status.</p>
          <div className="mt-3 flex flex-wrap gap-2">
            {(opts.players || []).map((o) => <button key={`p-${o.player_id}`} type="button" disabled={!!making} onClick={() => makeRecap(o, "p")} className="inline-flex min-h-10 items-center gap-2 rounded-xl bg-primary px-3 text-sm font-black text-black disabled:opacity-60">{making === `p-${o.player_id}` ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trophy className="h-4 w-4" />}My season · {o.tournament}</button>)}
            {(opts.teams || []).map((o) => <button key={`c-${o.team_id}`} type="button" disabled={!!making} onClick={() => makeRecap(o, "c")} className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-primary/50 px-3 text-sm font-bold disabled:opacity-60">{making === `c-${o.team_id}` ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trophy className="h-4 w-4" />}{o.name} season · {o.tournament}</button>)}
          </div>
        </section>
      )}
      <p className="text-sm text-muted-foreground">The most shared players and clubs each month make the <Link to="/ambassadors" className="font-bold text-primary">SKOR Ambassadors board</Link>.</p>
      {isLoading ? <div className="grid place-items-center py-20"><Loader2 className="h-8 w-8 animate-spin text-primary" /></div>
        : !cards.length ? <div className="rounded-2xl border border-border bg-card p-10 text-center text-muted-foreground">No cards yet. They appear when your organiser makes cards in Card Studio. Make sure your player profile is claimed and your email is on your registration.</div>
        : <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{cards.map((c) => (
          <article key={c.id} className="overflow-hidden rounded-2xl border border-border bg-card">
            <Link to={`/card/${c.id}`}><img src={c.image_url} alt={c.title} className="aspect-[4/5] w-full object-cover" loading="lazy" /></Link>
            <div className="space-y-2 p-3">
              <p className="line-clamp-1 text-sm font-bold">{c.title}</p>
              <p className="flex items-center gap-3 text-xs text-muted-foreground">{c.tournament}<span className="inline-flex items-center gap-1"><Eye className="h-3 w-3" />{c.views}</span><span className="inline-flex items-center gap-1"><Share2 className="h-3 w-3" />{c.shares}</span></p>
              <div className="flex flex-wrap gap-1.5 text-xs">{[["whatsapp", "WhatsApp"], ["telegram", "Telegram"], ["x", "X"], ["facebook", "Facebook"], ["copy", "Copy"]].map(([k, l]) => <button key={k} type="button" onClick={() => post(c, k)} className="rounded-full border border-border px-3 py-1.5 font-bold">{l}</button>)}</div>
            </div>
          </article>
        ))}</div>}
    </div>
  );
}
