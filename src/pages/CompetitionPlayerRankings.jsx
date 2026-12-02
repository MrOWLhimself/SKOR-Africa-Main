import React, { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ChevronLeft, RefreshCw, Trophy } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { supabase } from '@/lib/supabase';
import { getCompetitionLeaderboard } from '@/lib/ratingService';

const tabs = [['RATING', 'Rating'], ['GOALS', 'Goals'], ['ASSISTS', 'Assists'], ['GOALS_PER90', 'Goals per 90'], ['KEY_PASSES', 'Key passes'], ['TACKLES_WON', 'Tackles'],
  ['INTERCEPTIONS', 'Interceptions'], ['RECOVERIES', 'Recoveries'], ['DRIBBLES_SUCCESSFUL', 'Dribbles'], ['GROUND_DUEL_PCT', 'Ground duel %'], ['AERIAL_DUEL_PCT', 'Aerial %'],
  ['PASS_ACCURACY', 'Pass accuracy'], ['SAVES', 'Saves'], ['SAVE_PCT', 'Save %']];

/** Public player leaderboards for one competition (SKOR Rating Engine). */
export default function CompetitionPlayerRankings() {
  const { tournamentId } = useParams();
  const [tab, setTab] = useState('RATING');
  const rowsQ = useQuery({ queryKey: ['competition-leaderboard', tournamentId, tab], queryFn: () => getCompetitionLeaderboard(tournamentId, tab, 50), enabled: !!tournamentId, staleTime: 60000 });
  const metaQ = useQuery({
    queryKey: ['competition-leaderboard-meta', tournamentId],
    queryFn: async () => {
      const [{ data: t }, { data: teams }] = await Promise.all([
        supabase.from('tournaments').select('id,name').eq('id', tournamentId).maybeSingle(),
        supabase.from('teams').select('id,name').eq('tournament_id', tournamentId),
      ]);
      return { name: t?.name || 'Competition', teams: Object.fromEntries((teams || []).map((x) => [x.id, x.name])) };
    },
    enabled: !!tournamentId, staleTime: 300000,
  });
  const rows = rowsQ.data || [];
  const teamName = (id) => metaQ.data?.teams?.[id] || '';

  return <main className="min-h-screen bg-background"><div className="mx-auto max-w-6xl space-y-5 px-4 py-6">
    <Link to={`/tournament?id=${tournamentId}&tab=STATISTICS`} className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"><ChevronLeft className="h-4 w-4" />{metaQ.data?.name || 'Back to competition'}</Link>
    <div><div className="flex items-center gap-2 text-xs uppercase tracking-widest text-primary"><Trophy className="h-4 w-4" />Player rankings</div><h1 className="mt-2 font-heading text-3xl">{metaQ.data?.name ? `${metaQ.data.name}: leaderboards` : 'Competition leaderboards'}</h1>
      <p className="mt-1 text-sm text-muted-foreground">Players need at least 2 appearances and 45 minutes to be ranked, so short cameos do not top the tables.</p></div>
    <div className="flex gap-2 overflow-x-auto pb-2">{tabs.map(([code, label]) => <Button key={code} size="sm" variant={tab === code ? 'default' : 'outline'} onClick={() => setTab(code)} className="shrink-0">{label}</Button>)}</div>
    <div className="overflow-hidden rounded-3xl border bg-card">{rowsQ.isLoading ? <div className="grid place-items-center p-10"><RefreshCw className="animate-spin" /></div>
      : rows.length ? rows.map((r, i) => <div key={r.tournament_player_id || i} className="grid grid-cols-[42px_1fr_auto] items-center gap-3 border-b px-4 py-3 last:border-0">
        <div className="font-heading text-xl">{r.rank || i + 1}</div>
        <div className="min-w-0"><div className="truncate font-medium">{r.player_name || 'Player'}</div><div className="truncate text-xs text-muted-foreground">{[teamName(r.team_id), r.rated_appearances != null ? `${r.rated_appearances} rated apps · ${r.rated_minutes || 0} min` : `${r.minutes || 0} min`].filter(Boolean).join(' · ')}</div></div>
        <div className="font-heading text-2xl text-primary">{r.average_rating ?? r.metric ?? '—'}</div></div>)
      : <div className="p-10 text-center text-muted-foreground">No player has reached the minimum for this table yet.</div>}</div>
    {['PASS_ACCURACY', 'GROUND_DUEL_PCT', 'AERIAL_DUEL_PCT', 'SAVE_PCT'].includes(tab) && <p className="text-xs text-muted-foreground">Percentage tables also need a minimum number of attempts.</p>}
  </div></main>;
}
