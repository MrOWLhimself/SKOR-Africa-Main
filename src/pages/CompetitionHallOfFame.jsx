import React, { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link, useNavigate } from "react-router-dom";
import { skor } from "@/api/skorClient";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { AlertCircle, ChevronLeft, Crown, Star, Target, Trophy, Zap } from "lucide-react";
import { SPORT_ICONS } from "@/lib/constants";

const safe = (promise, fallback = []) => promise.catch(() => fallback);
const num = (value) => Number(value || 0);
const nameOf = (row) => row?.display_name || row?.full_name || row?.name || row?.player_name || "Unknown Player";

const HOF_PRIORITY = {
  season_champion: 100, champion: 100, cup_winner: 100,
  runner_up: 80, third_place: 70,
  top_scorer: 50, mvp: 45, best_goalkeeper: 45,
  fair_play: 30, record: 10,
};
const hofYear = (row = {}) => {
  const direct = Number(row.season_year);
  if (Number.isFinite(direct) && direct > 0) return direct;
  const match = `${row.season_name || ""} ${row.competition_name || ""}`.match(/(?:19|20)\d{2}/);
  return match ? Number(match[0]) : 0;
};
const sortHallOfFame = (rows = []) => [...rows].sort((a, b) => {
  const yearDiff = hofYear(b) - hofYear(a);
  if (yearDiff) return yearDiff;
  const rankDiff = (HOF_PRIORITY[b.record_type] || 0) - (HOF_PRIORITY[a.record_type] || 0);
  if (rankDiff) return rankDiff;
  return new Date(b.created_at || b.created_date || 0) - new Date(a.created_at || a.created_date || 0);
});

function getWinnerFromMatch(match) {
  if (!match) return null;
  const home = num(match.home_score);
  const away = num(match.away_score);
  if (home > away) return { id: match.home_team_id, name: match.home_team_name || "Home Team" };
  if (away > home) return { id: match.away_team_id, name: match.away_team_name || "Away Team" };
  const hp = num(match.home_penalty_score ?? match.home_penalties);
  const ap = num(match.away_penalty_score ?? match.away_penalties);
  if (hp > ap) return { id: match.home_team_id, name: match.home_team_name || "Home Team" };
  if (ap > hp) return { id: match.away_team_id, name: match.away_team_name || "Away Team" };
  return null;
}

function getLoserFromMatch(match) {
  const winner = getWinnerFromMatch(match);
  if (!match || !winner) return null;
  if (winner.id === match.home_team_id) return { id: match.away_team_id, name: match.away_team_name || "Away Team" };
  return { id: match.home_team_id, name: match.home_team_name || "Home Team" };
}

export default function CompetitionHallOfFame() {
  const navigate = useNavigate();
  const params = new URLSearchParams(window.location.search);
  const competitionId = params.get("competition") || params.get("id");
  const [selectedSeason, setSelectedSeason] = useState(null);

  const { data: competitions = [], isLoading: listLoading } = useQuery({
    queryKey: ["hof-competitions-list"],
    queryFn: () => safe(skor.entities.Competition.filter({}, "-created_date", 100), []),
    enabled: !competitionId,
  });

  const { data: competition, isLoading: competitionLoading } = useQuery({
    queryKey: ["hof-competition", competitionId],
    queryFn: async () => {
      if (!competitionId) return null;
      const rows = await safe(skor.entities.Competition.filter({ id: competitionId }, "", 1), []);
      return rows[0] || null;
    },
    enabled: !!competitionId,
  });

  const { data: seasons = [] } = useQuery({
    queryKey: ["hof-seasons", competitionId],
    queryFn: () => safe(skor.entities.Season.filter({ competition_id: competitionId }, "-start_date", 100), []),
    enabled: !!competitionId,
  });

  const tournamentIds = useMemo(
    () => seasons.map((s) => s.tournament_id || s.tournamentId).filter(Boolean),
    [seasons]
  );

  const { data: matches = [] } = useQuery({
    queryKey: ["hof-matches", tournamentIds.join(",")],
    queryFn: async () => {
      if (!tournamentIds.length) return [];
      const chunks = await Promise.all(
        tournamentIds.map((tournamentId) => safe(skor.entities.Match.filter({ tournament_id: tournamentId }, "", 500), []))
      );
      return chunks.flat();
    },
    enabled: tournamentIds.length > 0,
  });

  const { data: hofRows = [] } = useQuery({
    queryKey: ["hof-records", competitionId, selectedSeason],
    queryFn: async () => {
      const filters = { competition_id: competitionId, ...(selectedSeason ? { season_id: selectedSeason } : {}) };
      const fromHof = await safe(skor.entities.CompetitionHallOfFame.filter(filters, "-created_date", 1000), []);
      if (fromHof.length) return sortHallOfFame(fromHof);
      const fallback = await safe(skor.entities.ChampionshipPointsLog.filter(filters, "-created_date", 1000), []);
      return sortHallOfFame(fallback);
    },
    enabled: !!competitionId,
  });

  // CareerStats entity not available — we use SeasonPlayer records directly
  const careerStats = [];

  const { data: seasonPlayers = [] } = useQuery({
    queryKey: ["hof-season-players", seasons.map((s) => s.id).join(",")],
    queryFn: async () => {
      const ids = seasons.map((s) => s.id).filter(Boolean);
      const chunks = await Promise.all(ids.map((id) => safe(skor.entities.SeasonPlayer.filter({ season_id: id }, "", 1000), [])));
      return chunks.flat();
    },
    enabled: seasons.length > 0,
  });

  const playerMap = useMemo(() => {
    const map = new Map();
    seasonPlayers.forEach((p) => {
      [p.id, p.player_id, p.profile_id].filter(Boolean).forEach((id) => map.set(id, p));
    });
    return map;
  }, [seasonPlayers]);

  // Build player totals from SeasonPlayer records (works without CareerStats entity)
  const scopedPlayers = selectedSeason
    ? seasonPlayers.filter((p) => p.season_id === selectedSeason)
    : seasonPlayers;

  const playerTotals = useMemo(() => {
    const map = new Map();
    scopedPlayers.forEach((p) => {
      // SeasonPlayer uses player_profile_id as the link key
      const id = p.player_profile_id || p.profile_id || p.player_id || p.id;
      if (!id) return;
      const row = map.get(id) || {
        player_id: id,
        display_name: p.display_name,
        team_id: p.team_id,
        goals: 0, assists: 0, appearances: 0,
        yellow_cards: 0, red_cards: 0, motm: 0,
      };
      row.goals += num(p.goals);
      row.assists += num(p.assists);
      row.appearances += num(p.appearances);
      row.yellow_cards += num(p.yellow_cards);
      row.red_cards += num(p.red_cards);
      map.set(id, row);
    });
    return [...map.values()];
  }, [scopedPlayers]);

  const derivedSeasonWinners = useMemo(() => {
    return seasons.map((season) => {
      const seasonMatches = matches.filter(
        (m) => m.tournament_id === season.tournament_id || (m.season_id && m.season_id === season.id)
      );
      const completedKO = seasonMatches.filter(m => m.status === "Completed" && m.stage === "knockout");
      // Find the Final match: check round_name, round, or last completed knockout match
      const final =
        completedKO.find((m) => String(m.round_name || "").toLowerCase().includes("final")) ||
        completedKO.find((m) => String(m.round || "").toLowerCase().includes("final")) ||
        completedKO.sort((a, b) => new Date(b.match_date || 0) - new Date(a.match_date || 0))[0] ||
        null;
      // Also check Season entity for pre-recorded champion
      const seasonChampion = season.champion_team_name
        ? { id: null, name: season.champion_team_name }
        : getWinnerFromMatch(final);
      const runnerUp = season.champion_team_name ? getLoserFromMatch(final) : getLoserFromMatch(final);
      return { season, champion: seasonChampion, runnerUp, final };
    });
  }, [seasons, matches]);

  const topScorers = [...playerTotals].sort((a, b) => b.goals - a.goals).slice(0, 10);
  const topAssists = [...playerTotals].sort((a, b) => b.assists - a.assists).slice(0, 10);
  const topMotm = [...playerTotals].sort((a, b) => b.motm - a.motm).slice(0, 5);
  const playerName = (id) => {
    const fromMap = playerMap.get(id);
    if (fromMap) return nameOf(fromMap);
    // Also check playerTotals directly (SeasonPlayer has display_name)
    const fromTotals = playerTotals.find(p => p.player_id === id);
    return fromTotals?.display_name || nameOf(fromMap) || "Unknown Player";
  };
  const playerTeam = (id) => {
    const p = playerMap.get(id);
    return p?.team_name || p?.club_name || p?.current_team || "—";
  };

  if (!competitionId) {
    return (
      <div className="max-w-5xl mx-auto px-4 py-12">
        <div className="text-center mb-8">
          <Trophy className="w-12 h-12 mx-auto text-primary mb-4" />
          <h1 className="font-heading text-4xl">Competition Hall of Fame</h1>
          <p className="text-muted-foreground mt-2">Choose a competition to view champions, records, top scorers, and all-time leaders.</p>
        </div>
        {listLoading ? (
          <div className="h-32 flex items-center justify-center"><div className="w-8 h-8 border-4 border-border border-t-primary rounded-full animate-spin" /></div>
        ) : competitions.length ? (
          <div className="grid md:grid-cols-2 gap-4">
            {competitions.map((item) => (
              <Link key={item.id} to={`/hall-of-fame?competition=${item.id}`} className="block bg-card border border-border/60 rounded-2xl p-5 hover:border-primary/70 transition-colors">
                <p className="text-xs text-primary font-bold uppercase tracking-widest">{item.sport || "Competition"}</p>
                <h2 className="font-heading text-2xl mt-2">{item.name}</h2>
                <p className="text-sm text-muted-foreground mt-1">{item.total_seasons || 0} seasons • {item.location || item.city || "Skôr Africa"}</p>
              </Link>
            ))}
          </div>
        ) : (
          <Card><CardContent className="text-center py-12"><AlertCircle className="w-10 h-10 mx-auto text-muted-foreground mb-3" /><p>No competitions found yet.</p></CardContent></Card>
        )}
      </div>
    );
  }

  if (competitionLoading) return <div className="min-h-[60vh] flex items-center justify-center"><div className="w-8 h-8 border-4 border-border border-t-primary rounded-full animate-spin" /></div>;
  if (!competition) return <div className="max-w-3xl mx-auto px-4 py-16 text-center"><AlertCircle className="w-12 h-12 mx-auto mb-4 text-muted-foreground" /><h1 className="font-heading text-3xl mb-2">Competition not found</h1><Button onClick={() => navigate("/hall-of-fame")}>View Hall of Fame</Button></div>;

  return (
    <div className="max-w-6xl mx-auto px-4 pb-20 pt-6">
      <button onClick={() => navigate(-1)} className="mb-4 flex items-center gap-2 text-muted-foreground hover:text-foreground"><ChevronLeft className="w-5 h-5" /> Back</button>
      <div className="mb-8 rounded-3xl border border-primary/30 bg-gradient-to-br from-primary/15 to-card p-8">
        <div className="flex items-center gap-3 mb-3"><Trophy className="w-7 h-7 text-primary" /><p className="text-xs font-bold uppercase tracking-widest text-primary">Hall of Fame</p></div>
        <h1 className="font-heading text-5xl">{competition.name}</h1>
        <p className="text-muted-foreground mt-2">{SPORT_ICONS?.[competition.sport] || "🏆"} {competition.sport || "Sport"} • {seasons.length} seasons • Est. {competition.founded_year || "—"}</p>
      </div>

      <div className="flex gap-2 overflow-x-auto pb-3 mb-6">
        <Button size="sm" variant={!selectedSeason ? "default" : "outline"} onClick={() => setSelectedSeason(null)}>All-Time</Button>
        {seasons.map((season) => <Button key={season.id} size="sm" variant={selectedSeason === season.id ? "default" : "outline"} onClick={() => setSelectedSeason(season.id)}>{season.year || season.name || "Season"}</Button>)}
      </div>

      <div className="grid lg:grid-cols-3 gap-6 mb-8">
        <Card className="lg:col-span-3">
          <CardHeader><CardTitle className="font-heading flex items-center gap-2"><Crown className="w-5 h-5 text-yellow-500" /> Season Champions</CardTitle></CardHeader>
          <CardContent className="space-y-3">
            {derivedSeasonWinners.length ? derivedSeasonWinners.map(({ season, champion, runnerUp, final }) => (
              <div key={season.id} className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-secondary/70 rounded-xl p-4">
                <div><p className="text-xs text-primary font-bold uppercase tracking-widest">{season.year || season.name || "Season"}</p><p className="font-heading text-xl">{champion?.name || "Champion not recorded"}</p>{runnerUp && <p className="text-sm text-muted-foreground">Runner-up: {runnerUp.name}</p>}</div>
                <Badge variant="outline">{final ? `${num(final.home_score)} - ${num(final.away_score)}` : "No final"}</Badge>
              </div>
            )) : <p className="text-sm text-muted-foreground">No seasons available yet.</p>}
          </CardContent>
        </Card>
      </div>

      {hofRows.length > 0 && <Card className="mb-8"><CardHeader><CardTitle className="font-heading flex items-center gap-2"><Trophy className="w-5 h-5 text-primary" /> Official awards and records</CardTitle></CardHeader><CardContent className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">{hofRows.map(row=><div key={row.id} className="rounded-xl bg-secondary p-4"><p className="text-xs uppercase tracking-widest text-primary font-bold">{row.title || String(row.record_type || "Record").replaceAll("_"," ")}</p><p className="font-heading text-xl mt-2">{row.player_name || row.team_name || row.club_name || "Record holder"}</p>{row.notes&&<p className="text-sm text-muted-foreground mt-1">{row.notes}</p>}{row.value!==null&&row.value!==undefined&&<p className="text-sm font-semibold mt-2">Recorded value: {row.value}</p>}</div>)}</CardContent></Card>}

      {!['Basketball','Athletics'].includes(competition.sport) && <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mb-8">
        <Card><CardHeader><CardTitle className="font-heading flex items-center gap-2"><Zap className="w-5 h-5 text-primary" /> Top Scorers</CardTitle></CardHeader><CardContent className="space-y-2">{topScorers.filter((p) => p.goals > 0).length ? topScorers.filter((p) => p.goals > 0).map((p, i) => <div key={p.player_id} className="flex items-center justify-between rounded-lg p-2 hover:bg-secondary"><div><p className="font-semibold text-sm">#{i + 1} {playerName(p.player_id)}</p><p className="text-xs text-muted-foreground">{playerTeam(p.player_id)} • {p.appearances} apps</p></div><span className="text-xl font-bold text-primary">{p.goals}</span></div>) : <p className="text-sm text-muted-foreground text-center py-6">No goal records yet.</p>}</CardContent></Card>
        <Card><CardHeader><CardTitle className="font-heading flex items-center gap-2"><Target className="w-5 h-5 text-accent" /> Top Assists</CardTitle></CardHeader><CardContent className="space-y-2">{topAssists.filter((p) => p.assists > 0).length ? topAssists.filter((p) => p.assists > 0).map((p, i) => <div key={p.player_id} className="flex items-center justify-between rounded-lg p-2 hover:bg-secondary"><div><p className="font-semibold text-sm">#{i + 1} {playerName(p.player_id)}</p><p className="text-xs text-muted-foreground">{playerTeam(p.player_id)}</p></div><span className="text-xl font-bold text-accent">{p.assists}</span></div>) : <p className="text-sm text-muted-foreground text-center py-6">No assist records yet.</p>}</CardContent></Card>
      </div>}

      {!['Basketball','Athletics'].includes(competition.sport) && topMotm.filter((p) => p.motm > 0).length > 0 && <Card className="mb-8"><CardHeader><CardTitle className="font-heading flex items-center gap-2"><Star className="w-5 h-5 text-yellow-500" /> Man of the Match Leaders</CardTitle></CardHeader><CardContent className="grid sm:grid-cols-2 gap-2">{topMotm.filter((p) => p.motm > 0).map((p, i) => <div key={p.player_id} className="flex items-center justify-between p-3 bg-secondary rounded-lg"><span className="font-semibold text-sm">#{i + 1} {playerName(p.player_id)}</span><span className="font-bold text-yellow-500">⭐ {p.motm}</span></div>)}</CardContent></Card>}
      <div className="text-center"><Link to={`/competition/${competition?.slug || competitionId}`}><Button variant="outline">View Competition</Button></Link></div>
    </div>
  );
}
