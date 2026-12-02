import React,{useEffect,useMemo,useState} from 'react';
import {supabase} from '@/lib/supabase';
import {Building2,Loader2,Mail,ShieldCheck} from 'lucide-react';

export default function GatigSchoolAccess(){
 const preset=useMemo(()=>new URLSearchParams(window.location.search).get('email')||'',[window.location.search]);
 const [email,setEmail]=useState(preset.trim().toLowerCase());
 const [busy,setBusy]=useState(false),[message,setMessage]=useState(''),[error,setError]=useState('');
 useEffect(()=>{resume()},[]);
 async function resume(){
  const {data:{session}}=await supabase.auth.getSession();
  if(!session)return;
  setBusy(true);setError('');
  try{
   const {data,error}=await supabase.rpc('claim_my_gatig_school_registration');
   if(error)throw error;
   if(data?.linked&&data?.school_room_ready){window.location.replace('/gatig/school-room');return;}
   if(data?.reason==='institution_already_claimed')throw new Error('This school already has an active GATIG director account. Contact GATIG administration if access needs to be changed.');
   throw new Error('This signed-in email is not connected to a pending GATIG school registration.');
  }catch(e){setError(e.message||'School access could not be connected.')}finally{setBusy(false)}
 }
 async function sendLink(e){e.preventDefault();setBusy(true);setError('');setMessage('');try{
  const clean=email.trim().toLowerCase();
  if(!clean)throw new Error('Enter the email used for your GATIG school registration.');
  const redirectTo=`${window.location.origin}/gatig/school-registration-complete`;
  const {error}=await supabase.auth.signInWithOtp({email:clean,options:{shouldCreateUser:true,emailRedirectTo:redirectTo,data:{gatig_school_claim:true}}});
  if(error)throw error;
  setMessage(`Secure sign-in link sent to ${clean}. Open that email to enter your school dashboard.`);
 }catch(e){setError(e.message||'Could not send the sign-in link.')}finally{setBusy(false)} }
 return <div className="min-h-screen bg-[#0A0F0D] text-white flex items-center justify-center px-5 py-12"><div className="w-full max-w-lg rounded-2xl border border-white/10 bg-white/[.025] p-6 sm:p-8">
  <ShieldCheck size={44} className="text-[#BFFE00]"/><p className="text-[#BFFE00] text-xs font-black tracking-[.18em] mt-5">GATIG 2026 SCHOOL ACCESS</p><h1 className="text-3xl font-black mt-2">Open your school dashboard</h1><p className="text-white/50 mt-3 leading-7">Use the same email address submitted for your school registration. After email verification, SKOR Africa will connect you to your institution automatically.</p>
  {error&&<div className="mt-6 rounded-xl border border-red-400/25 bg-red-400/10 px-4 py-3 text-sm text-red-200">{error}</div>}
  {message&&<div className="mt-6 rounded-xl border border-[#BFFE00]/25 bg-[#BFFE00]/10 px-4 py-3 text-sm text-[#dfff8d]">{message}</div>}
  <form onSubmit={sendLink} className="mt-7 space-y-4"><label className="block"><span className="text-xs font-black text-white/55">School registration email</span><div className="relative mt-2"><Mail size={17} className="absolute left-3 top-3.5 text-white/30"/><input type="email" required value={email} onChange={e=>setEmail(e.target.value)} className="w-full rounded-xl bg-black/20 border border-white/10 pl-10 pr-3 py-3 text-sm outline-none focus:border-[#BFFE00]/50" placeholder="director@school.edu.ng"/></div></label><button disabled={busy} className="w-full rounded-xl bg-[#BFFE00] text-black font-black py-3.5 flex items-center justify-center gap-2 disabled:opacity-50">{busy?<Loader2 size={18} className="animate-spin"/>:<Building2 size={18}/>} Send secure login link</button></form>
  <p className="text-xs text-white/30 mt-5">Only the verified email registered for the institution can activate the school dashboard.</p>
 </div></div>
}
