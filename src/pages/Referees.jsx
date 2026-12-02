import React, { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link, useSearchParams } from 'react-router-dom';
import { Search } from 'lucide-react';
import { getOfficialsDirectory, SPORT_LABEL } from '@/lib/peopleDirectory';
import OfficialsList, { OfficialsHint } from '@/components/people/OfficialsList';

/** Public directory of referees and match officials in every sport. */
export default function Referees() {
  const [params, setParams] = useSearchParams();
  const sport = params.get('sport') || '';
  const [query, setQuery] = useState('');
  const [search, setSearch] = useState('');
  useEffect(() => { const t = setTimeout(() => setSearch(query.trim()), 300); return () => clearTimeout(t); }, [query]);
  const allQ = useQuery({ queryKey: ['officials-directory', '', ''], queryFn: () => getOfficialsDirectory(), staleTime: 300000 });
  const q = useQuery({ queryKey: ['officials-directory', sport, search], queryFn: () => getOfficialsDirectory({ sport, search }), staleTime: 120000, enabled: !!(sport || search) });
  const data = (sport || search) ? q.data : allQ.data;
  const loading = (sport || search) ? q.isLoading : allQ.isLoading;
  const rows = data?.rows || [];
  const sports = allQ.data?.sports || [];
  const withProfile = rows.filter((r) => r.referee_id);
  const others = rows.filter((r) => !r.referee_id);
  const setSport = (s) => { const n = new URLSearchParams(params); if (s) n.set('sport', s); else n.delete('sport'); setParams(n, { replace: true }); };

  return <div className="mx-auto max-w-6xl space-y-8 px-4 py-10">
    <section>
      <p className="text-xs font-bold tracking-[.2em] text-primary">OFFICIALS</p>
      <h1 className="mt-2 font-heading text-5xl">MATCH OFFICIALS</h1>
      <p className="mt-2 max-w-2xl text-muted-foreground">Referees, umpires and match officials in every sport on SKOR. SKOR ratings combine verified appointments, organiser ratings, reporting reliability, finals experience and disciplinary integrity.</p>
      <Link to="/referee/onboarding" className="mt-4 inline-flex rounded-xl bg-primary px-4 py-2 text-sm font-black text-black">Are you an official? Create your free profile</Link>
    </section>

    <div className="space-y-3">
      <div className="flex gap-2 overflow-x-auto pb-1">
        {[['', 'All sports'], ...sports.map((s) => [s.sport, SPORT_LABEL(s.sport), s.officials])].map(([v, l, n]) =>
          <button key={v || 'all'} type="button" onClick={() => setSport(v)} className={`shrink-0 rounded-full border px-3 py-1.5 text-xs font-bold ${sport === v ? 'border-[#BFFE00] bg-[#BFFE00] text-black' : 'border-white/15 bg-white/5 text-white/60 hover:border-[#BFFE00]/40'}`}>{l}{n ? <span className="ml-1 opacity-60">{n}</span> : null}</button>)}
      </div>
      <label className="relative block max-w-md"><Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-white/30" /><input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search name or competition" className="w-full rounded-xl border border-white/15 bg-white/5 py-2 pl-9 pr-3 text-sm text-white outline-none focus:border-[#BFFE00]" /></label>
    </div>

    {loading ? <div className="flex justify-center py-16"><div className="h-8 w-8 animate-spin rounded-full border-2 border-[#BFFE00]/30 border-t-[#BFFE00]" /></div> : <>
      <section>
        <h2 className="mb-3 font-heading text-2xl">Ranked officials <span className="text-base text-white/35">{withProfile.length}</span></h2>
        <OfficialsList rows={withProfile} showCompetitions empty="No official with a SKOR profile for this sport yet." />
      </section>
      {others.length > 0 && <section>
        <h2 className="font-heading text-2xl">Also officiated <span className="text-base text-white/35">{others.length}</span></h2>
        <p className="mb-3 text-xs text-white/40">Named on match sheets but without a SKOR profile yet. Officials can create a free profile to claim their record.</p>
        <OfficialsList rows={others} showCompetitions />
      </section>}
      <OfficialsHint />
    </>}
  </div>;
}
