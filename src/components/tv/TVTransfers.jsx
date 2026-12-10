import React, { useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ArrowRightLeft, CalendarClock, Coins, Search, Tag, TrendingUp } from 'lucide-react';
import { getClubNames, getIncomingTransfers, getTransferHistory, getTransferMarketPlayers, getTransferSettings, getTransferWindows, resolveWindowState } from '@/lib/tournamentTransferService';

const when = (d) => new Date(d).toLocaleString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
function left(to) {
  const ms = new Date(to).getTime() - Date.now(); if (ms <= 0) return '';
  const d = Math.floor(ms / 864e5), h = Math.floor((ms % 864e5) / 36e5), m = Math.floor((ms % 36e5) / 6e4);
  return d > 0 ? `${d}d ${h}h` : h > 0 ? `${h}h ${m}m` : `${m}m`;
}

/** Public Transfers tab: window status with countdown, players on the market, every player's SKOR value, done deals. */
export default function TVTransfers({ tournamentId }) {
  const settingsQ = useQuery({ queryKey: ['public-transfer-settings', tournamentId], queryFn: () => getTransferSettings(tournamentId), enabled: !!tournamentId, staleTime: 60000 });
  const on = !!settingsQ.data?.enabled;
  const incomingQ = useQuery({ queryKey: ['public-incoming-transfers', tournamentId], queryFn: () => getIncomingTransfers(tournamentId), enabled: !!tournamentId, staleTime: 60000 });
  const incoming = incomingQ.data || [];
  const windowsQ = useQuery({ queryKey: ['public-transfer-windows', tournamentId], queryFn: () => getTransferWindows(tournamentId), enabled: on, staleTime: 30000 });
  const marketQ = useQuery({ queryKey: ['public-transfer-market', tournamentId], queryFn: () => getTransferMarketPlayers(tournamentId), enabled: on, staleTime: 30000 });
  const historyQ = useQuery({ queryKey: ['public-transfer-history', tournamentId], queryFn: () => getTransferHistory(tournamentId, 50), enabled: on, staleTime: 30000 });
  const histIds = [...new Set((historyQ.data || []).flatMap((h) => [h.from_club_id, h.to_club_id]).filter(Boolean))];
  const namesQ = useQuery({ queryKey: ['public-transfer-club-names', ...histIds], queryFn: () => getClubNames(histIds), enabled: histIds.length > 0, staleTime: 300000 });
  const [q, setQ] = useState(''), [club, setClub] = useState(''), [, tick] = useState(0);
  useEffect(() => { const t = setInterval(() => tick((x) => x + 1), 60000); return () => clearInterval(t); }, []);

  const market = marketQ.data || [];
  const clubs = useMemo(() => [...new Set(market.map((p) => p.club_name).filter(Boolean))].sort(), [market]);
  const listed = market.filter((p) => p.listing_id);
  const shown = market.filter((p) => (!club || p.club_name === club) && (!q || `${p.display_name} ${p.club_name || ''}`.toLowerCase().includes(q.toLowerCase())));
  const names = namesQ.data || {};
  const settings = settingsQ.data;
  if (!on) return incoming.length ? <IncomingTransfers rows={incoming} /> : <div className="py-14 text-center text-white/35">Transfer market is not active for this tournament.</div>;
  const cur = settings.currency_code || 'CC';
  const wins = windowsQ.data || [];
  const open = wins.find((w) => resolveWindowState(w) === 'open');
  const next = wins.filter((w) => resolveWindowState(w) === 'scheduled').sort((a, b) => new Date(a.opens_at) - new Date(b.opens_at))[0];

  return <div className="space-y-6">
    <section className="rounded-2xl border border-white/10 bg-white/[.03] p-5">
      <div className="flex flex-wrap items-center gap-4">
        <div className="rounded-xl bg-[#BFFE00]/10 p-3"><Coins className="h-5 w-5 text-[#BFFE00]" /></div>
        <div className="min-w-0 flex-1"><p className="text-[10px] font-black uppercase tracking-[.18em] text-[#BFFE00]">SKOR Transfer Market</p><h2 className="text-2xl font-black">{settings.currency_name || 'Club Credits'}</h2>
          <p className="mt-1 text-sm text-white/45">Clubs earn credits from results (win, draw, goals, clean sheets) and spend them to sign players during transfer windows. Every move needs the selling club, the player and the organiser to agree.</p></div>
        {open ? <span className="rounded-full border border-[#BFFE00]/30 bg-[#BFFE00]/10 px-3 py-2 text-xs font-black text-[#BFFE00]">WINDOW OPEN</span>
          : next ? <span className="rounded-full border border-amber-400/30 bg-amber-400/10 px-3 py-2 text-xs font-black text-amber-300">OPENS IN {left(next.opens_at)}</span>
          : <span className="rounded-full border border-white/10 px-3 py-2 text-xs font-black text-white/40">WINDOW CLOSED</span>}
      </div>
      {(open || next) && <div className="mt-4 flex flex-wrap items-center gap-2 text-sm text-white/60"><CalendarClock className="h-4 w-4 text-[#BFFE00]" />
        {open ? <span><b className="text-white">{open.name}</b> is open. Closes {when(open.closes_at)} ({left(open.closes_at)} left).</span>
          : <span><b className="text-white">{next.name}</b>: opens {when(next.opens_at)}, closes {when(next.closes_at)}.</span>}</div>}
    </section>

    <section className="rounded-2xl border border-white/10 bg-white/[.03] p-5">
      <h3 className="flex items-center gap-2 text-lg font-black"><Tag className="h-5 w-5 text-[#BFFE00]" />On the market</h3>
      <p className="mt-1 text-xs text-white/40">Players their clubs have listed for sale, with the asking price. Clubs can also make offers for any other player while a window is open.</p>
      <div className="mt-4 space-y-2">{listed.length === 0 ? <p className="py-6 text-center text-sm text-white/35">No player has been listed yet{open || next ? '' : '. Clubs list players when a window is near'}.</p>
        : listed.map((p) => <div key={p.tournament_player_id} className="flex flex-wrap items-center gap-3 rounded-xl bg-white/[.025] p-3">
          <div className="min-w-0 flex-1"><p className="font-bold">{p.display_name}</p><p className="text-xs text-white/40">{p.club_name || 'Club'} · {p.tournament_goals || 0}G · {p.tournament_assists || 0}A{p.negotiable ? ' · negotiable' : ''}</p></div>
          <div className="text-right"><p className="text-[10px] uppercase text-white/35">Asking</p><p className="font-black text-[#BFFE00]">{Number(p.asking_price || 0).toLocaleString()} {cur}</p></div></div>)}</div>
    </section>

    <div className="grid gap-6 lg:grid-cols-[1.4fr_1fr]">
      <section className="rounded-2xl border border-white/10 bg-white/[.03] p-5">
        <h3 className="flex items-center gap-2 text-lg font-black"><TrendingUp className="h-5 w-5 text-[#BFFE00]" />Player values</h3>
        <p className="mt-1 text-xs text-white/40">SKOR value from this competition: appearances, goals, assists, player of the match awards and ratings, minus cards.</p>
        <div className="mt-3 flex flex-wrap gap-2">
          <label className="relative min-w-0 flex-1"><Search className="absolute left-2.5 top-2.5 h-4 w-4 text-white/35" /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search player" className="w-full rounded-lg border border-white/10 bg-black/30 py-2 pl-8 pr-2 text-sm outline-none focus:border-[#BFFE00]" /></label>
          <select value={club} onChange={(e) => setClub(e.target.value)} className="rounded-lg border border-white/10 bg-black/30 px-2 py-2 text-sm"><option value="">All clubs</option>{clubs.map((c) => <option key={c} value={c}>{c}</option>)}</select>
        </div>
        <div className="mt-3 max-h-[560px] space-y-1.5 overflow-y-auto pr-1">{shown.slice(0, 150).map((p, i) => <div key={p.tournament_player_id} className="flex items-center gap-3 rounded-xl bg-white/[.025] px-3 py-2.5">
          <span className="w-6 text-xs text-white/30">{i + 1}</span>
          <div className="min-w-0 flex-1"><p className="truncate font-bold">{p.display_name}{p.listing_id && <span className="ml-2 rounded-full bg-[#BFFE00]/15 px-1.5 py-0.5 text-[9px] font-black text-[#BFFE00]">LISTED</span>}</p><p className="text-xs text-white/35">{p.club_name || 'Club'} · {p.tournament_goals || 0}G · {p.tournament_assists || 0}A</p></div>
          <strong className="shrink-0 text-[#BFFE00]">{Number(p.market_value).toLocaleString()} {cur}</strong></div>)}
          {shown.length === 0 && <p className="py-6 text-center text-sm text-white/35">No players match.</p>}</div>
      </section>
      <section className="rounded-2xl border border-white/10 bg-white/[.03] p-5">
        <h3 className="flex items-center gap-2 text-lg font-black"><ArrowRightLeft className="h-5 w-5 text-[#BFFE00]" />Done deals</h3>
        <div className="mt-4 space-y-2">{(historyQ.data || []).length === 0 ? <p className="py-8 text-center text-sm text-white/35">No completed transfers yet.</p>
          : (historyQ.data || []).slice(0, 20).map((h) => <div key={h.id} className="rounded-xl bg-white/[.025] p-3"><div className="flex items-center gap-2"><strong className="flex-1">{h.player_name}</strong><span className="font-black text-[#BFFE00]">{Number(h.transfer_value).toLocaleString()} {h.currency_code || cur}</span></div>
            <p className="mt-1 text-xs text-white/35">{names[h.from_club_id] || 'Club'} → {names[h.to_club_id] || 'Club'} · {new Date(h.effective_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}</p></div>)}</div>
      </section>
    </div>
    {incoming.length > 0 && <IncomingTransfers rows={incoming} />}
  </div>;
}

/** Players who moved in from a department or team that is not playing in this competition. */
function IncomingTransfers({ rows }) {
  return <section className="rounded-2xl border border-white/10 bg-white/[.03] p-5">
    <div className="flex items-center gap-3"><div className="rounded-xl bg-[#BFFE00]/10 p-2.5"><ArrowRightLeft className="h-4 w-4 text-[#BFFE00]" /></div>
      <div><h3 className="text-lg font-black">Joined from outside the league</h3><p className="text-xs text-white/45">{rows.length} player{rows.length === 1 ? '' : 's'} moved in from a department that is not playing.</p></div></div>
    <div className="mt-4 divide-y divide-white/[.06]">{rows.map((r) => <div key={r.player_id} className="flex items-center gap-3 py-3">
      <div className="grid h-10 w-10 shrink-0 place-items-center overflow-hidden rounded-full bg-white/[.06] text-sm font-black text-white/60">{r.photo ? <img src={r.photo} alt="" className="h-full w-full object-cover" loading="lazy" /> : (r.name || '?').slice(0, 1)}</div>
      <div className="min-w-0 flex-1"><p className="truncate font-bold">{r.name}{r.position ? <span className="ml-1.5 text-xs font-semibold text-white/40">{r.position}</span> : null}</p>
        <p className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-white/55"><span>{r.from}</span><span className="text-[#BFFE00]">→</span><span className="font-semibold text-white/80">{r.to || 'Team'}</span></p></div>
      {r.at && <span className="shrink-0 text-[11px] text-white/35">{new Date(r.at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}</span>}
    </div>)}</div>
  </section>;
}
