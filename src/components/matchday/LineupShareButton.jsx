import React, { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/lib/supabase";
import { ShareImageButton } from "@/components/engagement/EngagementBits";
import { renderLineupCard } from "@/lib/shareCards";
import { trackCard } from "@/lib/cardUsage";

const DESIGNS = [["classic", "Classic"], ["pitch", "Pitch"], ["starting_xi", "Starting XI"], ["paper_sheet", "Paper Sheet"]];

/**
 * "Share lineup" card for one team in a match (team crest, kit colour, starting players and the bench).
 * Where the competition has the new card designs switched on, a design choice appears next to the button.
 */
export default function LineupShareButton({ match, teamId, players = [], status, label = "Share lineup card", className = "" }) {
  const { data: tpl } = useQuery({ queryKey: ["card-templates", match?.tournament_id], enabled: !!match?.tournament_id, staleTime: 300000, retry: false,
    queryFn: async () => { const { data, error } = await supabase.rpc("skor_card_templates", { p_tournament_id: match.tournament_id }); return error ? null : data; } });
  const [design, setDesign] = useState("");
  if (!match || !teamId || !players.length) return null;
  const isHome = String(teamId) === String(match.home_team_id);
  const team = isHome ? match.home_team_name : match.away_team_name;
  const opponent = isHome ? match.away_team_name : match.home_team_name;
  const designsOn = !!tpl?.enabled;
  const chosen = design || (designsOn ? tpl?.templates?.defaults?.lineup || "pitch" : "classic");
  const render = async () => {
    const oppId = isHome ? match.away_team_id : match.home_team_id;
    const [{ data: t }, { data: o }, { data: tour }] = await Promise.all([
      supabase.from("teams").select("logo_url,home_color").eq("id", teamId).maybeSingle(),
      oppId ? supabase.from("teams").select("logo_url").eq("id", oppId).maybeSingle() : Promise.resolve({ data: null }),
      match.tournament_id ? supabase.from("tournaments").select("name").eq("id", match.tournament_id).maybeSingle() : Promise.resolve({ data: null }),
    ]);
    const list = players.map((p) => ({ display_name: p.display_name || p.player_name, jersey_number: p.jersey_number ?? null, position: p.position,
      is_starting: !!p.is_starting, is_captain: !!p.is_captain, is_goalkeeper: !!p.is_goalkeeper }));
    if (designsOn && chosen !== "classic") {
      const { renderTemplateCard } = await import("@/lib/cardTemplates");
      return renderTemplateCard("lineup", chosen, { team, team_logo: t?.logo_url, opponent, opponent_logo: o?.logo_url, date: match.match_date, time: match.match_time, round: match.round_name || match.group_name,
        players: list.map((p) => ({ name: p.display_name, number: p.jersey_number, position: p.position, starting: p.is_starting, captain: p.is_captain, gk: p.is_goalkeeper })) },
      { competition: tour?.name, logo: tpl.logo, banner: tpl.banner, accent: tpl.accent, palette: tpl.templates?.palette || "skor", qr: url });
    }
    return renderLineupCard({
      competition: tour?.name, team, teamLogo: t?.logo_url, color: t?.home_color, opponent, isHome,
      date: match.match_date, time: match.match_time, venue: match.venue, status, players: list,
    });
  };
  const url = `${globalThis.location?.origin || "https://skor.africa"}/matches/${encodeURIComponent(match.id)}`;
  const file = `lineup-${String(team || "team").replace(/\W+/g, "-").toLowerCase()}${chosen !== "classic" ? `-${chosen}` : ""}.png`;
  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      {designsOn && <select value={chosen} onChange={(e) => setDesign(e.target.value)} aria-label="Lineup card design" className="min-h-10 rounded-xl border border-border bg-background px-2 text-xs font-bold">{DESIGNS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>}
      <ShareImageButton key={chosen} render={render} title={`${team} lineup vs ${opponent}`} url={url} filename={file} label={label} className={className}
        onDone={(how) => trackCard({ tournamentId: match.tournament_id, kind: "lineup", design: chosen, action: how === "shared" ? "share" : "download", source: "lineup_button", matchId: match.id })} />
    </span>
  );
}
