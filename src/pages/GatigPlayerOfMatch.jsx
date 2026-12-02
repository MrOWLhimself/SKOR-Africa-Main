import React, { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, Award, CalendarDays, Search, Trophy, Users } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { supabase } from '@/lib/supabase';
import { usePageMeta } from '@/hooks/usePageMeta';

const GAME = 'gatig-2026';

export default function GatigPlayerOfMatch() {
  const nav = useNavigate();
  const [query, setQuery] = useState('');
  const [school, setSchool] = useState('all');

  usePageMeta({
    title: 'GATIG 2026 Player of the Match | SKOR Africa',
    description: 'Official GATIG 2026 Player of the Match gallery with athlete, institution and match records.',
    url: 'https://skor.africa/gatig/player-of-the-match',
  });

  const { data: game } = useQuery({
    queryKey: ['gatig-potm-game'],
    queryFn: async () => {
      const { data, error } = await supabase.from('multi_sport_games').select('id,edition').eq('slug', GAME).single();
      if (error) throw error;
      return data;
    },
  });

  const { data: awards = [], isLoading } = useQuery({
    queryKey: ['gatig-potm-gallery', game?.id],
    enabled: Boolean(game?.id),
    queryFn: async () => {
      const { data, error } = await supabase
        .from('gatig_individual_awards_public')
        .select('*')
        .eq('game_id', game.id)
        .in('award_type', ['motm', 'player_of_the_match'])
        .order('awarded_at', { ascending: false });
      if (error) throw error;
      return data || [];
    },
  });

  const institutions = useMemo(() => {
    const seen = new Map();
    awards.forEach((a) => {
      if (a.institution_id && !seen.has(a.institution_id)) {
        seen.set(a.institution_id, {
          id: a.institution_id,
          name: a.institution_short_name || a.institution_name,
        });
      }
    });
    return [...seen.values()].sort((a, b) => String(a.name).localeCompare(String(b.name)));
  }, [awards]);

  const rows = useMemo(() => awards.filter((a) => {
    if (school !== 'all' && a.institution_id !== school) return false;
    if (!query) return true;
    const haystack = `${a.athlete_name || ''} ${a.institution_name || ''} ${a.home_name || ''} ${a.away_name || ''}`.toLowerCase();
    return haystack.includes(query.toLowerCase());
  }), [awards, school, query]);

  const multiWinners = useMemo(() => {
    const map = new Map();
    awards.forEach((a) => {
      const key = a.athlete_id || `${a.athlete_name}-${a.institution_id || ''}`;
      map.set(key, { name: a.athlete_name, count: (map.get(key)?.count || 0) + 1 });
    });
    return [...map.values()].filter((x) => x.count > 1).length;
  }, [awards]);

  return (
    <div className="min-h-screen bg-[#07110D] text-white">
      <header className="border-b border-white/10 bg-[#0B2018]">
        <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
          <button onClick={() => nav('/gatig')} className="inline-flex items-center gap-2 text-sm text-white/45">
            <ArrowLeft size={15}/> GATIG 2026
          </button>
          <p className="mt-7 text-[11px] font-black tracking-[.18em] text-[#F6B73C]">OFFICIAL INDIVIDUAL MATCH HONOURS</p>
          <h1 className="mt-2 text-4xl font-black sm:text-6xl">Player of the Match</h1>
          <p className="mt-3 max-w-2xl text-white/50">Every verified Player of the Match from GATIG 2026, preserved with the athlete, institution, match and official award photograph.</p>
        </div>
      </header>

      <main className="mx-auto max-w-7xl space-y-7 px-4 py-8 sm:px-6">
        <section className="grid gap-3 sm:grid-cols-3">
          <Metric icon={Trophy} label="POTM awards" value={awards.length}/>
          <Metric icon={Users} label="Institutions represented" value={new Set(awards.filter(a => a.institution_id).map(a => a.institution_id)).size}/>
          <Metric icon={Award} label="Multiple winners" value={multiWinners}/>
        </section>

        <section className="grid gap-3 rounded-3xl border border-white/10 bg-white/[.025] p-4 md:grid-cols-[1fr_260px]">
          <label className="relative">
            <Search size={16} className="absolute left-3 top-3.5 text-white/25"/>
            <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search player, institution or match" className="w-full rounded-xl border border-white/10 bg-black/20 py-3 pl-10 pr-3 text-sm"/>
          </label>
          <select value={school} onChange={(e) => setSchool(e.target.value)} className="rounded-xl border border-white/10 bg-[#0c1712] px-3 py-3 text-sm">
            <option value="all">All institutions</option>
            {institutions.map((i) => <option key={i.id} value={i.id}>{i.name}</option>)}
          </select>
        </section>

        {isLoading ? <div className="py-20 text-center text-white/40">Loading official POTM records…</div> : rows.length ? (
          <section className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {rows.map((a) => <PotmCard key={a.id} award={a}/>) }
          </section>
        ) : <div className="rounded-3xl border border-white/10 bg-white/[.025] py-20 text-center text-white/40">No Player of the Match records match this filter.</div>}

        <div className="flex flex-wrap gap-3 border-t border-white/10 pt-7">
          <Link to="/gatig/awards" className="rounded-xl border border-white/10 px-4 py-3 text-sm font-black hover:bg-white/5">All Individual Awards</Link>
          <Link to="/gatig/athletes" className="rounded-xl border border-white/10 px-4 py-3 text-sm font-black hover:bg-white/5">Athlete Hub</Link>
        </div>
      </main>
    </div>
  );
}

function PotmCard({ award }) {
  const score = award.home_name && award.away_name
    ? `${award.home_name}${award.home_score != null ? ` ${award.home_score}` : ''} vs ${award.away_score != null ? `${award.away_score} ` : ''}${award.away_name}`
    : award.event_title;
  return (
    <article className="overflow-hidden rounded-3xl border border-white/10 bg-white/[.03]">
      <div className="aspect-[4/5] bg-[#0B2018] relative overflow-hidden">
        {award.display_photo_url ? <img src={award.display_photo_url} alt={`${award.athlete_name || 'GATIG athlete'} Player of the Match`} className="h-full w-full object-cover" loading="lazy"/> : (
          <div className="flex h-full flex-col items-center justify-center gap-3 text-white/25"><Award size={54}/><span className="text-xs font-black uppercase tracking-[.15em]">Official photo pending</span></div>
        )}
        <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/90 via-black/40 to-transparent p-5 pt-20">
          <div className="inline-flex rounded-full bg-[#F6B73C] px-2.5 py-1 text-[9px] font-black tracking-[.12em] text-black">PLAYER OF THE MATCH</div>
          <h2 className="mt-2 text-2xl font-black">{award.athlete_name || 'GATIG Athlete'}</h2>
          <p className="text-sm text-white/60">{award.institution_short_name || award.institution_name || 'Institution pending'}</p>
        </div>
      </div>
      <div className="space-y-3 p-5">
        <div>
          <p className="text-[10px] font-black uppercase tracking-[.13em] text-[#BFFE00]">{award.sport_name || 'GATIG'}</p>
          <p className="mt-1 text-sm font-bold text-white/80">{score || 'Official match record'}</p>
          {award.result_text && <p className="mt-1 text-xs text-white/35">{award.result_text}</p>}
        </div>
        <div className="flex items-center justify-between gap-3 border-t border-white/8 pt-3 text-xs text-white/35">
          <span className="inline-flex items-center gap-1.5"><CalendarDays size={13}/>{award.event_date || new Date(award.awarded_at).toLocaleDateString()}</span>
          {award.athlete_id && <Link to={`/gatig/athlete/${award.athlete_id}`} className="font-black text-[#BFFE00]">Athlete profile</Link>}
        </div>
        {award.award_photo_caption && <p className="text-xs leading-5 text-white/35">{award.award_photo_caption}</p>}
      </div>
    </article>
  );
}

function Metric({ icon: Icon, label, value }) {
  return <div className="rounded-2xl border border-white/10 bg-white/[.03] p-5"><Icon size={18} className="text-[#F6B73C]"/><div className="mt-5 text-3xl font-black">{Number(value || 0).toLocaleString()}</div><p className="mt-1 text-xs text-white/35">{label}</p></div>;
}
