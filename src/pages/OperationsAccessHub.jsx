import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { Building2, CalendarDays, CircleUserRound, ShieldCheck, Trophy, Users } from 'lucide-react';
import { getMyAccessContexts } from '@/lib/authorizationService';

const roleName = value => String(value || 'member').replaceAll('_', ' ');

function Empty({ text }) {
  return <div className="rounded-2xl border border-white/10 bg-white/[.025] p-5 text-sm text-white/40">{text}</div>;
}

function ContextCard({ icon: Icon, title, subtitle, to }) {
  const body = <div className="rounded-2xl border border-white/10 bg-white/[.025] p-5 transition hover:border-[#BFFE00]/30"><Icon className="text-[#BFFE00]" size={20}/><p className="mt-5 font-black capitalize">{title}</p><p className="mt-1 text-xs text-white/40">{subtitle}</p></div>;
  return to ? <Link to={to}>{body}</Link> : body;
}

export default function OperationsAccessHub() {
  const { data, isLoading, error } = useQuery({ queryKey: ['my-access-contexts'], queryFn: getMyAccessContexts, staleTime: 30000 });
  if (isLoading) return <div className="mx-auto max-w-6xl px-5 py-12 text-white/50">Loading your SKOR access...</div>;
  if (error) return <div className="mx-auto max-w-6xl px-5 py-12 text-red-300">{error.message}</div>;
  const contexts = data || {};
  return <div className="min-h-screen bg-[#080d0a] text-white"><main className="mx-auto max-w-6xl px-5 py-10">
    <p className="text-[10px] font-black tracking-[.2em] text-[#BFFE00]">MATCH OPERATIONS ACCESS</p>
    <h1 className="mt-2 text-4xl font-black">Your SKOR workspaces</h1>
    <p className="mt-2 max-w-2xl text-white/40">One account can hold different responsibilities. Choose the competition, club, or match you are working on. Permissions stay inside that context.</p>
    <section className="mt-7 rounded-2xl border border-white/10 bg-white/[.025] p-5"><div className="flex items-center gap-3"><ShieldCheck className="text-[#BFFE00]"/><div><p className="text-xs text-white/35">Platform role</p><p className="font-black capitalize">{roleName(contexts.global_role)}</p></div></div></section>

    <h2 className="mt-9 text-xl font-black">Competitions</h2>
    <div className="mt-3 grid gap-3 md:grid-cols-2 lg:grid-cols-3">{contexts.competitions?.length ? contexts.competitions.map(row=><ContextCard key={row.id} icon={Trophy} title={roleName(row.role)} subtitle={`Competition ${row.competition_id}`} to={`/competition?competition=${row.competition_id}`}/>) : <Empty text="No competition role assigned."/>}</div>

    <h2 className="mt-9 text-xl font-black">Clubs and teams</h2>
    <div className="mt-3 grid gap-3 md:grid-cols-2 lg:grid-cols-3">{contexts.clubs?.length ? contexts.clubs.map(row=><ContextCard key={row.id} icon={Building2} title={roleName(row.role)} subtitle={`Club ${row.club_id}`} to={`/club-manager-dashboard?club=${row.club_id}`}/>) : <Empty text="No club management role assigned."/>}</div>

    <h2 className="mt-9 text-xl font-black">Match assignments</h2>
    <div className="mt-3 grid gap-3 md:grid-cols-2 lg:grid-cols-3">{contexts.matches?.length ? contexts.matches.map(row=><ContextCard key={row.id} icon={CalendarDays} title={roleName(row.role)} subtitle={`Match ${row.match_id} · ${roleName(row.status)}`} to={`/matches/${row.match_id}`}/>) : <Empty text="No upcoming assignments."/>}</div>

    <h2 className="mt-9 text-xl font-black">Connected identity</h2>
    <div className="mt-3 grid gap-3 md:grid-cols-2 lg:grid-cols-3"><ContextCard icon={contexts.player ? CircleUserRound : Users} title={contexts.player ? contexts.player.skor_id : 'No player account linked'} subtitle={contexts.player ? 'Canonical player identity connected' : 'A player profile can be claimed without creating a duplicate.'} to={contexts.player ? '/player-hub' : '/claim'}/></div>
  </main></div>;
}

