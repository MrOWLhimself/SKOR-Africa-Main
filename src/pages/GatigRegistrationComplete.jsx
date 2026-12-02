import React,{useEffect,useState} from 'react';
import {supabase} from '@/lib/supabase';
import {skor} from '@/api/skorClient';
import {CheckCircle2,Loader2} from 'lucide-react';
export default function GatigRegistrationComplete(){
 const [state,setState]=useState('working'),[message,setMessage]=useState('Verifying your GATIG athlete profile...');
 useEffect(()=>{finish()},[]);
 async function finish(){try{
   const {data:{session}}=await supabase.auth.getSession(); if(!session)throw new Error('Your email link was not verified. Open the latest verification email and try again.');
   try{await skor.functions.invoke('completeUserOnboarding',{role:'player',full_name:session.user?.user_metadata?.full_name||session.user?.user_metadata?.name||''});}catch{}
   const {data,error}=await supabase.rpc('claim_my_gatig_athlete_registration');if(error)throw error;
   setState('done');setMessage(data?.linked?'Your email is verified and your GATIG registration is connected to your SKOR Africa profile.':'Your email is verified. Your SKOR Africa account is active.');
 }catch(e){setState('error');setMessage(e.message||'Verification could not be completed.')}}
 return <div className="min-h-screen bg-[#0A0F0D] text-white flex items-center justify-center px-5"><div className="max-w-lg text-center">{state==='working'?<Loader2 size={46} className="mx-auto animate-spin text-[#BFFE00]"/>:<CheckCircle2 size={52} className={`mx-auto ${state==='done'?'text-[#BFFE00]':'text-amber-300'}`}/>}<h1 className="text-3xl font-black mt-6">{state==='done'?'Profile connected':state==='error'?'Verification needs attention':'Finishing registration'}</h1><p className="text-white/50 mt-4">{message}</p>{state!=='working'&&<a href="/profile" className="inline-block mt-7 rounded-xl bg-[#BFFE00] text-black font-black px-6 py-3">Open my SKOR profile</a>}</div></div>
}
