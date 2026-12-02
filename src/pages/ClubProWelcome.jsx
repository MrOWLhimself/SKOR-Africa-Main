import React, { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { BarChart3, CheckCircle2, Crown, Loader2, Newspaper, ShieldCheck, Target, UsersRound } from 'lucide-react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { clubSubscriptionService } from '@/lib/clubSubscriptionService';
import { skor } from '@/api/skorClient';
import { useAuth } from '@/lib/AuthContext';

export default function ClubProWelcome(){
 const {user}=useAuth(); const [params]=useSearchParams(); const qc=useQueryClient();
 const clubId=params.get('club_id')||''; const reference=params.get('reference')||params.get('trxref')||''; const [state,setState]=useState(reference?'verifying':'ready');
 const {data:entitlement,refetch}=useQuery({queryKey:['club-entitlement-v729',clubId,user?.id],queryFn:()=>clubSubscriptionService.entitlement(clubId),enabled:!!clubId&&!!user});
 const {data:club}=useQuery({queryKey:['club-welcome',clubId],queryFn:async()=>{const {data,error}=await skor.supabase.from('clubs').select('id,name,slug,logo_url').eq('id',clubId).maybeSingle();if(error)throw error;return data},enabled:!!clubId});
 useEffect(()=>{if(!reference||!clubId||!user)return;let live=true;(async()=>{try{setState('verifying');const r=await clubSubscriptionService.verify(reference,clubId);if(!live)return;if(r?.success){await refetch();qc.invalidateQueries({queryKey:['club-platform-v729',clubId]});setState('ready')}else setState('pending')}catch{if(live)setState('pending')}})();return()=>{live=false}},[reference,clubId,user?.id]);
 const plan=entitlement?.plan_key||params.get('plan')||'club_pro'; const plus=plan==='club_pro_plus'; const active=Boolean(entitlement?.is_paid);
 if(state==='verifying')return <div className="min-h-screen grid place-items-center bg-[#050806] text-white"><div className="text-center"><Loader2 className="mx-auto h-10 w-10 animate-spin text-primary"/><h1 className="mt-5 text-2xl font-black">Activating your club workspace</h1><p className="mt-2 text-white/50">SKOR is confirming the transaction securely.</p></div></div>;
 return <main className={`min-h-screen text-white ${plus?'bg-[radial-gradient(circle_at_50%_0%,rgba(132,92,255,.28),transparent_34%),#050507]':'bg-[radial-gradient(circle_at_50%_0%,rgba(191,254,0,.20),transparent_34%),#050806]'}`}>
  <section className="mx-auto max-w-6xl px-5 py-16 sm:py-24">
   <div className="mx-auto max-w-4xl text-center">
    <div className={`mx-auto grid h-20 w-20 place-items-center rounded-3xl border ${plus?'border-violet-400/30 bg-violet-400/10':'border-primary/30 bg-primary/10'}`}>{club?.logo_url?<img src={club.logo_url} className="h-14 w-14 object-contain"/>:plus?<Crown/>:<ShieldCheck/>}</div>
    <p className={`mt-8 text-xs font-black uppercase tracking-[.28em] ${plus?'text-violet-300':'text-primary'}`}>{plus?'SKOR CLUB PRO PLUS':'SKOR CLUB PRO'} ACTIVATED</p>
    <h1 className="mt-4 text-5xl font-black tracking-[-.05em] sm:text-7xl">Welcome to a new level,<br/>{club?.name||'your club'}.</h1>
    <p className="mx-auto mt-6 max-w-2xl text-base leading-7 text-white/55">Your subscription is now attached to this club. The tools below are unlocked in your Club Command Centre.</p>
    {!active&&<div className="mx-auto mt-6 max-w-xl rounded-2xl border border-amber-400/25 bg-amber-400/10 p-4 text-sm text-amber-200">Payment confirmation is still being processed. Your workspace will unlock as soon as verification completes.</div>}
   </div>
   <div className="mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">{[
    [Target,'Match Intelligence','Build permanent match analysis and performance records'],[Newspaper,'Club Newsroom','Publish official club stories and updates'],[BarChart3,plus?'Advanced Analytics':'Growth Intelligence',plus?'Deeper performance and development intelligence':'Understand club growth and activity'],[UsersRound,plus?'Player Development':'External Records',plus?'Track player reviews, targets and development':'Keep records beyond competitions']
   ].map(([Icon,title,text])=><article key={title} className="rounded-3xl border border-white/10 bg-white/[.045] p-6 backdrop-blur"><Icon className={plus?'text-violet-300':'text-primary'}/><h2 className="mt-5 text-lg font-black">{title}</h2><p className="mt-2 text-sm leading-6 text-white/45">{text}</p><CheckCircle2 className="mt-5 h-4 w-4 text-white/25"/></article>)}</div>
   <div className="mx-auto mt-10 max-w-3xl rounded-3xl border border-white/10 bg-black/30 p-6 sm:flex sm:items-center sm:justify-between"><div><p className="text-xs font-black uppercase tracking-[.18em] text-white/35">First setup</p><p className="mt-2 font-black">Build your teams → complete your public profile → start intelligence</p></div><Link to={`/club-manager-dashboard?club=${encodeURIComponent(clubId)}&section=club-platform`} className={`mt-5 inline-flex rounded-xl px-6 py-3 font-black text-black sm:mt-0 ${plus?'bg-violet-300':'bg-primary'}`}>Enter {plus?'Pro Plus':'Club Pro'}</Link></div>
  </section>
 </main>
}