import React, {useState} from 'react';
import {medalInsights, medalKinds, medalPercentage} from '@/lib/waugMedalInsights';
const colors = {gold:'#D9AC43', silver:'#BAC6D3', bronze:'#B67A53'};
const percent = (value, total) => `${medalPercentage(value, total).toFixed(1)}%`;
export default function WaugMedalInsights({rows = [], scope = 'All sports · All categories'}) {
  const [mode, setMode] = useState('total');
  const [all, setAll] = useState(false);
  const {institutions, totals, total, winners} = medalInsights(rows);
  if (!total) return null;
  const ranked = [...institutions].filter(row => row.total > 0).sort((a,b) => b[mode] - a[mode] || b.gold - a.gold || b.silver - a.silver || a.institution_name.localeCompare(b.institution_name));
  const maximum = Math.max(1, ...ranked.map(row => row[mode]));
  let angle = 0;
  const gradient = medalKinds.map(kind => {const start = angle; angle += medalPercentage(totals[kind], total); return `${colors[kind]} ${start}% ${angle}%`;}).join(', ');
  return <section aria-label="Medal insights" className="mb-8 space-y-5">
    <div className="waug-medal-hero rounded-3xl p-6 sm:p-8">
      <p className="text-xs font-bold uppercase tracking-widest text-[#BFFE00]">WAUG 2026 · Medal insights</p>
      <h2 className="mt-3 text-2xl font-black sm:text-3xl">The Games, in medals</h2>
      <p className="mt-2 text-sm text-white/75">{scope}. Official published university awards. A team medal counts once for its university.</p>
      <div className="mt-6 grid grid-cols-2 gap-5 lg:grid-cols-4">{[[total,'Medals awarded'],[winners,'Medal-winning universities'],[totals.gold,'Gold medals'],[percent(totals.gold,total),'Gold share of awards']].map(([value,title]) => <div key={title}><p className="text-3xl font-black tabular-nums text-[#BFFE00]">{value}</p><p className="mt-2 text-xs text-white/75">{title}</p></div>)}</div>
    </div>
    <div className="grid gap-5 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
      <div className="min-w-0 rounded-3xl border border-slate-200 bg-white p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3"><h3 className="text-lg font-bold">University medal share</h3><div className="flex rounded-xl bg-slate-100 p-1">{[['total','All medals'],['gold','Gold only']].map(([key,title]) => <button key={key} aria-pressed={mode===key} onClick={()=>setMode(key)} className={`min-h-11 rounded-lg px-3 text-xs font-bold focus-visible:ring-2 focus-visible:ring-blue-800 ${mode===key?'bg-[#10221d] text-white':'text-slate-600'}`}>{title}</button>)}</div></div>
        <p className="mt-2 text-xs leading-5 text-slate-500">Ordered by {mode==='gold'?'gold medals':'total medals'} for this chart. Percentages show each university's share of {mode==='gold'?'gold awards':'all awards'} in the selected filters. Official ranking remains in the table below.</p>
        <div className="mt-5 space-y-5">{(all?ranked:ranked.slice(0,10)).map(row => <div key={row.institution_id}>
          <div className="mb-2 flex items-start justify-between gap-3 text-sm"><span className="font-semibold">{row.institution_name}</span><span className="shrink-0 tabular-nums">{row[mode]} <span className="text-slate-500">· {percent(row[mode],mode==='gold'?totals.gold:total)}</span></span></div>
          <div className="h-3 overflow-hidden rounded-full bg-slate-100" role="img" aria-label={`${row.institution_name}: ${row.gold} gold, ${row.silver} silver, ${row.bronze} bronze; ${percent(row[mode],mode==='gold'?totals.gold:total)} share`}><div className="flex h-full" style={{width:`${100*row[mode]/maximum}%`}}>{(mode==='gold'?['gold']:medalKinds).map(kind => <span key={kind} style={{backgroundColor:colors[kind],width:`${medalPercentage(row[kind],row[mode])}%`}}/>)}</div></div>
        </div>)}</div>
        {ranked.length>10&&<button onClick={()=>setAll(value=>!value)} className="mt-5 min-h-11 rounded-xl border px-4 text-sm font-bold">{all?'Show top 10':'Show all universities'}</button>}
      </div>
      <div className="rounded-3xl border border-slate-200 bg-white p-5 sm:p-6"><h3 className="text-lg font-bold">Medal composition</h3><p className="mt-2 text-xs text-slate-500">Share of official awards in the selected filters.</p>
        <div className="relative mx-auto my-7 flex h-48 w-48 items-center justify-center rounded-full" style={{background:`conic-gradient(${gradient})`}} role="img" aria-label={`Medal composition: ${medalKinds.map(kind=>`${kind} ${totals[kind]}, ${percent(totals[kind],total)}`).join('; ')}`}><div className="flex h-36 w-36 flex-col items-center justify-center rounded-full bg-white"><span className="text-4xl font-black tabular-nums text-[#10221d]">{total}</span><span className="mt-1 text-xs text-slate-500">Total awards</span></div></div>
        <ul className="space-y-3">{medalKinds.map(kind=><li key={kind} className="flex items-center gap-3 text-sm"><span className="h-3 w-3 rounded-full" style={{backgroundColor:colors[kind]}}/><span className="flex-1 capitalize">{kind}</span><span className="font-bold tabular-nums">{totals[kind]}</span><span className="w-16 text-right tabular-nums text-slate-500">{percent(totals[kind],total)}</span></li>)}</ul>
      </div>
    </div>
    <p className="flex flex-wrap gap-5 text-xs text-slate-600">{medalKinds.map(kind=><span key={kind} className="flex items-center gap-2 capitalize"><span className="h-3 w-3 rounded-full" style={{backgroundColor:colors[kind]}}/>{kind}</span>)}</p>
    <h2 className="pt-2 text-xl font-bold">Official medal standings</h2>
  </section>;
}
