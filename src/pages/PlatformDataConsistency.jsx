import React, { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, CheckCircle2, RefreshCw, ShieldCheck, Wrench } from 'lucide-react';
import { supabase } from '@/lib/supabase';

const badge = {
  HEALTHY: 'border-emerald-400/20 bg-emerald-400/10 text-emerald-300',
  WARNING: 'border-amber-400/20 bg-amber-400/10 text-amber-300',
  CRITICAL: 'border-red-400/20 bg-red-400/10 text-red-300',
};

const issueLabel = {
  TOP_SCORER_MISMATCH: 'Top scorer differs across sources',
  PLAYER_GOAL_TOTAL_MISMATCH: 'Player goal aggregate is stale',
  SCORE_EVENT_GOAL_MISMATCH: 'Official score and goal ledger disagree',
  UNLINKED_PLAYER_EVENTS: 'Events are not linked to a canonical player',
  LEAGUE_STANDINGS_PLAYED_MISMATCH: 'Standings played count does not reconcile',
};

export default function PlatformDataConsistency() {
  const qc = useQueryClient();
  const [filter, setFilter] = useState('ALL');
  const [notice, setNotice] = useState('');

  const { data: rows = [], isLoading, error, refetch, isFetching } = useQuery({
    queryKey: ['platform-tournament-consistency'],
    queryFn: async () => {
      const { data, error } = await supabase.rpc('platform_tournament_consistency_audit_v1', { p_tournament_id: null });
      if (error) throw error;
      return data || [];
    },
    refetchInterval: 60000,
    refetchOnWindowFocus: true,
    staleTime: 0,
  });

  const repair = useMutation({
    mutationFn: async (tournamentId) => {
      const { data, error } = await supabase.rpc('platform_tournament_consistency_repair_v1', { p_tournament_id: tournamentId });
      if (error) throw error;
      return data;
    },
    onSuccess: (data) => {
      setNotice(`Safe repair complete. ${data?.events_linked || 0} events linked, ${data?.players_raised || 0} player aggregates raised.`);
      qc.invalidateQueries({ queryKey: ['platform-tournament-consistency'] });
      qc.invalidateQueries({ queryKey: ['tournament'] });
      qc.invalidateQueries({ queryKey: ['tournament-players'] });
      qc.invalidateQueries({ queryKey: ['match-events'] });
    },
    onError: (e) => setNotice(e.message || 'Repair failed.'),
  });

  const counts = useMemo(() => rows.reduce((a, r) => { a[r.severity] = (a[r.severity] || 0) + 1; return a; }, {}), [rows]);
  const visible = filter === 'ALL' ? rows : rows.filter(r => r.severity === filter);

  return <div className="min-h-screen bg-[#080d0a] text-white">
    <main className="mx-auto max-w-7xl px-5 py-10">
      <div className="flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <p className="text-[10px] font-black tracking-[.2em] text-[#BFFE00]">PLATFORM DATA CONTROL</p>
          <h1 className="mt-2 text-4xl font-black">Tournament consistency</h1>
          <p className="mt-2 max-w-3xl text-sm text-white/45">One control plane for tournament overview, player leaderboards, match events, official scores and league standings. Repair is deliberately safe-upward-only and never fabricates a missing event.</p>
        </div>
        <button onClick={() => refetch()} disabled={isFetching} className="rounded-xl border border-white/10 bg-white/5 px-4 py-3 text-sm font-black hover:border-[#BFFE00]/30">
          <RefreshCw size={16} className={`mr-2 inline ${isFetching ? 'animate-spin' : ''}`} />Re-audit platform
        </button>
      </div>

      <div className="mt-7 grid gap-3 sm:grid-cols-4">
        {['ALL','HEALTHY','WARNING','CRITICAL'].map(k => <button key={k} onClick={() => setFilter(k)} className={`rounded-2xl border p-4 text-left ${filter === k ? 'border-[#BFFE00]/50 bg-[#BFFE00]/10' : 'border-white/10 bg-white/[.025]'}`}>
          <p className="text-[10px] font-black tracking-wider text-white/35">{k}</p>
          <p className="mt-1 text-3xl font-black">{k === 'ALL' ? rows.length : counts[k] || 0}</p>
        </button>)}
      </div>

      {notice && <div className="mt-5 rounded-xl border border-[#BFFE00]/20 bg-[#BFFE00]/5 p-4 text-sm text-[#DFFF8A]">{notice}</div>}
      {error && <div className="mt-5 rounded-xl border border-red-400/20 bg-red-400/5 p-4 text-sm text-red-300">{error.message}</div>}

      <div className="mt-7 space-y-4">
        {isLoading ? <p className="text-white/40">Auditing tournament data...</p> : visible.map(r => <section key={r.tournament_id} className="rounded-2xl border border-white/10 bg-white/[.025] p-5">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-xl font-black">{r.tournament_name}</h2>
                <span className={`rounded-full border px-2.5 py-1 text-[10px] font-black ${badge[r.severity] || badge.WARNING}`}>{r.severity}</span>
              </div>
              <p className="mt-1 text-xs text-white/35">{r.tournament_id} · {r.tournament_type || 'Tournament'} · {r.tournament_status || 'Unknown status'}</p>
            </div>
            {r.issue_count > 0 && <button onClick={() => repair.mutate(r.tournament_id)} disabled={repair.isPending} className="rounded-xl bg-[#BFFE00] px-4 py-2.5 text-xs font-black text-black disabled:opacity-50"><Wrench size={14} className="mr-2 inline"/>Safe repair</button>}
          </div>

          <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-6">
            <Metric label="Teams" value={r.team_count}/><Metric label="Completed" value={r.completed_match_count}/><Metric label="Score goals" value={r.score_goal_count}/><Metric label="Event goals" value={r.event_goal_count}/><Metric label="Stored player goals" value={r.stored_player_goal_count}/><Metric label="Canonical player goals" value={r.canonical_player_goal_count}/>
          </div>

          <div className="mt-4 grid gap-3 lg:grid-cols-2">
            <div className="rounded-xl border border-white/10 bg-black/20 p-4">
              <p className="text-[10px] font-black tracking-wider text-white/35">TOP SCORER CHECK</p>
              <div className="mt-2 flex items-center justify-between gap-4 text-sm"><span className="text-white/45">Stored</span><strong>{r.stored_top_scorer || 'None'} · {r.stored_top_scorer_goals || 0}</strong></div>
              <div className="mt-2 flex items-center justify-between gap-4 text-sm"><span className="text-white/45">Canonical</span><strong className="text-[#DFFF8A]">{r.canonical_top_scorer || 'None'} · {r.canonical_top_scorer_goals || 0}</strong></div>
            </div>
            <div className="rounded-xl border border-white/10 bg-black/20 p-4">
              <p className="text-[10px] font-black tracking-wider text-white/35">IDENTITY / STANDINGS</p>
              <div className="mt-2 flex items-center justify-between text-sm"><span className="text-white/45">Unlinked events</span><strong>{r.unlinked_event_count || 0}</strong></div>
              <div className="mt-2 flex items-center justify-between text-sm"><span className="text-white/45">Standings played sum</span><strong>{r.standings_played_sum || 0}</strong></div>
            </div>
          </div>

          <div className="mt-4 space-y-2">
            {(r.issues || []).length ? r.issues.map((i, idx) => <div key={`${i.code}-${idx}`} className="flex items-start gap-3 rounded-xl border border-red-400/10 bg-red-400/[.035] p-3 text-sm">
              <AlertTriangle size={16} className="mt-0.5 shrink-0 text-amber-300"/><div><strong>{issueLabel[i.code] || i.code}</strong><p className="mt-0.5 text-xs text-white/35">{JSON.stringify(i)}</p></div>
            </div>) : <div className="flex items-center gap-2 rounded-xl border border-emerald-400/10 bg-emerald-400/[.035] p-3 text-sm text-emerald-300"><CheckCircle2 size={16}/>All monitored public statistics reconcile.</div>}
          </div>
        </section>)}
      </div>

      <div className="mt-7 rounded-2xl border border-white/10 bg-white/[.025] p-5 text-sm text-white/45"><ShieldCheck size={18} className="mr-2 inline text-[#BFFE00]"/>Repair policy: link only uniquely resolvable player events and raise stale aggregates only when the canonical event ledger proves a higher value. Missing goals, ambiguous identities and score/event mismatches remain flagged for review.</div>
    </main>
  </div>;
}

function Metric({label,value}) { return <div className="rounded-xl border border-white/10 bg-black/20 p-3"><p className="text-[9px] font-black tracking-wider text-white/30">{label}</p><p className="mt-1 text-xl font-black">{Number(value || 0).toLocaleString()}</p></div>; }
