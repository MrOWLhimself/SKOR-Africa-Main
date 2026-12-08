import { loadShareTable } from "@/lib/shareStandings";
import React from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { ArrowRight, Award, Play, Shirt, Star, Target } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { getCompetitionHighlights, youtubeEmbed } from "@/lib/engagement";
import { renderLeadersCard, renderTableCard } from "@/lib/shareCards";
import { ShareImageButton, SponsorStrip } from "@/components/engagement/EngagementBits";
import BanterThread from "@/components/banter/BanterThread";
import CompetitionPollsStrip from "@/components/competition/CompetitionPollsStrip";

/** Public Fan Zone for a competition: fantasy, predictions, polls and the fan wall. */
export default function CompetitionFanZone({ tournamentId, competitionName, football = true, brand = "#BFFE00" }) {
  const { data: reel = [] } = useQuery({ queryKey: ["competition-highlights", tournamentId], queryFn: () => getCompetitionHighlights(tournamentId, 6), enabled: !!tournamentId, retry: false });
  // Each team has an overall row and, once stages exist, a row for the current stage (with its group).
  // Share the stage rows when they exist so a team never appears twice, one image per group.
  const { data: tables = [] } = useQuery({ queryKey: ["fan-zone-tables", tournamentId], enabled: !!tournamentId && football, retry: false, queryFn: async () => {
    // Same rows as the public Standings tab, with groups resolved from the group draw when standings lack a group name.
    const rows = await loadShareTable(tournamentId);
    return groupTables(rows.map((r) => ({ team_name: r.team, played: r.played, goal_difference: r.gd, goals_for: r.gf, points: r.points, rank_position: r.rank, group_name: r.group, stage_id: "current" })));
  } });
  if (!tournamentId) return <p className="rounded-2xl border border-white/10 p-6 text-sm text-white/55">The fan zone opens when the current season is published.</p>;
  const tableImage = (t) => async () => {
    if (!t?.rows?.length) throw new Error("No table yet for this competition");
    return renderTableCard({ competition: competitionName, title: t.group ? `${t.group} table` : "League table", rows: t.rows.map((r) => ({ team: r.team_name, played: r.played, gd: r.goal_difference, points: r.points })) });
  };
  const scorersImage = async () => {
    const { data } = await supabase.from("tournament_players").select("display_name,goals,team_id").eq("tournament_id", tournamentId).gt("goals", 0).order("goals", { ascending: false }).limit(8);
    if (!data?.length) throw new Error("No goals recorded yet");
    const ids = [...new Set(data.map((r) => r.team_id).filter(Boolean))];
    const { data: teams = [] } = ids.length ? await supabase.from("teams").select("id,name").in("id", ids) : { data: [] };
    const name = new Map((teams || []).map((t) => [t.id, t.name]));
    return renderLeadersCard({ competition: competitionName, rows: data.map((r) => ({ name: r.display_name, team: name.get(r.team_id), value: r.goals })) });
  };
  return (
    <div className="space-y-5">
      <SponsorStrip tournamentId={tournamentId} feature="all" />
      <div className="grid gap-3 sm:grid-cols-[1fr_auto] sm:items-center">
        <Link to={`/awards/${encodeURIComponent(tournamentId)}`} className="group flex items-center gap-4 rounded-3xl border border-amber-300/25 bg-amber-300/[.06] p-5 text-white">
          <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-amber-300 text-black"><Award className="h-6 w-6" /></span>
          <span className="min-w-0 flex-1"><span className="block text-lg font-black">Awards & Player of the Month</span><span className="block text-sm text-white/60">Golden Boot, Golden Glove and the monthly fan vote.</span></span>
          <ArrowRight className="h-5 w-5 shrink-0 text-amber-300 transition group-hover:translate-x-1" />
        </Link>
        {football && <div className="flex flex-wrap gap-2 sm:flex-col">{tables.slice(0, 6).map((t) => <ShareImageButton key={t.group || "all"} label={t.group ? `Share ${t.group} table` : "Share table"} render={tableImage(t)} title={`${competitionName || "League"} ${t.group || ""} table`.replace(/\s+/g, " ")} filename="table.png" />)}<ShareImageButton label="Share top scorers" render={scorersImage} title={`${competitionName || ""} top scorers`} filename="top-scorers.png" /></div>}
      </div>
      {football && (
        <Link to={`/team-of-the-week/${encodeURIComponent(tournamentId)}`} className="group flex items-center gap-4 rounded-3xl border border-[#BFFE00]/25 bg-[linear-gradient(120deg,rgba(191,254,0,.12),rgba(255,255,255,.02))] p-5 text-white">
          <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl text-black" style={{ background: brand }}><Star className="h-6 w-6" /></span>
          <span className="min-w-0 flex-1"><span className="block text-lg font-black">Team of the Week</span><span className="block text-sm text-white/60">See this round's best XI and vote for yours.</span></span>
          <ArrowRight className="h-5 w-5 shrink-0 transition group-hover:translate-x-1" style={{ color: brand }} />
        </Link>
      )}
      {football && (
        <div className="grid gap-3 sm:grid-cols-2">
          <Link to={`/fantasy/${encodeURIComponent(tournamentId)}`} className="group relative overflow-hidden rounded-3xl border border-white/10 bg-[linear-gradient(135deg,#0B2C1D,#0D1310)] p-5 text-white">
            <Shirt className="h-6 w-6" style={{ color: brand }} />
            <p className="mt-3 text-xl font-black">SKOR Fantasy</p>
            <p className="mt-1 text-sm text-white/60">Pick 11 players from {competitionName || "this competition"}. Goals, assists and clean sheets score you points every matchday.</p>
            <span className="mt-4 inline-flex items-center gap-1.5 text-sm font-black" style={{ color: brand }}>Build your team <ArrowRight className="h-4 w-4 transition group-hover:translate-x-1" /></span>
          </Link>
          <Link to="/predict" className="group relative overflow-hidden rounded-3xl border border-white/10 bg-[linear-gradient(135deg,#132034,#0D1310)] p-5 text-white">
            <Target className="h-6 w-6 text-sky-300" />
            <p className="mt-3 text-xl font-black">SKOR Predict</p>
            <p className="mt-1 text-sm text-white/60">Call the score before kickoff, back yourself with a confidence stake and climb the leaderboard.</p>
            <span className="mt-4 inline-flex items-center gap-1.5 text-sm font-black text-sky-300">Make your picks <ArrowRight className="h-4 w-4 transition group-hover:translate-x-1" /></span>
          </Link>
        </div>
      )}
      <CompetitionPollsStrip tournamentId={tournamentId} brand={brand} />
      {reel.length > 0 && (
        <section className="rounded-3xl border border-white/10 bg-[#0D1310] p-4 text-white">
          <p className="mb-3 flex items-center gap-2 text-lg font-black"><Play className="h-5 w-5" style={{ color: brand }} />Latest highlights</p>
          <div className="grid gap-3 sm:grid-cols-2">{reel.map((h) => { const yt = youtubeEmbed(h.url); return (
            <Link key={h.id} to={`/matches/${encodeURIComponent(h.match_id)}?view=result`} className="block">
              {yt ? <img src={`https://i.ytimg.com/vi/${yt.split("/").pop()}/hqdefault.jpg`} alt="" className="aspect-video w-full rounded-2xl object-cover" loading="lazy" /> : <div className="grid aspect-video place-items-center rounded-2xl bg-white/[.05]"><Play className="h-8 w-8 text-white/50" /></div>}
              <p className="mt-1 truncate text-sm font-bold">{h.title}</p><p className="truncate text-[11px] text-white/45">{h.match}</p>
            </Link>); })}</div>
        </section>
      )}
      <BanterThread tournamentId={tournamentId} title={`${competitionName ? `${competitionName} ` : ""}fan wall`} />
    </div>
  );
}

/** Stage rows win over overall rows; split by group and order like the public table. */
export function groupTables(rows) {
  const staged = rows.filter((r) => r.stage_id);
  const use = staged.length ? staged : rows.filter((r) => !r.stage_id);
  const byGroup = new Map();
  for (const r of use) { const g = r.group_name || ""; if (!byGroup.has(g)) byGroup.set(g, []); byGroup.get(g).push(r); }
  const order = (a, b) => (b.points ?? 0) - (a.points ?? 0) || (b.goal_difference ?? 0) - (a.goal_difference ?? 0) || (b.goals_for ?? 0) - (a.goals_for ?? 0) || String(a.team_name).localeCompare(String(b.team_name));
  return [...byGroup.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([group, list]) => ({ group, rows: list.sort(order) }));
}
