import React from 'react';
import {Link} from 'react-router-dom';
import {ArrowRight,MonitorPlay,ShieldCheck,Globe2,Database,Medal,Camera,FileBarChart} from 'lucide-react';
import {usePageMeta} from '@/hooks/usePageMeta';

export default function Eko2026PitchEntry(){
  usePageMeta({title:'EKO 2026 Digital Games Prototype | SKOR Africa',description:'Private partnership demonstration environment for the EKO 2026 National Intermediate Games.'});
  return <div className="min-h-screen bg-[#07101F] text-white">
    <div className="absolute inset-0 overflow-hidden pointer-events-none"><div className="absolute -right-32 -top-32 h-[34rem] w-[34rem] rounded-full bg-[#294EA3]/25 blur-3xl"/><div className="absolute -left-32 bottom-0 h-[28rem] w-[28rem] rounded-full bg-[#13A653]/15 blur-3xl"/></div>
    <main className="relative mx-auto flex min-h-screen max-w-7xl items-center px-5 py-12">
      <div className="grid w-full gap-10 lg:grid-cols-[1.1fr_.9fr] lg:items-center">
        <section><div className="inline-flex items-center gap-2 rounded-full border border-[#FFD719]/30 bg-[#FFD719]/10 px-3 py-1.5 text-xs font-black tracking-[.14em] text-[#FFE773]"><ShieldCheck size={14}/> PRIVATE PARTNERSHIP DEMONSTRATION</div>
          <img src="/eko-2026-logo.webp" className="mt-8 w-full max-w-[360px] rounded-2xl bg-white p-4" alt="EKO 2026"/>
          <h1 className="mt-8 max-w-3xl text-5xl font-black tracking-[-.04em] sm:text-7xl">A digital Games infrastructure built around <span className="text-[#FFD719]">EKO 2026.</span></h1>
          <p className="mt-6 max-w-2xl text-lg leading-8 text-white/60">This prototype shows how one platform can support delegation onboarding, athlete identity, accreditation, schedules, live results, medals, media, sponsor reporting and the post-Games digital archive.</p>
          <div className="mt-8 flex flex-wrap gap-3"><Link to="/eko2026/presentation" className="inline-flex items-center gap-2 rounded-xl bg-[#FFD719] px-5 py-3 font-black text-[#101828]">Start guided presentation <MonitorPlay size={18}/></Link><Link to="/eko2026" className="inline-flex items-center gap-2 rounded-xl border border-white/15 bg-white/[.05] px-5 py-3 font-bold">Open public prototype <ArrowRight size={18}/></Link></div>
          <div className="mt-8 text-xs font-black tracking-[.13em] text-white/35">TECHNOLOGY POWERED BY SKOR AFRICA</div>
        </section>
        <section className="rounded-[2rem] border border-white/10 bg-white/[.05] p-6 backdrop-blur"><div className="flex items-center justify-between"><div><div className="text-xs font-black tracking-[.15em] text-[#69DD9A]">DEMO JOURNEY</div><h2 className="mt-2 text-2xl font-black">8-minute meeting walkthrough</h2></div><div className="rounded-2xl bg-[#294EA3] p-3"><MonitorPlay/></div></div>
          <div className="mt-6 space-y-3">{[[Globe2,'1. Public Games experience','What athletes, families, media and fans see.'],[Database,'2. Delegation & athlete data','Bulk import, SKOR ID, profile claim and verification.'],[ShieldCheck,'3. Accreditation & event-day operations','Credentials, scanning, offline check-in and entitlements.'],[Medal,'4. Competition & medal reporting','Schedules, sport engines, verified results and medals.'],[Camera,'5. Newsroom & media','Contributor coverage, galleries, athlete tagging and licensing.'],[FileBarChart,'6. Sponsor & post-Games reporting','Measured delivery, commercial reporting and archive.']].map(([I,t,c])=><div key={t} className="flex gap-4 rounded-2xl border border-white/10 bg-black/10 p-4"><I className="mt-0.5 shrink-0 text-[#FFD719]" size={20}/><div><div className="font-black">{t}</div><div className="mt-1 text-sm leading-5 text-white/45">{c}</div></div></div>)}</div>
          <div className="mt-5 rounded-2xl bg-[#ED1C24]/10 p-4 text-sm text-white/55">Prototype data is illustrative. Official EKO 2026 technical data can replace the demo layer without rebuilding the platform.</div>
        </section>
      </div>
    </main>
  </div>
}
