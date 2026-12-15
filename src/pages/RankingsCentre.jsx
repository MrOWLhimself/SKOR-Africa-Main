import { supabase } from "@/lib/supabase";
import { publicPlayerPath } from "@/lib/publicEntityRoutes";
import { SPORT_ENGINES } from "@/data/sportEngines";
import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { skor } from '@/api/skorClient';
import { getPublicSportsRows } from '@/lib/publicSportsCatalog';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Button } from '@/components/ui/button';
import { Medal, ShieldCheck, Sparkles, Target, Trophy, Users, Search, ClipboardList } from 'lucide-react';
import RankingStatCard from '@/components/rankings/RankingStatCard';
import TeamPowerTable from '@/components/rankings/TeamPowerTable';
import PlayerLeaderboard from '@/components/rankings/PlayerLeaderboard';
import RankingFilters from '@/components/rankings/RankingFilters';
import RankingSnapshotPanel from '@/components/rankings/RankingSnapshotPanel';
import { rankPlayers } from '@/components/rankings/rankingUtils';
import { buildTeamRankings } from '@/lib/liveFootballEngine';
import { aggregateCanonicalPlayerRecords } from '@/lib/canonicalStats';
import { buildScoutWatchlist, calculatePlayerRankingScore, exportRowsCsv, playerDisplayName, playerTeamName } from '@/lib/ecosystemEngine';

const safeList = async (entityName, sort = '-created_date', limit = 250) => {
  try {
    const entity = skor.entities?.[entityName];
    if (!entity?.list) return [];
    return await entity.list(sort, limit);
  } catch (error) {
    console.warn(`Unable to load ${entityName}`, error);
    return [];
  }
};

const exportRankingsCsv = (teams, scorers) => {
  const teamRows = [
    ['TEAM RANKINGS'],
    ['Rank', 'Team', 'Played', 'Won', 'Drawn', 'Lost', 'GF', 'GA', 'GD', 'Points'],
    ...teams.map((t, i) => [i + 1, t.team_name || t.name, t.played || 0, t.won || 0, t.drawn || 0, t.lost || 0, t.goals_for || 0, t.goals_against || 0, t.goal_difference || 0, t.points || 0]),
    [],
    ['PLAYER RANKINGS'],
    ['Rank', 'Player', 'Team', 'Position', 'Goals', 'Assists', 'Appearances', 'MVP Awards'],
    ...scorers.map((p, i) => [i + 1, p.full_name || p.name, p.team_name || '', p.position || '', p.goals || 0, p.assists || 0, p.appearances || 0, p.mvp_awards || 0]),
  ];
  const csv = teamRows.map(row => row.map(cell => `"${String(cell ?? '').replace(/"/g, '""')}"`).join(',')).join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `skor-rankings-centre-${new Date().toISOString().slice(0, 10)}.csv`;
  link.click();
  URL.revokeObjectURL(url);
};

function FootballRankings() {
  const [filters, setFilters] = useState({ search: '', competitionId: 'all', seasonId: 'all', scope: 'all', format: 'all' });
  // Football format of each competition (Phase 4): rankings across competitions can be split by format.
  const { data: tournamentFormats = [] } = useQuery({ queryKey: ['rankings-centre-formats'], staleTime: 300_000, queryFn: async () => { const { data, error } = await skor.supabase.from('tournaments').select('id,football_format_code').not('football_format_code', 'is', null); if (error) return []; return data || []; } });
  const formatOptions = useMemo(() => [...new Set(tournamentFormats.map((t) => t.football_format_code))].sort((a, b) => (parseInt(a, 10) || 99) - (parseInt(b, 10) || 99)), [tournamentFormats]);
  const formatTournamentIds = useMemo(() => (filters.format === 'all' ? null : tournamentFormats.filter((t) => t.football_format_code === filters.format).map((t) => String(t.id))), [tournamentFormats, filters.format]);

  const { data: standings = [], isLoading: loadingStandings } = useQuery({ queryKey: ['rankings-centre-standings'], queryFn: () => safeList('Standing', '-points', 300), staleTime: 60_000 });
  const { data: playerProfiles = [], isLoading: loadingProfiles } = useQuery({
    queryKey: ['rankings-centre-player-profiles-v2'],
    queryFn: () => getPublicSportsRows('player_profiles', {}, 500),
  });
  const needsScopedRecords = filters.competitionId !== 'all' || filters.seasonId !== 'all' || filters.format !== 'all';
  const { data: playerRecords = [] } = useQuery({
    queryKey: ['rankings-centre-player-records-v3', filters.competitionId, filters.seasonId, filters.format],
    enabled: needsScopedRecords,
    queryFn: async () => {
      let query = skor.supabase
        .from('player_match_records')
        .select('profile_id,player_id,tournament_player_id,display_name:player_name,team_id,competition_id,tournament_id,season_id,goals,assists,yellow_cards,red_cards,appearances:appearance,is_starter,minutes_played,rating,verification_status,appearance_confirmed')
        .neq('verification_status', 'disputed');
      if (filters.competitionId !== 'all') query = query.eq('competition_id', filters.competitionId);
      if (filters.seasonId !== 'all') query = query.eq('season_id', filters.seasonId);
      if (formatTournamentIds) query = query.in('tournament_id', formatTournamentIds.length ? formatTournamentIds : ['none']);
      const { data, error } = await query.order('created_at', { ascending: false }).limit(1500);
      if (error) throw error;
      return data || [];
    },
    staleTime: 60_000,
  });
  // Match analysis (paper sheet / analyst console). Used on top of the normal ranking when a player has it.
  const { data: analysisRows = [] } = useQuery({
    queryKey: ['rankings-centre-analysis', filters.competitionId, filters.format],
    queryFn: async () => { const { data, error } = await skor.supabase.rpc('skor_player_analysis_scores', { p_competition_id: filters.competitionId === 'all' ? null : filters.competitionId, p_tournament_id: null, ...(filters.format !== 'all' ? { p_format: filters.format } : {}) }); if (error) throw error; return Array.isArray(data) ? data : []; },
    staleTime: 120_000,
  });
  const analysisByProfile = useMemo(() => new Map(analysisRows.map((r) => [r.profile_id, r])), [analysisRows]);
  const analysisBonus = (player) => { const a = analysisByProfile.get(player.profile_id || player.id); return a ? Math.max(0, Math.round(Number(a.score || 0) * 0.5)) : 0; };
  const { data: competitions = [] } = useQuery({ queryKey: ['rankings-centre-competitions'], queryFn: () => safeList('Competition', '-created_date', 200) });
  const { data: seasons = [] } = useQuery({ queryKey: ['rankings-centre-seasons'], queryFn: () => safeList('Season', '-year', 200) });
  const { data: matches = [] } = useQuery({ queryKey: ['rankings-centre-matches'], queryFn: () => safeList('Match', '-match_date', 300), staleTime: 60_000 });
  const { data: motmRows = [] } = useQuery({ queryKey: ['rankings-centre-motm', filters.format], queryFn: async () => { const { data, error } = await skor.supabase.rpc('get_motm_leaderboard', { p_tournament_id: null, p_competition_id: null, p_limit: 500, ...(filters.format !== 'all' ? { p_format: filters.format } : {}) }); if (error) throw error; return data || []; } });

  // All-time leaderboards use the permanent player profile so one person is never
  // duplicated by tournament registration and career totals stay authoritative.
  const careerPlayers = useMemo(() => playerProfiles.map((p) => ({
    id: p.id,
    profile_id: p.id,
    sport_person_id: p.sport_person_id || null,
    full_name: p.full_name,
    name: p.full_name,
    position: p.primary_position || '',
    team_name: p.current_team || '',
    photo_url: p.photo_url || null,
    goals: Number(p.career_goals || 0),
    assists: Number(p.career_assists || 0),
    appearances: Number(p.career_appearances || 0),
    yellow_cards: Number(p.career_yellow_cards || 0),
    red_cards: Number(p.career_red_cards || 0),
    mvp_awards: Number(p.motm_awards || 0),
    verified: true,
  })), [playerProfiles]);

  // Scope records BEFORE aggregation. aggregateCanonicalPlayerRecords groups by
  // profile_id first, so Emmanuel Ben (and every cross-competition player) remains
  // one person inside a selected competition/season as well.
  const scopedRecordPlayers = useMemo(() => {
    const rows = playerRecords.filter((row) => {
      if (filters.competitionId !== 'all' && row.competition_id !== filters.competitionId) return false;
      if (filters.seasonId !== 'all' && row.season_id !== filters.seasonId) return false;
      return true;
    });
    return aggregateCanonicalPlayerRecords(rows);
  }, [playerRecords, filters.competitionId, filters.seasonId]);

  const filteredStandings = useMemo(() => {
    const search = filters.search.trim().toLowerCase();
    return buildTeamRankings(standings.filter((row) => {
      if (filters.competitionId !== 'all' && row.competition_id !== filters.competitionId) return false;
      if (filters.seasonId !== 'all' && row.season_id !== filters.seasonId) return false;
      if (search && !(row.team_name || row.name || '').toLowerCase().includes(search)) return false;
      return true;
    }));
  }, [standings, filters]);

  const filteredPlayers = useMemo(() => {
    const search = filters.search.trim().toLowerCase();
    const allTime = filters.competitionId === 'all' && filters.seasonId === 'all' && filters.format === 'all';
    const source = allTime ? careerPlayers : scopedRecordPlayers;
    return source.filter((player) => {
      if (filters.scope === 'verified' && player.verified === false) return false;
      if (search) {
        const text = `${player.full_name || player.name || ''} ${player.team_name || ''} ${player.position || ''}`.toLowerCase();
        if (!text.includes(search)) return false;
      }
      return true;
    });
  }, [careerPlayers, scopedRecordPlayers, filters]);

  const topScorers = useMemo(() => rankPlayers(filteredPlayers, 'goals'), [filteredPlayers]);
  const topAssists = useMemo(() => rankPlayers(filteredPlayers, 'assists'), [filteredPlayers]);
  const motmLeaders = useMemo(() => {
    const search = filters.search.trim().toLowerCase();
    return motmRows.filter(r => {
      if (filters.competitionId !== 'all' && r.competition_id !== filters.competitionId) return false;
      if (search && !`${r.player_name || ''} ${r.team_name || ''}`.toLowerCase().includes(search)) return false;
      return true;
    }).map(r => ({ ...r, full_name: r.player_name, name: r.player_name, team_name: r.team_name, mvp_awards: r.motm_awards }));
  }, [motmRows, filters]);
  const appearanceLeaders = useMemo(() => rankPlayers(filteredPlayers, 'appearances'), [filteredPlayers]);
  // Normal SKOR score for everyone; players with match analysis also get an analysis bonus.
  const ecosystemPlayers = useMemo(() => filteredPlayers.map((p) => { const bonus = analysisBonus(p); return { ...p, analysis_bonus: bonus, skor_score: calculatePlayerRankingScore(p) + bonus }; }).sort((a, b) => b.skor_score - a.skor_score), [filteredPlayers, analysisByProfile]);
  const scoutWatchlist = useMemo(() => buildScoutWatchlist(ecosystemPlayers, [], 40).map((p) => ({ ...p, scout_score: Number(p.scout_score || 0) + Number(p.analysis_bonus || 0) })).sort((a, b) => b.scout_score - a.scout_score).slice(0, 20), [ecosystemPlayers]);
  const analysisLeaders = useMemo(() => {
    const search = filters.search.trim().toLowerCase();
    const rows = analysisRows.filter((r) => !search || `${r.name || ''} ${r.team_name || ''}`.toLowerCase().includes(search)).map((r) => ({ ...r, id: r.profile_id, full_name: r.name, score: Math.round(Number(r.score || 0) * 10) / 10 }));
    const by = (k) => [...rows].filter((r) => Number(r[k] || 0) > 0).sort((a, b) => Number(b[k] || 0) - Number(a[k] || 0));
    return { score: by('score'), defensive: by('defensive_actions'), chances: by('chances_created'), duels: by('duels_won') };
  }, [analysisRows, filters.search]);
  const completedMatches = matches.filter(m => String(m.status || '').toLowerCase() === 'completed').length;

  const isLoading = loadingStandings || loadingProfiles;

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:py-12">
      <div className="mb-8 grid gap-6 lg:grid-cols-[1fr_360px]">
        <div>
          <Badge className="mb-4 bg-primary/10 text-primary hover:bg-primary/10">SKOR unified football rankings</Badge>
          <h1 className="font-heading text-5xl leading-none sm:text-7xl">RANKINGS CENTRE</h1>
          <p className="mt-4 max-w-3xl text-muted-foreground">
            Unified football rankings for clubs and players. All-time player leaderboards use permanent player identities, while competition and season filters use verified scoped match records.
          </p>
          <div className="mt-5 flex flex-wrap gap-2">
            <Button onClick={() => exportRankingsCsv(filteredStandings, topScorers)}>Export Ranking CSV</Button>
            <Button variant="outline" onClick={() => exportRowsCsv(`skor-scout-watchlist-${new Date().toISOString().slice(0,10)}.csv`, scoutWatchlist, [
              { key: 'rank', label: 'Rank', value: (_row, index) => index + 1 },
              { key: 'name', label: 'Player', value: playerDisplayName },
              { key: 'team', label: 'Team', value: playerTeamName },
              { key: 'position', label: 'Position' },
              { key: 'goals', label: 'Goals', value: r => r.goals || r.career_goals || 0 },
              { key: 'assists', label: 'Assists', value: r => r.assists || r.career_assists || 0 },
              { key: 'score', label: 'Skor Score', value: r => r.scout_score || r.skor_score || 0 },
            ])}>Export Scout Watchlist</Button>
            <Link to="/records/motm"><Button variant="outline">MOTM Records</Button></Link>
            <Button variant="outline" onClick={() => window.print()}>Print Report</Button>
          </div>
        </div>
        <RankingSnapshotPanel
          teamChampion={filteredStandings[0]}
          topScorer={topScorers[0]}
          mvp={motmLeaders[0]}
          onExport={() => exportRankingsCsv(filteredStandings, topScorers)}
        />
      </div>

      <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-5">
        <RankingStatCard icon={Trophy} label="Teams ranked" value={filteredStandings.length.toLocaleString()} hint="Based on saved standings" />
        <RankingStatCard icon={Target} label="Players tracked" value={filteredPlayers.length.toLocaleString()} hint="Player + stat records" />
        <RankingStatCard icon={Medal} label="Top scorer" value={topScorers[0]?.goals || 0} hint={topScorers[0]?.full_name || 'No goals yet'} />
        <RankingStatCard icon={ShieldCheck} label="Completed matches" value={completedMatches.toLocaleString()} hint="Feeds ranking credibility" />
        <RankingStatCard icon={Users} label="Competitions" value={competitions.length.toLocaleString()} hint="Across Skor Africa" />
        <RankingStatCard icon={Search} label="Scout watch" value={scoutWatchlist.length.toLocaleString()} hint={scoutWatchlist[0] ? playerDisplayName(scoutWatchlist[0]) : 'No prospects yet'} />
      </div>

      <Card className="mb-6 border-border/70">
        <CardContent className="p-4">
          <RankingFilters competitions={competitions} seasons={seasons} formats={formatOptions} filters={filters} onChange={setFilters} />
        </CardContent>
      </Card>

      {isLoading ? (
        <div className="rounded-3xl border border-border p-10 text-center text-muted-foreground">Loading rankings...</div>
      ) : (
        <Tabs defaultValue="teams" className="space-y-6">
          <TabsList className="grid h-auto w-full grid-cols-2 rounded-2xl p-1 md:grid-cols-7">
            <TabsTrigger value="teams">Team Power</TabsTrigger>
            <TabsTrigger value="scorers">Top Scorers</TabsTrigger>
            <TabsTrigger value="assists">Assists</TabsTrigger>
            <TabsTrigger value="mvp">MOTM</TabsTrigger>
            <TabsTrigger value="appearances">Appearances</TabsTrigger>
            <TabsTrigger value="scout">Scout Watch</TabsTrigger>
            <TabsTrigger value="analysis">Analysis</TabsTrigger>
          </TabsList>

          <TabsContent value="teams">
            <Card className="overflow-hidden border-border/70">
              <CardHeader className="border-b border-border/60">
                <CardTitle className="flex items-center gap-2 font-heading text-2xl"><Trophy className="h-5 w-5 text-primary" /> Team Power Table</CardTitle>
              </CardHeader>
              <CardContent className="p-0"><TeamPowerTable rows={filteredStandings} /></CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="scorers">
            <Card className="overflow-hidden border-border/70">
              <CardHeader><CardTitle className="font-heading text-2xl">Golden Boot Race</CardTitle></CardHeader>
              <CardContent className="p-0"><PlayerLeaderboard players={topScorers} metric="goals" label="Goals" /></CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="assists">
            <Card className="overflow-hidden border-border/70">
              <CardHeader><CardTitle className="font-heading text-2xl">Assist Leaders</CardTitle></CardHeader>
              <CardContent className="p-0"><PlayerLeaderboard players={topAssists} metric="assists" label="Assists" /></CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="mvp">
            <Card className="overflow-hidden border-border/70">
              <CardHeader><CardTitle className="flex items-center gap-2 font-heading text-2xl"><Sparkles className="h-5 w-5 text-primary" /> Man of the Match Leaders</CardTitle></CardHeader>
              <CardContent className="p-0"><PlayerLeaderboard players={motmLeaders} metric="mvp_awards" label="MOTM" /></CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="appearances">
            <Card className="overflow-hidden border-border/70">
              <CardHeader><CardTitle className="font-heading text-2xl">Appearance Leaders</CardTitle></CardHeader>
              <CardContent className="p-0"><PlayerLeaderboard players={appearanceLeaders} metric="appearances" label="Apps" /></CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="scout">
            <Card className="overflow-hidden border-border/70">
              <CardHeader>
                <CardTitle className="flex items-center gap-2 font-heading text-2xl"><Search className="h-5 w-5 text-primary" /> Scout Watchlist</CardTitle>
              </CardHeader>
              <CardContent className="p-0">
                <div className="divide-y divide-border/60">
                  {scoutWatchlist.map((player, index) => (
                    <div key={player.id || `${playerDisplayName(player)}-${index}`} className="grid grid-cols-[52px_1fr_auto] items-center gap-3 px-4 py-3">
                      <div className="font-heading text-2xl text-primary">#{index + 1}</div>
                      <div>
                        <p className="font-semibold">{playerDisplayName(player)}</p>
                        <p className="text-xs text-muted-foreground">{playerTeamName(player) || 'Unattached'} · {player.position || 'Player'} · {player.appearances || player.career_appearances || 0} apps</p>
                      </div>
                      <div className="flex flex-col items-end gap-1"><Badge className="bg-primary text-primary-foreground">{player.scout_score || player.skor_score || 0} pts</Badge>{player.analysis_bonus > 0 && <span className="text-[10px] font-bold text-sky-400" title="Extra points from match analysis sheets">+{player.analysis_bonus} analysis</span>}</div>
                    </div>
                  ))}
                  {scoutWatchlist.length === 0 && <div className="p-8 text-center text-muted-foreground">No scout watchlist data yet.</div>}
                </div>
              </CardContent>
            </Card>
          </TabsContent>
          <TabsContent value="analysis">
            <Card className="mb-4 border-border/70"><CardContent className="p-4 text-sm text-muted-foreground"><p className="flex items-center gap-2 font-semibold text-foreground"><ClipboardList className="h-4 w-4 text-primary" />Match analysis rankings</p><p className="mt-1">Built from SKOR Match Analysis Sheets and live analyst records. Only matches with analysis count here. In Scout Watch, players with analysis get extra points on top of the normal score; everyone else is ranked the normal way.</p></CardContent></Card>
            {analysisRows.length === 0 ? <div className="rounded-3xl border border-border p-10 text-center text-muted-foreground">No match analysis recorded {filters.competitionId === 'all' ? 'yet' : 'for this competition yet'}. Organisers add it from the match Document Centre → Enter sheet data.</div> : (
              <div className="grid gap-4 lg:grid-cols-2">
                {[['score', 'Analysis score', 'pts'], ['defensive', 'Defensive actions', 'actions', 'defensive_actions'], ['chances', 'Chances created', 'chances', 'chances_created'], ['duels', 'Duels won', 'duels', 'duels_won']].map(([key, title, unit, metric]) => (
                  <Card key={key} className="overflow-hidden border-border/70">
                    <CardHeader><CardTitle className="font-heading text-xl">{title}</CardTitle></CardHeader>
                    <CardContent className="p-0"><PlayerLeaderboard players={analysisLeaders[key]} metric={metric || 'score'} label={unit} /></CardContent>
                  </Card>
                ))}
              </div>
            )}
          </TabsContent>
        </Tabs>
      )}
    </div>
  );
}


const SPORT_COLS = {
  basketball: [["games", "G"], ["ppg", "PPG"], ["rpg", "RPG"], ["apg", "APG"], ["steals", "STL"], ["blocks", "BLK"]],
  "basketball-3x3": [["games", "G"], ["ppg", "PPG"], ["rpg", "RPG"]],
  volleyball: [["matches", "M"], ["points", "Pts"], ["kills", "Kills"], ["blocks", "Blk"], ["aces", "Aces"], ["digs", "Digs"]],
  "beach-volleyball": [["matches", "M"], ["points", "Pts"], ["aces", "Aces"]],
  tennis: [["matches", "Played"], ["wins", "Won"]], "table-tennis": [["matches", "Played"], ["wins", "Won"]], badminton: [["matches", "Played"], ["wins", "Won"]], squash: [["matches", "Played"], ["wins", "Won"]],
};

function SportLeaderBoard({ engine }) {
  const { data: rows = [], isLoading } = useQuery({ queryKey: ["sport-leaders-full", engine.slug], staleTime: 300000, queryFn: async () => { const { data, error } = await supabase.rpc("skor_sport_leaders", { p_sport: engine.dbSports[0], p_limit: 100 }); return error ? [] : data || []; } });
  const cols = SPORT_COLS[engine.slug];
  const ath = engine.slug === "athletics";
  return (
    <div className="mx-auto max-w-7xl px-4 pb-12">
      <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
        <div><p className="text-xs font-black uppercase tracking-[.2em] text-primary">{engine.icon} {engine.name}</p><h2 className="font-heading text-4xl">{ath ? "BEST MARKS" : "LEADERBOARD"}</h2><p className="mt-1 text-sm text-muted-foreground">{ath ? "Best legal mark on SKOR for each event and gender." : engine.slug.includes("basketball") ? "Ranked by points per game across every competition on SKOR." : engine.slug.includes("volleyball") ? "Ranked by total points (attack, block and serve)." : "Ranked by matches won."}</p></div>
        <Link to={`/sports/${engine.slug}`} className="text-sm font-bold text-primary">About {engine.name} on SKOR →</Link>
      </div>
      {isLoading ? <p className="text-muted-foreground">Loading...</p> : !rows.length ? <p className="rounded-2xl border border-dashed border-border p-6 text-sm text-muted-foreground">No {engine.name.toLowerCase()} results recorded yet. Leaders appear as soon as competitions are scored on SKOR.</p> : (
        <div className="overflow-x-auto rounded-2xl border border-border">
          <table className="w-full min-w-[560px] text-sm">
            <thead><tr className="bg-secondary/50 text-left text-xs uppercase tracking-wider text-muted-foreground"><th className="p-3">#</th>{ath ? <><th className="p-3">Event</th><th className="p-3">Athlete</th><th className="p-3">Team</th><th className="p-3">Mark</th></> : <><th className="p-3">Player</th><th className="p-3">Team</th>{cols.map(([, l]) => <th key={l} className="p-3 text-right">{l}</th>)}</>}</tr></thead>
            <tbody>{rows.map((r, i) => {
              const nm = r.profile_id ? <Link to={publicPlayerPath(r)} className="font-semibold hover:text-primary">{r.name}</Link> : <span className="font-semibold">{r.name}</span>;
              return ath
                ? <tr key={i} className="border-t border-border/50"><td className="p-3 text-muted-foreground">{i + 1}</td><td className="p-3">{r.discipline}{r.gender ? ` (${r.gender})` : ""}</td><td className="p-3">{nm}</td><td className="p-3 text-muted-foreground">{r.team}</td><td className="p-3 font-heading text-lg text-primary">{r.mark}</td></tr>
                : <tr key={i} className="border-t border-border/50"><td className="p-3 text-muted-foreground">{i + 1}</td><td className="p-3"><span className="flex items-center gap-2">{r.photo_url && <img src={r.photo_url} alt="" className="h-7 w-7 rounded-full object-cover" />}{nm}</span></td><td className="p-3 text-muted-foreground">{r.team || ""}</td>{cols.map(([k]) => <td key={k} className="p-3 text-right tabular-nums">{r[k] ?? 0}</td>)}</tr>;
            })}</tbody>
          </table>
        </div>
      )}
    </div>
  );
}

/** Rankings for every sport: football rankings as before, leaderboards for the other sport engines. */
export default function RankingsCentre() {
  const [sport, setSport] = useState(() => new URLSearchParams(window.location.search).get("sport") || "football");
  const engine = SPORT_ENGINES.find((e) => e.slug === sport) || SPORT_ENGINES[0];
  const pick = (slug) => { setSport(slug); try { const u = new URL(window.location.href); if (slug === "football") u.searchParams.delete("sport"); else u.searchParams.set("sport", slug); window.history.replaceState(null, "", u.toString()); } catch { /* ignore */ } };
  return (
    <>
      <nav aria-label="Sport" className="mx-auto flex max-w-7xl gap-2 overflow-x-auto px-4 pt-6">
        {SPORT_ENGINES.filter((e) => e.slug !== "scrabble").map((e) => <button key={e.slug} type="button" onClick={() => pick(e.slug)} className={`shrink-0 rounded-xl border px-3 py-2 text-sm font-bold ${engine.slug === e.slug ? "border-primary bg-primary text-primary-foreground" : "border-border text-muted-foreground"}`}>{e.icon} {e.name}</button>)}
      </nav>
      {engine.slug === "football" ? <FootballRankings /> : <><div className="mx-auto max-w-7xl px-4 pt-8"><h1 className="font-heading text-5xl leading-none sm:text-7xl">RANKINGS CENTRE</h1></div><div className="pt-6"><SportLeaderBoard engine={engine} /></div></>}
    </>
  );
}
