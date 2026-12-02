import React,{useEffect,useState} from 'react';
import {Link,useParams} from 'react-router-dom';
import {ArrowLeft,Download,Loader2,Trophy,Users,Newspaper,ShieldCheck} from 'lucide-react';
import GlobalSEO from '@/components/seo/GlobalSEO';
import {publicInstitution,publicInstitutionHistory,publicInstitutionRecords,publicInstitutionLeaderboards,publicInstitutionDirectorDirectory} from '@/lib/institutionV1';

export default function InstitutionAnnualReport(){
 const {institutionSlug}=useParams(); const [s,setS]=useState({loading:true});
 useEffect(()=>{(async()=>{try{const [page,history,records,leaders,directors]=await Promise.all([publicInstitution(institutionSlug),publicInstitutionHistory(institutionSlug),publicInstitutionRecords(institutionSlug),publicInstitutionLeaderboards(institutionSlug),publicInstitutionDirectorDirectory(institutionSlug)]);setS({loading:false,page,history,records,leaders,directors})}catch(e){setS({loading:false,error:e.message})}})()},[institutionSlug]);
 if(s.loading)return <main className="grid min-h-screen place-items-center bg-[#09100C]"><Loader2 className="animate-spin text-[#BFFE00]"/></main>;
 if(s.error)return <main className="min-h-screen bg-[#09100C] p-8 text-red-200">{s.error}</main>;
 const i=s.page.institution||{}, session=s.page.current_session||s.page.academic_session||{}, comps=s.page.competitions||[], teams=s.page.teams||[], news=s.page.news||[], records=s.records?.records||[], directors=s.directors?.directors||[];
 const base=`/${s.page.routing?.public_slug||institutionSlug}`;
 return <main className="min-h-screen bg-[#F3F5F0] text-[#07110D] print:bg-white"><GlobalSEO title={`${i.name} sports report | SKOR Africa`}/>
  <header className="bg-[#07110D] text-white print:bg-white print:text-black"><div className="mx-auto max-w-6xl px-5 py-10"><div className="flex items-center justify-between gap-4"><Link to={base} className="inline-flex items-center gap-2 text-sm text-white/55 print:hidden"><ArrowLeft size={16}/> Institution</Link><button onClick={()=>window.print()} className="inline-flex items-center gap-2 rounded-full bg-[#BFFE00] px-4 py-2 text-sm font-black text-[#07110D] print:hidden"><Download size={16}/> Save / print report</button></div><p className="mt-10 text-xs font-black uppercase tracking-[.2em] text-[#BFFE00] print:text-black">Official SKOR institutional archive report</p><h1 className="mt-3 text-5xl font-black uppercase leading-none">{i.name}</h1><p className="mt-3 text-white/55 print:text-black/60">{session.name||'Current academic session'} · Generated {new Date().toLocaleDateString()}</p></div></header>
  <div className="mx-auto max-w-6xl space-y-10 px-5 py-10">
   <section className="grid grid-cols-2 gap-3 md:grid-cols-5"><K n={comps.length} l="Competitions"/><K n={teams.length} l="Teams"/><K n={directors.length} l="Directors"/><K n={records.length} l="Verified records"/><K n={news.length} l="Stories"/></section>
   <Section icon={Trophy} title="Competition register">{comps.length?<Grid rows={comps.map(x=>[x.name,x.status||'linked'])}/>:<Empty/>}</Section>
   <Section icon={ShieldCheck} title="Sports leadership">{directors.length?<Grid rows={directors.map(x=>[x.display_name||'Profile pending',x.office_title||x.scope_type])}/>:<Empty/>}</Section>
   <Section icon={Users} title="Record book">{records.length?<Grid rows={records.slice(0,30).map(x=>[String(x.event_key||'Record').replaceAll('_',' '),`${x.holder_name||''} ${x.performance_value??''} ${x.performance_unit||''}`])}/>:<Empty/>}</Section>
   <Section icon={Newspaper} title="Newsroom archive">{news.length?<Grid rows={news.slice(0,20).map(x=>[x.title,x.published_at?new Date(x.published_at).toLocaleDateString():'Published'])}/>:<Empty/>}</Section>
   <p className="border-t border-black/10 pt-5 text-xs text-black/45">This report is generated from canonical SKOR Africa institution, competition, match, athlete, record and newsroom data. Historical coverage depends on records already verified on the platform.</p>
  </div></main>
}
function K({n,l}){return <div className="rounded-2xl bg-white p-5"><p className="text-3xl font-black">{n}</p><p className="mt-1 text-xs font-bold uppercase text-black/40">{l}</p></div>}
function Section({icon:Icon,title,children}){return <section><div className="flex items-center gap-2"><Icon size={18}/><h2 className="text-2xl font-black uppercase">{title}</h2></div><div className="mt-4">{children}</div></section>}
function Grid({rows}){return <div className="overflow-hidden rounded-2xl bg-white">{rows.map((r,i)=><div key={i} className="grid gap-1 border-b border-black/5 px-5 py-4 last:border-0 md:grid-cols-[1fr_260px]"><b>{r[0]}</b><span className="text-sm text-black/45">{r[1]}</span></div>)}</div>}
function Empty(){return <div className="rounded-2xl bg-white p-5 text-sm text-black/45">No verified entries yet.</div>}
