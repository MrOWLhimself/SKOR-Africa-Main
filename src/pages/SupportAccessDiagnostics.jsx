import React, { useState } from 'react';
import { Search, ShieldAlert } from 'lucide-react';
import { diagnoseUserAccess } from '@/lib/authorizationService';

function Rows({ title, rows, label }) {
  return <section className="rounded-2xl border border-white/10 bg-white/[.025] p-5"><h2 className="font-black">{title}</h2><div className="mt-3 space-y-2">{rows?.length ? rows.map((row,index)=><div key={row.id||index} className="rounded-xl bg-black/20 p-3 text-sm"><p className="font-bold capitalize">{String(row.role||'member').replaceAll('_',' ')}</p><p className="mt-1 text-xs text-white/35">{label(row)} · {row.status||'active'}</p></div>) : <p className="text-sm text-white/35">No access records found.</p>}</div></section>;
}

export default function SupportAccessDiagnostics() {
  const [userId,setUserId]=useState('');
  const [result,setResult]=useState(null);
  const [notice,setNotice]=useState('');
  const [busy,setBusy]=useState(false);
  async function run(e){e.preventDefault();setBusy(true);setNotice('');try{setResult(await diagnoseUserAccess(userId.trim()))}catch(error){setResult(null);setNotice(error.message)}finally{setBusy(false)}}
  return <div className="min-h-screen bg-[#080d0a] text-white"><main className="mx-auto max-w-6xl px-5 py-10">
    <p className="text-[10px] font-black tracking-[.2em] text-[#BFFE00]">SUPPORT DIAGNOSTICS</p><h1 className="mt-2 text-4xl font-black">Access explanation</h1><p className="mt-2 text-white/40">Read-only role and assignment inspection. This page cannot grant, revoke, or delete access.</p>
    <form onSubmit={run} className="mt-7 flex gap-2"><input value={userId} onChange={e=>setUserId(e.target.value)} required placeholder="SKOR user ID" className="min-w-0 flex-1 rounded-xl border border-white/10 bg-white/5 px-4 py-3 outline-none focus:border-[#BFFE00]/40"/><button disabled={busy} className="rounded-xl bg-[#BFFE00] px-5 py-3 font-black text-black"><Search size={16} className="mr-2 inline"/>{busy?'Checking':'Check access'}</button></form>
    {notice&&<div className="mt-5 rounded-xl border border-red-400/20 bg-red-400/5 p-4 text-sm text-red-300"><ShieldAlert size={16} className="mr-2 inline"/>{notice}</div>}
    {result&&<><section className="mt-7 rounded-2xl border border-white/10 bg-white/[.025] p-5"><p className="text-xs text-white/35">User</p><h2 className="mt-1 text-2xl font-black">{result.user?.full_name||'Unknown user'}</h2><p className="text-sm text-white/40">{result.user?.email} · {result.user?.global_role||'fan'}</p>{result.player&&<p className="mt-3 text-xs text-[#BFFE00]">Player identity: {result.player.skor_id}</p>}</section><div className="mt-4 grid gap-4 lg:grid-cols-3"><Rows title="Competition roles" rows={result.competitions} label={r=>`Competition ${r.competition_id}`}/><Rows title="Club roles" rows={result.clubs} label={r=>`Club ${r.club_id}`}/><Rows title="Match assignments" rows={result.matches} label={r=>`Match ${r.match_id}`}/></div></>}
  </main></div>;
}
