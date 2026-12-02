import React from 'react';
import {Link} from 'react-router-dom';
import {ArrowRight,BarChart3,Database,History,Image,Radio,ShieldCheck,Users,Trophy} from 'lucide-react';
import {usePageMeta} from '@/hooks/usePageMeta';

const modules=[
 [Database,'League data layer','One structured source for clubs, players, fixtures, results, standings, discipline and historical records.'],
 [Radio,'Live match data','Matchday publishing for scores, incidents, line-ups and verified result updates.'],
 [Users,'Permanent player records','Verified player identities linked to appearances, clubs, statistics, awards and media.'],
 [BarChart3,'Competition analytics','League, club, player, referee, venue and matchday reporting from the same data source.'],
 [Image,'Newsroom & media','Official stories, galleries and media records connected directly to clubs, players and fixtures.'],
 [History,'Digital league archive','Season records remain searchable after the final matchday instead of disappearing into files.'],
];

export default function NpflPartnership(){
 usePageMeta({title:'NPFL Digital League Data Prototype | SKOR Africa',description:'SKOR Africa partnership prototype for Nigeria Premier Football League data, live results, player identity, media, analytics and permanent league records.',url:'https://skor.africa/npfl'});
 return <div className="min-h-screen bg-[#07120A] text-white">
  <header className="border-b border-white/10"><div className="mx-auto flex max-w-7xl items-center px-4 py-4"><div><div className="text-xs font-black tracking-[.16em] text-[#86DEA0]">PARTNERSHIP PROTOTYPE</div><div className="text-xl font-black">NPFL x SKOR Africa</div></div><div className="ml-auto text-xs font-black text-white/35">SPORTS DATA INFRASTRUCTURE</div></div></header>
  <main>
   <section className="mx-auto grid max-w-7xl gap-10 px-5 py-16 lg:grid-cols-[1.15fr_.85fr] lg:items-center"><div><div className="inline-flex rounded-full bg-[#0F6B2C]/25 px-3 py-1.5 text-xs font-black tracking-[.14em] text-[#9CE5AE]">NIGERIA PREMIER FOOTBALL LEAGUE</div><h1 className="mt-6 max-w-5xl text-5xl font-black tracking-[-.05em] sm:text-7xl">A permanent digital data layer for Nigeria's top-flight league.</h1><p className="mt-6 max-w-3xl text-lg leading-8 text-white/60">The prototype positions SKOR Africa beside the NPFL's existing league operations as a structured competition-data, player-record, media and reporting infrastructure layer.</p><div className="mt-8 flex flex-wrap gap-3"><Link to="/npfl/pitch" className="inline-flex items-center gap-2 rounded-xl bg-[#16813A] px-5 py-3 font-black">Open meeting mode <ArrowRight size={18}/></Link><Link to="/contact" className="rounded-xl border border-white/15 px-5 py-3 font-bold">Partnership contact</Link></div></div>
   <div className="rounded-[2rem] border border-white/10 bg-white/[.04] p-7"><div className="text-xs font-black tracking-[.14em] text-[#9CE5AE]">LEAGUE SCALE</div><div className="mt-6 grid grid-cols-3 gap-3">{[['20','Clubs'],['38','Matchdays'],['380','Matches']].map(([v,l])=><div key={l} className="rounded-2xl bg-black/20 p-4"><div className="text-3xl font-black text-[#9CE5AE]">{v}</div><div className="mt-1 text-xs text-white/45">{l}</div></div>)}</div><p className="mt-5 text-sm leading-6 text-white/45">One season can create thousands of connected data points. SKOR is designed to preserve them as usable league records.</p></div></section>
   <section className="border-y border-white/10 bg-[#0A1A0E]"><div className="mx-auto max-w-7xl px-5 py-12"><div className="text-xs font-black tracking-[.15em] text-[#86DEA0]">PROPOSED DIGITAL INFRASTRUCTURE</div><h2 className="mt-2 text-3xl font-black">What the partnership can connect</h2><div className="mt-7 grid gap-4 md:grid-cols-2 lg:grid-cols-3">{modules.map(([I,t,c])=><div key={t} className="rounded-2xl border border-white/10 bg-white/[.035] p-6"><I className="text-[#86DEA0]"/><h3 className="mt-6 text-xl font-black">{t}</h3><p className="mt-2 text-sm leading-6 text-white/50">{c}</p></div>)}</div></div></section>
   <section className="mx-auto max-w-7xl px-5 py-14"><div className="grid gap-5 lg:grid-cols-2"><div className="rounded-3xl bg-white p-7 text-[#102016]"><ShieldCheck className="text-[#16813A]"/><h2 className="mt-6 text-3xl font-black">Start beside the existing NPFL workflow.</h2><p className="mt-3 leading-7 text-[#627067]">The initial technical discussion should identify the current fixture, match report, player registration and result-sign-off workflow. SKOR can then integrate around the authoritative NPFL process rather than asking officials to duplicate work.</p></div><div className="rounded-3xl bg-[#16813A] p-7"><Trophy className="text-[#BCECC7]"/><h2 className="mt-6 text-3xl font-black">The end product is a living league record.</h2><p className="mt-3 leading-7 text-white/70">A player, club or season should remain searchable years later, with verified results, statistics, media and historical context still connected.</p></div></div></section>
  </main>
 </div>
}
