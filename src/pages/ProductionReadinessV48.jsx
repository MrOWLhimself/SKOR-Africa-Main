import React,{useEffect,useMemo,useState}from'react';
import{Activity,AlertTriangle,CheckCircle2,CloudCog,Database,HardDrive,Play,RefreshCw,ShieldCheck,TriangleAlert,XCircle}from'lucide-react';
import{productionReadinessV48}from'@/lib/productionReadinessV48';

const icon={pass:CheckCircle2,warn:AlertTriangle,fail:XCircle};
const badge={pass:'bg-[#BFFE00]/10 text-[#BFFE00]',warn:'bg-amber-400/10 text-amber-200',fail:'bg-red-500/10 text-red-300'};
const groups=[
 ['data_integrity','Data integrity',Database],
 ['permissions','Permissions & ownership',ShieldCheck],
 ['scale','Scale & performance',Activity],
 ['recovery','Backup & recovery',HardDrive],
 ['observability','Observability',CloudCog],
 ['deployment','Deployment safety',TriangleAlert],
];

export default function ProductionReadinessV48(){
 const[data,setData]=useState(null),[busy,setBusy]=useState(false),[err,setErr]=useState('');
 const[sim,setSim]=useState({institutions:24,sports:12,athletes_per_institution:120}),[simResult,setSimResult]=useState(null);
 const audit=async()=>{setBusy(true);try{setData(await productionReadinessV48.audit());setErr('')}catch(e){setErr(e.message)}finally{setBusy(false)}};
 const runSim=async()=>{setBusy(true);try{setSimResult(await productionReadinessV48.simulate(sim));setErr('')}catch(e){setErr(e.message)}finally{setBusy(false)}};
 useEffect(()=>{audit()},[]);
 const grouped=useMemo(()=>Object.fromEntries(groups.map(([k])=>[k,(data?.checks||[]).filter(x=>x.group===k)])),[data]);
 return <div className="min-h-screen bg-[#070b08] text-white"><main className="mx-auto max-w-7xl p-5 sm:p-8">
  <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between"><div><p className="text-[10px] font-black tracking-[.2em] text-[#BFFE00]">PRODUCTION READINESS</p><h1 className="mt-2 text-4xl font-black">Can SKOR survive real competition operations?</h1><p className="mt-2 max-w-3xl text-white/45">Automated checks for sports-record integrity, permissions, scale, recovery, observability and deployment controls.</p></div><button onClick={audit} disabled={busy} className="inline-flex items-center gap-2 rounded-xl bg-[#BFFE00] px-4 py-3 text-sm font-black text-black disabled:opacity-50"><RefreshCw className={`h-4 w-4 ${busy?'animate-spin':''}`}/>Run audit</button></div>
  {err&&<div className="mt-5 rounded-xl border border-red-400/20 bg-red-500/10 p-4 text-red-200">{err}</div>}
  <section className="mt-7 grid gap-3 sm:grid-cols-4">{[['Readiness score',data?.summary?.score!=null?`${data.summary.score}%`:'—',Activity],['Passed',data?.summary?.pass??'—',CheckCircle2],['Warnings',data?.summary?.warn??'—',AlertTriangle],['Failures',data?.summary?.fail??'—',XCircle]].map(([a,b,I])=><div key={a} className="rounded-2xl border border-white/10 bg-white/[.03] p-5"><I className="h-5 w-5 text-[#BFFE00]"/><div className="mt-4 text-3xl font-black">{b}</div><p className="mt-1 text-xs text-white/35">{a}</p></div>)}</section>
  <section className="mt-7 grid gap-5 lg:grid-cols-2">{groups.map(([key,title,GIcon])=><article key={key} className="rounded-2xl border border-white/10 bg-white/[.025] p-5"><div className="flex items-center gap-3"><GIcon className="h-5 w-5 text-[#BFFE00]"/><h2 className="text-lg font-black">{title}</h2></div><div className="mt-4 space-y-3">{(grouped[key]||[]).length?(grouped[key]||[]).map(c=>{const I=icon[c.status]||AlertTriangle;return <div key={c.id} className="rounded-xl border border-white/8 bg-black/15 p-4"><div className="flex items-start gap-3"><I className={`mt-0.5 h-4 w-4 ${c.status==='pass'?'text-[#BFFE00]':c.status==='fail'?'text-red-300':'text-amber-200'}`}/><div className="min-w-0"><div className="flex flex-wrap items-center gap-2"><h3 className="text-sm font-black">{c.title}</h3><span className={`rounded-full px-2 py-0.5 text-[9px] font-black uppercase ${badge[c.status]}`}>{c.status}</span></div><p className="mt-1 text-xs leading-5 text-white/40">{c.detail}</p></div></div></div>}):<p className="text-xs text-white/30">No automated checks in this group yet.</p>}</div></article>)}</section>
  <section className="mt-8 rounded-[1.7rem] border border-[#BFFE00]/20 bg-[#BFFE00]/[.04] p-6"><p className="text-[10px] font-black tracking-[.18em] text-[#BFFE00]">NON-DESTRUCTIVE LOAD MODEL</p><h2 className="mt-2 text-2xl font-black">Simulate a multi-sport Games deployment</h2><p className="mt-2 max-w-3xl text-sm leading-6 text-white/45">This does not create live athletes or fixtures. It estimates the operational record volume SKOR would need to handle.</p><div className="mt-5 grid gap-3 sm:grid-cols-3">{[['institutions','Institutions'],['sports','Sports'],['athletes_per_institution','Athletes / institution']].map(([k,l])=><label key={k} className="text-xs text-white/45">{l}<input type="number" min="1" value={sim[k]} onChange={e=>setSim({...sim,[k]:Number(e.target.value)})} className="mt-1 w-full rounded-xl border border-white/10 bg-[#0d130f] px-4 py-3 text-white"/></label>)}</div><button onClick={runSim} disabled={busy} className="mt-4 inline-flex items-center gap-2 rounded-xl border border-[#BFFE00]/30 px-4 py-3 text-sm font-black text-[#BFFE00]"><Play className="h-4 w-4"/>Run simulation</button>{simResult?.output&&<div className="mt-5 grid gap-3 sm:grid-cols-3 lg:grid-cols-6">{Object.entries(simResult.output).filter(([k,v])=>typeof v==='number').map(([k,v])=><div key={k} className="rounded-xl border border-white/8 bg-black/15 p-4"><div className="text-xl font-black">{Number(v).toLocaleString()}</div><p className="mt-1 text-[10px] leading-4 text-white/30">{k.replaceAll('_',' ')}</p></div>)}</div>}{simResult?.output?.warnings?.length>0&&<div className="mt-4 rounded-xl border border-amber-400/20 bg-amber-500/10 p-4 text-sm text-amber-100">{simResult.output.warnings.map(w=><p key={w}>• {w}</p>)}</div>}</section>
 </main></div>
}
