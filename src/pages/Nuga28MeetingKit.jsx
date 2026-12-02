import React from 'react';
import {Link} from 'react-router-dom';
import {ArrowLeft,ArrowRight,CheckCircle2,Clock3,MessageSquareText,ShieldCheck,Target,Users,AlertTriangle} from 'lucide-react';

const agenda=[
 ['0-3 min','Context and proposition','Position SKOR as competition data and digital infrastructure, not as a replacement for NUGA’s existing registration system.'],
 ['3-13 min','Live product demonstration','Show the NUGA prototype, university workflow, athlete identity, multi-sport results, medal table, event-day operations and post-Games archive.'],
 ['13-16 min','Pilot structure','Propose four pilot sports, responsibilities, no-platform-cost scope and the expansion gate.'],
 ['16-20 min','NUGA discussion','Use the remaining time to understand their technical workflow, identify owners and agree the next working session.'],
];
const questions=[
 'Which team currently owns the official result workflow during the Games?',
 'Which source becomes authoritative when a venue result, technical delegate report and central result sheet differ?',
 'What data is already being captured through the NUGA e-Registry, and can that data be exported or integrated for an approved pilot?',
 'Which sports would NUGA consider suitable for a controlled technology pilot?',
 'Who approves athlete eligibility and who has authority to reverse or correct an accreditation decision?',
 'How are sport schedules, draws, heats, brackets and venue changes currently distributed to universities and the public?',
 'What does NUGA want preserved after the Games: athlete histories, records, medal data, result books, media, or all of these?',
 'Which technical, accreditation and competition officials should SKOR work with after this meeting?',
];
const objections=[
 ['“We already have an e-Registry.”','Agree. The pilot should not replace it. SKOR can consume approved athlete/delegation data and focus on the competition data layer that follows registration: results, records, athlete history, analytics and archive.'],
 ['“We cannot change systems this close to the Games.”','That is why the proposal starts with four sports and runs beside existing operations. The pilot proves value without forcing a full-Games migration.'],
 ['“What happens if internet fails at a venue?”','SKOR Competition Operations is designed for offline-capable field transactions and later synchronisation. We would define exactly which pilot workflows require offline continuity.'],
 ['“Who owns the data?”','NUGA remains the authority over official Games data. The pilot agreement should define ownership, permitted processing, retention, public publishing and export rights explicitly.'],
 ['“Why should we give SKOR access to athlete data?”','Only the minimum approved data required for the pilot should be processed, under role-based access and a written data-handling scope. We do not need unrestricted access to the full registry.'],
 ['“What does ‘free pilot’ really mean?”','The agreed platform configuration and pilot workflow carry no platform fee. Travel, accommodation, dedicated hardware, third-party paid services, large staffing requirements and expansion beyond the pilot are separate.'],
 ['“Can SKOR handle all the sports?”','The platform uses sport-specific competition engines rather than football logic. The pilot deliberately mixes athletics, basketball, judo and scrabble to prove different competition structures before expansion.'],
];
const dontOffer=[
 'Unlimited on-ground staff for the entire Games',
 'Hardware procurement at SKOR’s cost',
 'Travel and accommodation for the SKOR team without a logistics agreement',
 'Full-Games implementation before technical discovery is completed',
 'Ownership of NUGA athlete or result data',
 'Permanent free hosting/support beyond the agreed pilot',
];
const close=[
 'Confirm whether NUGA is open to a four-sport pilot in principle.',
 'Name the NUGA technical/competition lead who will define the workflow with SKOR.',
 'Agree a technical discovery session and target date.',
 'Request the official sport programme, result templates/workflow and pilot data fields.',
 'Send the one-page Pilot Framework immediately after the meeting.',
];

export default function Nuga28MeetingKit(){return <div className="min-h-screen bg-[#F4F8F4] text-[#112116]">
 <header className="border-b border-[#DCE7DE] bg-white"><div className="mx-auto flex max-w-7xl items-center gap-4 px-4 py-4"><Link to="/nuga28/pitch" className="rounded-full border border-[#DCE7DE] p-2"><ArrowLeft size={18}/></Link><img src="/nuga-logo-white.png" className="h-11 rounded bg-[#073F1B] px-2"/><div><div className="text-xs font-black tracking-[.15em] text-[#056D16]">PRIVATE MEETING TOOL</div><h1 className="text-lg font-black">NUGA x SKOR Partnership Meeting Kit</h1></div></div></header>
 <main className="mx-auto max-w-7xl px-4 py-10">
  <section className="grid gap-6 lg:grid-cols-[1.15fr_.85fr] lg:items-center"><div><div className="text-xs font-black tracking-[.15em] text-[#056D16]">MEETING OBJECTIVE</div><h2 className="mt-3 text-4xl font-black tracking-[-.04em] sm:text-6xl">Leave the call with a named technical owner and a pilot discovery session.</h2><p className="mt-5 max-w-3xl text-lg leading-8 text-[#59675E]">Do not spend the meeting trying to close a full-Games contract. Demonstrate that SKOR understands NUGA’s current digital direction, prove the product, then secure the working team and data needed to define the pilot properly.</p></div><div className="rounded-[2rem] bg-[#073F1B] p-7 text-white"><Target className="text-[#9BE3AA]"/><div className="mt-8 text-xs font-black tracking-[.14em] text-[#9BE3AA]">PRIMARY ASK</div><p className="mt-3 text-2xl font-black leading-9">“Can NUGA identify the technical and competition officials we should work with to define a four-sport pilot?”</p></div></section>
  <section className="mt-12"><div className="flex items-center gap-2 text-xs font-black tracking-[.14em] text-[#056D16]"><Clock3 size={16}/> 20-MINUTE FLOW</div><div className="mt-5 grid gap-3">{agenda.map(([t,h,c])=><div key={t} className="grid gap-2 rounded-2xl border border-[#DCE7DE] bg-white p-5 md:grid-cols-[110px_210px_1fr]"><b className="text-[#056D16]">{t}</b><b>{h}</b><span className="text-sm leading-6 text-[#66736B]">{c}</span></div>)}</div></section>
  <section className="mt-12 grid gap-5 lg:grid-cols-2"><div className="rounded-3xl border border-[#DCE7DE] bg-white p-7"><MessageSquareText className="text-[#056D16]"/><h2 className="mt-5 text-2xl font-black">Questions SKOR should ask</h2><div className="mt-5 space-y-3">{questions.map((q,i)=><div key={q} className="flex gap-3 text-sm leading-6 text-[#58665D]"><span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#E9F6EC] text-xs font-black text-[#056D16]">{i+1}</span><span>{q}</span></div>)}</div></div><div className="rounded-3xl bg-[#102516] p-7 text-white"><Users className="text-[#9BE3AA]"/><h2 className="mt-5 text-2xl font-black">People we want in the next session</h2><div className="mt-5 space-y-3">{['NUGA technical/digital lead','Competition/results lead','Accreditation or eligibility lead','UNICAL LOC operations representative','Communications/media representative where needed'].map(x=><div key={x} className="flex gap-3 text-sm text-white/70"><CheckCircle2 size={17} className="shrink-0 text-[#9BE3AA]"/><span>{x}</span></div>)}</div><p className="mt-6 border-t border-white/10 pt-5 text-sm leading-6 text-white/45">The Communications Head does not need to answer every technical question. Their job can be to sponsor the conversation internally and get the correct owners into the room.</p></div></section>
  <section className="mt-12"><div className="flex items-center gap-2 text-xs font-black tracking-[.14em] text-[#056D16]"><ShieldCheck size={16}/> OBJECTION HANDLING</div><div className="mt-5 grid gap-4 md:grid-cols-2">{objections.map(([o,r])=><div key={o} className="rounded-2xl border border-[#DCE7DE] bg-white p-6"><h3 className="font-black">{o}</h3><p className="mt-3 text-sm leading-6 text-[#647168]">{r}</p></div>)}</div></section>
  <section className="mt-12 grid gap-5 lg:grid-cols-2"><div className="rounded-3xl border border-[#F0D4D4] bg-[#FFF7F7] p-7"><AlertTriangle className="text-[#B42318]"/><h2 className="mt-5 text-2xl font-black">Do not offer these casually</h2><div className="mt-5 space-y-3">{dontOffer.map(x=><div key={x} className="flex gap-3 text-sm leading-6 text-[#704646]"><span className="font-black text-[#B42318]">×</span><span>{x}</span></div>)}</div></div><div className="rounded-3xl border border-[#DCE7DE] bg-white p-7"><CheckCircle2 className="text-[#056D16]"/><h2 className="mt-5 text-2xl font-black">What a successful meeting ends with</h2><div className="mt-5 space-y-3">{close.map(x=><div key={x} className="flex gap-3 text-sm leading-6 text-[#58665D]"><CheckCircle2 size={17} className="mt-1 shrink-0 text-[#13A653]"/><span>{x}</span></div>)}</div></div></section>
  <section className="mt-12 rounded-[2rem] bg-[#056D16] p-8 text-white"><div className="grid gap-6 lg:grid-cols-[1fr_auto] lg:items-center"><div><div className="text-xs font-black tracking-[.14em] text-[#BDECC7]">CLOSING LINE</div><p className="mt-3 max-w-4xl text-2xl font-black leading-9">“If the direction makes sense to NUGA, our next step is not another presentation. It is a technical working session where we agree the pilot sports, data flow, result authority and implementation responsibilities.”</p></div><Link to="/nuga28/pilot" className="inline-flex items-center gap-2 rounded-xl bg-white px-5 py-3 font-black text-[#056D16]">Open pilot scope <ArrowRight size={18}/></Link></div></section>
 </main>
 </div>}
