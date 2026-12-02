import React from 'react';
import { useParams, Link, Navigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase';
import { usePageMeta } from '@/hooks/usePageMeta';
import { readWorkspaceRows } from '@/lib/competitionWorkspace';
import { gameIsPublished, gameResultIsPublic } from '@/lib/gamesDestination';

export default function GamesEditionPublic() {
  const { slug } = useParams();
  const { data: game, isPending, isError } = useQuery({
    queryKey: ['public-games-edition',slug],
    queryFn: async () => {
      const {data,error} = await supabase.from('multi_sport_games')
        .select('id,slug,name,edition,description,start_date,end_date,city,country,banner_url,logo_url,status,is_public')
        .eq(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(slug) ? 'id' : 'slug',slug).eq('is_public',true).maybeSingle();
      if(error) throw error;
      return gameIsPublished(data) ? data : null;
    },
  });
  const { data: programme, isError: programmeFailed } = useQuery({
    queryKey: ['public-games-programme',game?.id], enabled: !!game,
    queryFn: async () => {
      const responses = await Promise.all([
        readWorkspaceRows(() => supabase.from('game_sports').select('id,slug,name,competition_id,tournament_id,status').eq('game_id',game.id).neq('status','disabled').order('display_order').order('id')),
        readWorkspaceRows(() => supabase.from('game_events').select('id,sport_id,title,event_date,start_time,status,verification_status,home_name,away_name,home_score,away_score,result_text,source_match_id')
          .eq('game_id',game.id).order('event_date',{ascending:false}).order('id')),
      ]);
      return {sports: responses[0], events: responses[1]};
    },
  });
  usePageMeta({title: `${game?.name || 'Games'} | SKOR Africa`, description: game?.description || 'Published Games sports, fixtures and confirmed results on SKOR Africa.', url:`https://skor.africa/games/${encodeURIComponent(game?.slug || slug)}`});
  if (slug === 'gatig-2026' || game?.slug === 'gatig-2026') return <Navigate to="/gatig" replace />;
  if(isPending) return <main className="min-h-screen bg-[#090C10] p-6 pt-28 text-white" role="status">Loading Games...</main>;
  if(isError || !game) return <main className="min-h-screen bg-[#090C10] px-5 pb-16 pt-28 text-white"><h1 className="text-3xl font-bold">{isError ? 'Games could not be loaded' : 'Games edition unavailable'}</h1><p className="mt-4 text-white/60">{isError ? 'Please try again.' : 'This edition has not been published or is no longer available.'}</p><Link to="/discover" className="mt-6 inline-flex min-h-11 items-center text-[#BFFE00]">Explore published competitions</Link></main>;
  const results = (programme?.events || []).filter(gameResultIsPublic);
  const fixtures = (programme?.events || []).filter(event => ['scheduled','upcoming','live','in_progress'].includes(String(event.status).toLowerCase())).sort((a,b)=>String(a.event_date).localeCompare(String(b.event_date)) || String(a.start_time).localeCompare(String(b.start_time)));
  const sports = programme?.sports || [];
  return <main className="min-h-screen bg-[#090C10] pb-16 pt-24 text-white"><div className="mx-auto max-w-6xl px-4 sm:px-6">
    <Link to="/discover" className="inline-flex min-h-11 items-center text-sm text-[#BFFE00]">Explore competitions</Link>
    {game.banner_url && <img src={game.banner_url} alt="" className="mt-4 max-h-80 w-full rounded-2xl object-contain" />}
    <p className="mt-6 text-xs uppercase tracking-widest text-[#BFFE00]">Multi-sport Games · {game.status}</p>
    <h1 className="mt-3 break-words text-4xl font-bold sm:text-6xl">{game.name}</h1>
    <p className="mt-4 max-w-3xl text-white/60">{game.description}</p>
    <p className="mt-4 text-sm text-white/60">{[game.city,game.country].filter(Boolean).join(', ')}{game.start_date && ` · ${game.start_date}${game.end_date ? ` to ${game.end_date}` : ''}`}</p>
    {programmeFailed && <p role="alert" className="mt-6 text-red-300">Sports and fixtures could not be loaded. Please try again.</p>}
    <section className="mt-10"><h2 className="text-2xl font-bold">Sports</h2><div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{sports.map(sport=><article key={sport.id} className="rounded-2xl border border-white/10 p-5"><h3 className="font-bold">{sport.name}</h3>{sport.competition_id ? <Link to={`/competition/${encodeURIComponent(sport.competition_id)}`} className="mt-3 inline-flex min-h-11 items-center text-sm text-[#BFFE00]">Competition and athlete statistics</Link> : <a href={`#sport-${sport.id}`} className="mt-3 inline-flex min-h-11 items-center text-sm text-[#BFFE00]">Fixtures and results</a>}</article>)}</div>{!sports.length && !programmeFailed && <p className="mt-4 text-white/60">The sports programme will appear when published.</p>}</section>
    {sports.map(sport=><section id={`sport-${sport.id}`} key={sport.id} className="mt-10 scroll-mt-24"><h2 className="text-2xl font-bold">{sport.name}: fixtures and results</h2><div className="mt-4 grid gap-3 md:grid-cols-2">{[...fixtures,...results].filter(event=>event.sport_id===sport.id).map(event=><article key={event.id} className="rounded-2xl border border-white/10 p-5"><p className="text-sm text-white/50">{event.event_date} {event.start_time} · {event.status}</p><h3 className="mt-2 font-bold">{event.home_name && event.away_name ? `${event.home_name} vs ${event.away_name}` : event.title}</h3>{gameResultIsPublic(event) && <p className="mt-3 text-[#BFFE00]">{event.result_text || (event.home_score != null && event.away_score != null ? `${event.home_score} - ${event.away_score}` : 'Confirmed result')}</p>}{event.source_match_id && <Link to={`/matches/${encodeURIComponent(event.source_match_id)}`} className="mt-3 inline-flex min-h-11 items-center text-sm text-[#BFFE00]">Open Match Centre</Link>}</article>)}</div>{![...fixtures,...results].some(event=>event.sport_id===sport.id) && <p className="mt-4 text-white/60">Published fixtures and verified results will appear here.</p>}</section>)}

  </div></main>;
}
