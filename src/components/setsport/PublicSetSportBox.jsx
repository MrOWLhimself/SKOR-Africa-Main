import React, { useMemo } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Printer } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { buildSetBox } from "@/lib/setSportBox";
import SetSportBoxScore from "@/components/setsport/SetSportBoxScore";
import { ShareImageButton } from "@/components/engagement/EngagementBits";

/** Live box score on the public match page once rallies are recorded in the stat console. */
export default function PublicSetSportBox({ matchId }) {
  const { data: feed } = useQuery({
    queryKey: ["sp-public", matchId], enabled: !!matchId, refetchInterval: 8000,
    queryFn: async () => { const { data, error } = await supabase.rpc("skor_point_feed", { p_match_id: matchId }); return error ? null : data; },
  });
  const box = useMemo(() => (feed?.session && (feed.points || []).length ? buildSetBox(feed) : null), [feed]);
  if (!box) return null;
  const card = shareCardFor(box, feed);
  return (
    <section className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="text-xl font-bold">Box score</h2><div className="flex flex-wrap gap-2">{card && <ShareImageButton render={card.render} title={card.title} url={typeof window !== "undefined" ? window.location.href : undefined} filename={card.filename} label={card.label} className="border-border text-foreground" />}<Link to={`/sport/report?id=${encodeURIComponent(matchId)}`} className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-border px-3 text-sm font-bold"><Printer className="h-4 w-4" />Match report / PDF</Link></div></div>
      <div className="rounded-2xl border border-border bg-card p-3"><SetSportBoxScore box={box} /></div>
    </section>
  );
}

/** Player-of-the-match card: volleyball top scorer, or the winner (or leader) of a racket match. */
function shareCardFor(box, feed) {
  const competition = feed.match?.tournament_name || feed.match?.competition_name || "SKOR Africa";
  const slug = (n) => String(n || "player").toLowerCase().replace(/\s+/g, "-");
  const draw = (args) => async () => { const { renderPlayerCard } = await import("@/lib/shareCards"); return renderPlayerCard({ competition, ...args }); };
  if (box.kind === "volleyball") {
    const top = ["home", "away"].flatMap((s) => box.teams[s].rows.map((r) => ({ ...r, team: box.teams[s].name }))).sort((a, b) => b.points - a.points)[0];
    if (!top || !top.points) return null;
    return { title: `${top.name}: ${top.points} points`, filename: `skor-${slug(top.name)}.png`, label: `Share ${String(top.name).split(" ")[0]}'s card`,
      render: draw({ name: top.name, number: top.shirt, team: top.team, position: "Volleyball", rating: top.points, ratingLabel: box.decided ? "POINTS" : "POINTS · LIVE", stats: [{ label: "KILLS", value: top.kills }, { label: "BLK", value: top.blocks }, { label: "ACES", value: top.aces }, { label: "ATT %", value: top.attPct }] }) };
  }
  const w = box.winner || (box.setsWon.home >= box.setsWon.away ? "home" : "away");
  const o = w === "home" ? "away" : "home";
  const t = box.teams[w]; const side = box.tennis?.[w] || t.side || {};
  const sport = feed.match?.sport ? String(feed.match.sport).replace(/\b\w/g, (c) => c.toUpperCase()) : "Match";
  return { title: `${t.name} ${box.setsWon[w]}-${box.setsWon[o]}`, filename: `skor-${slug(t.name)}.png`, label: box.decided ? "Share winner card" : "Share card",
    render: draw({ name: t.name, team: sport, position: box.decided ? "Winner" : "Leading", rating: `${box.setsWon[w]}-${box.setsWon[o]}`, ratingLabel: box.decided ? "MATCH WIN" : "LIVE",
      stats: box.tennis ? [{ label: "ACES", value: side.aces ?? 0 }, { label: "1ST WON", value: `${side.firstWon ?? 0}%` }, { label: "BP", value: side.bp ?? "0/0" }, { label: "WINNERS", value: side.winners ?? 0 }]
        : [{ label: "POINTS", value: side.won ?? 0 }, { label: "WINNERS", value: side.winners ?? 0 }, { label: "SRV WON", value: side.srvPlayed ? `${Math.round((side.srvWon / side.srvPlayed) * 100)}%` : "–" }, { label: "ERRORS", value: side.errors ?? 0 }] }) };
}
