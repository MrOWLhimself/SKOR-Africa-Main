import React from 'react';
import {Link} from 'react-router-dom';
import {ArrowLeft,ArrowRight,CheckCircle2,Database,FileBarChart,ShieldCheck,Trophy,Users,Wifi} from 'lucide-react';

const sports=[
  {name:'Athletics',why:'High event volume, heats/finals, times, records and medal events test the event engine deeply.'},
  {name:'Basketball',why:'Tests team rosters, fixtures, box-score style results, standings and knockout progression.'},
  {name:'Judo',why:'Tests individual combat brackets, weight classes, bouts and medal progression.'},
  {name:'Scrabble',why:'Tests board/individual competition logic outside conventional field sports.'},
];
const phases=[
  ['1. Technical setup','Confirm pilot sports, event rules, result authority, university data fields and reporting format.'],
  ['2. Data onboarding','Create pilot university workspaces, import athlete rosters and connect athletes to sports/events.'],
  ['3. Verification','NUGA retains eligibility authority. SKOR structures status tracking, athlete identity and accreditation records.'],
  ['4. Games operation','Publish schedules/results, operate selected field workflows and keep offline-capable event-day records.'],
  ['5. Close-out','Produce pilot analytics, official data export, lessons learned and an expansion recommendation.'],
];
const receives=[
 'Configured NUGA 2026 digital Games environment for the agreed pilot sports',
 'University/delegation onboarding and bulk athlete import for pilot participants',
 'Permanent SKOR ID and verified Games participation record for pilot athletes',
 'Schedules, results, standings/brackets and medal reporting for pilot sports',
 'Accreditation workflow and QR credential capability within agreed pilot scope',
 'Offline-capable event-day data capture for selected operational workflows',
 'NUGA-branded public result pages and athlete records for the pilot',
 'Post-pilot competition analytics, data export and implementation report',
];
const needs=[
 'Named NUGA technical/competition lead and one decision owner for the pilot',
 'Confirmed pilot sports, technical rules and official event programme',
 'Participating university/delegation contacts for the pilot',
 'Approved athlete/eligibility data fields and verification authority',
 'Official result sign-off workflow and designated result officers',
 'Brand assets, approved terminology and publishing permissions',
 'Access to the agreed competition venues/operations during pilot execution',
];

export default function Nuga28PilotScope(){
 return <div className="min-h-screen bg-[#F5F8F5] text-[#102016]">
  <header className="border-b border-[#DCE7DE] bg-white"><div className="mx-auto flex max-w-7xl items-center gap-4 px-4 py-4">
   <Link to="/nuga28/pitch" className="rounded-full border border-[#DCE7DE] p-2"><ArrowLeft size={18}/></Link>
   <img src="/nuga-logo-white.png" className="h-11 rounded bg-[#073F1B] px-2"/>
   <div><div className="text-xs font-black tracking-[.15em] text-[#056D16]">PROPOSED PILOT FRAMEWORK</div><h1 className="text-lg font-black">28th NUGA Games x SKOR Africa</h1></div>
   <span className="ml-auto hidden rounded-full bg-[#E9F6EC] px-3 py-2 text-xs font-black text-[#056D16] sm:block">MEETING WORKING DOCUMENT</span>
  </div></header>
  <main className="mx-auto max-w-7xl px-4 py-10">
   <section className="grid gap-7 lg:grid-cols-[1.15fr_.85fr] lg:items-center">
    <div><div className="text-xs font-black tracking-[.16em] text-[#056D16]">PILOT PRINCIPLE</div><h2 className="mt-3 max-w-4xl text-4xl font-black tracking-[-.04em] sm:text-6xl">Prove the data workflow on selected sports, then scale with evidence.</h2><p className="mt-5 max-w-3xl text-lg leading-8 text-[#526057]">The pilot is deliberately bounded. SKOR Africa provides the platform within the agreed scope at no platform cost. NUGA keeps authority over eligibility, official results and competition rules. The close-out report determines whether both parties expand into a full digital results and Games data partnership.</p></div>
    <div className="rounded-[2rem] bg-[#073F1B] p-7 text-white"><Trophy className="text-[#9BE3AA]"/><div className="mt-8 text-xs font-black tracking-[.14em] text-[#9BE3AA]">RECOMMENDED PILOT</div><div className="mt-2 text-4xl font-black">4 sports</div><p className="mt-3 text-sm leading-6 text-white/60">A deliberately mixed set of sport types to prove that SKOR is multi-sport infrastructure, not a football-only results product.</p></div>
   </section>

   <section className="mt-12"><div className="flex items-end justify-between gap-4"><div><div className="text-xs font-black tracking-[.14em] text-[#056D16]">SPORT MIX</div><h2 className="mt-2 text-3xl font-black">Recommended pilot sports</h2></div><span className="text-xs font-bold text-[#718077]">Final selection belongs to NUGA</span></div>
    <div className="mt-5 grid gap-4 md:grid-cols-2">{sports.map((s,i)=><div key={s.name} className="rounded-2xl border border-[#DCE7DE] bg-white p-6"><div className="flex items-center gap-3"><span className="flex h-9 w-9 items-center justify-center rounded-full bg-[#E9F6EC] font-black text-[#056D16]">{i+1}</span><h3 className="text-xl font-black">{s.name}</h3></div><p className="mt-4 text-sm leading-6 text-[#66736B]">{s.why}</p></div>)}</div>
   </section>

   <section className="mt-12 grid gap-5 lg:grid-cols-2">
    <div className="rounded-3xl border border-[#DCE7DE] bg-white p-7"><CheckCircle2 className="text-[#056D16]"/><h2 className="mt-5 text-2xl font-black">What NUGA receives at no platform cost</h2><div className="mt-5 space-y-3">{receives.map(x=><div key={x} className="flex gap-3 text-sm leading-6 text-[#526057]"><CheckCircle2 size={17} className="mt-1 shrink-0 text-[#13A653]"/><span>{x}</span></div>)}</div><div className="mt-6 rounded-xl bg-[#FFF7E6] p-4 text-sm leading-6 text-[#725313]"><b>Scope boundary:</b> no-platform-cost applies to the agreed pilot configuration. Travel, accommodation, dedicated hardware, third-party paid services, large-scale staffing or an expanded full-Games deployment are agreed separately.</div></div>
    <div className="rounded-3xl bg-[#0B2111] p-7 text-white"><Database className="text-[#9BE3AA]"/><h2 className="mt-5 text-2xl font-black">What SKOR needs from NUGA</h2><div className="mt-5 space-y-3">{needs.map(x=><div key={x} className="flex gap-3 text-sm leading-6 text-white/65"><ArrowRight size={17} className="mt-1 shrink-0 text-[#9BE3AA]"/><span>{x}</span></div>)}</div></div>
   </section>

   <section className="mt-12"><div className="text-xs font-black tracking-[.14em] text-[#056D16]">IMPLEMENTATION</div><h2 className="mt-2 text-3xl font-black">Proposed 5-stage pilot</h2><div className="mt-5 grid gap-3">{phases.map(([t,c])=><div key={t} className="grid gap-2 rounded-2xl border border-[#DCE7DE] bg-white p-5 md:grid-cols-[190px_1fr]"><b>{t}</b><span className="text-sm leading-6 text-[#66736B]">{c}</span></div>)}</div></section>

   <section className="mt-12 grid gap-4 md:grid-cols-4">{[
    [Users,'100%','Pilot athletes linked to structured identity records'],
    [ShieldCheck,'100%','Pilot result changes attributable to authorised workflow'],
    [Wifi,'Offline','Selected field operations continue through weak connectivity'],
    [FileBarChart,'1 report','Pilot close-out with adoption, data quality and expansion recommendation'],
   ].map(([I,v,l])=><div key={l} className="rounded-2xl border border-[#DCE7DE] bg-white p-5"><I className="text-[#056D16]"/><div className="mt-5 text-2xl font-black">{v}</div><p className="mt-2 text-sm leading-6 text-[#66736B]">{l}</p></div>)}</section>

   <section className="mt-12 rounded-[2rem] bg-[#056D16] p-8 text-white"><div className="grid gap-6 lg:grid-cols-[1fr_auto] lg:items-center"><div><div className="text-xs font-black tracking-[.14em] text-[#BDECC7]">EXPANSION GATE</div><h2 className="mt-2 text-3xl font-black">If the pilot works, expand the same data layer instead of starting again.</h2><p className="mt-3 max-w-3xl text-sm leading-6 text-white/70">The expansion discussion can cover the full sport programme, all participating universities, accreditation, public results, media, sponsor reporting, historical archive and future NUGA editions.</p></div><Link to="/nuga28/presentation" className="inline-flex items-center gap-2 rounded-xl bg-white px-5 py-3 font-black text-[#056D16]">Meeting mode <ArrowRight size={18}/></Link></div></section>
  </main>
 </div>
}