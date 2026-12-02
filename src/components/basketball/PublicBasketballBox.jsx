import React, { useMemo } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Printer } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { buildBox, fmtClock, periodLabel } from "@/lib/basketballBox";
import FibaBoxScore from "@/components/basketball/FibaBoxScore";
import { ShareImageButton } from "@/components/engagement/EngagementBits";

const CONSOLE_TYPES = new Set(["lineup", "shot_2", "shot_3", "ft", "reb_off", "reb_def", "steal", "block", "turnover", "foul", "sub"]);

/** Live FIBA box score on the public game page, when the game is scored in the stat console. Renders nothing otherwise. */
export default function PublicBasketballBox({ matchId, onAvailable }) {
  const { data: feed } = useQuery({
    queryKey: ["bbx-public", matchId], enabled: !!matchId, refetchInterval: 8000,
    queryFn: async () => { const { data, error } = await supabase.rpc("skor_bbx_feed", { p_match_id: matchId }); return error ? null : data; },
  });
  const usesConsole = (feed?.events || []).some((e) => CONSOLE_TYPES.has(e.type));
  const box = useMemo(() => (usesConsole ? buildBox(feed, { nowPeriod: feed.clock?.period, nowClock: feed.clock?.seconds }) : null), [feed, usesConsole]);
  React.useEffect(() => { onAvailable?.(!!box); }, [box, onAvailable]);
  if (!box) return null;
  const live = !/completed/i.test(feed.match.status || "");
  const top = ["home", "away"].flatMap((s) => box.teams[s].rows.map((r) => ({ ...r, team: box.teams[s].name }))).sort((a, b) => b.eff - a.eff || b.pts - a.pts)[0];
  const renderTop = async () => { const { renderPlayerCard } = await import("@/lib/shareCards"); return renderPlayerCard({ name: top.name, number: top.shirt, team: top.team, position: "Basketball", competition: feed.match.tournament_name || feed.match.competition_name || "SKOR Africa", rating: top.eff, ratingLabel: live ? "EFFICIENCY · LIVE" : "EFFICIENCY", stats: [{ label: "PTS", value: top.pts }, { label: "REB", value: top.reb }, { label: "AST", value: top.ast }, { label: "FG", value: `${top.fgm}/${top.fga}` }] }); };
  return (
    <section className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="font-heading text-2xl">Box score</h2>
          {live && <p className="text-xs text-muted-foreground">{periodLabel(feed.clock.period, feed.config.quarters)} · {fmtClock(feed.clock.seconds)}{feed.clock.running ? " · clock running" : ""}</p>}
        </div>
        <div className="flex flex-wrap gap-2">
          {top && top.pts > 0 && <ShareImageButton render={renderTop} title={`${top.name}: ${top.pts} PTS, ${top.reb} REB, ${top.ast} AST`} url={typeof window !== "undefined" ? window.location.href : undefined} filename={`skor-${String(top.name).toLowerCase().replace(/\s+/g, "-")}.png`} label={`Share ${String(top.name).split(" ")[0]}'s card`} className="border-border text-foreground" />}
          <Link to={`/basketball/box-score?id=${encodeURIComponent(matchId)}`} className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-border px-3 text-sm font-bold"><Printer className="h-4 w-4" />Print / PDF</Link>
        </div>
      </div>
      <div className="rounded-2xl border border-border bg-card p-3"><FibaBoxScore box={box} /></div>
    </section>
  );
}
