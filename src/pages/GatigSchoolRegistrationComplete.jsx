import React,{useEffect,useState} from 'react';
import {supabase} from '@/lib/supabase';
import {skor} from '@/api/skorClient';
import {CheckCircle2,Loader2} from 'lucide-react';
export default function GatigSchoolRegistrationComplete(){
 const [state,setState]=useState('working'),[message,setMessage]=useState('Connecting you to your GATIG school dashboard...');
 useEffect(()=>{finish()},[]);
 async function finish(){try{
  const {data:{session}}=await supabase.auth.getSession();if(!session)throw new Error('Your email link was not verified. Open the latest sign-in email and try again.');
  try{await skor.functions.invoke('completeUserOnboarding',{role:'fan',full_name:session.user?.user_metadata?.full_name||session.user?.user_metadata?.name||''});}catch{}
  const {data,error}=await supabase.rpc('claim_my_gatig_school_registration');if(error)throw error;
  if(data?.linked&&data?.school_room_ready){setState('done');setMessage('School access verified. Opening your institution dashboard...');setTimeout(()=>window.location.replace('/gatig/school-room'),700);return;}
  if(data?.reason==='institution_already_claimed')throw new Error('This institution already has an active GATIG director account. Contact GATIG administration if the school director needs to be changed.');
  if(data?.reason==='no_pending_school_registration')throw new Error('This email is not connected to a GATIG school registration. Use the exact email submitted by your school.');
  throw new Error('School access could not be activated.');
 }catch(e){setState('error');setMessage(e.message||'Verification could not be completed.')}}
 return <div className="min-h-screen bg-[#0A0F0D] text-white flex items-center justify-center px-5"><div className="max-w-lg text-center">{state==='working'?<Loader2 size={46} className="mx-auto animate-spin text-[#BFFE00]"/>:<CheckCircle2 size={52} className={`mx-auto ${state==='done'?'text-[#BFFE00]':'text-amber-300'}`}/>}<h1 className="text-3xl font-black mt-6">{state==='done'?'School dashboard connected':state==='error'?'School access needs attention':'Finishing school access'}</h1><p className="text-white/50 mt-4">{message}</p>{state==='error'&&<a href="/gatig/school-access" className="inline-block mt-7 rounded-xl bg-[#BFFE00] text-black font-black px-6 py-3">Try school access again</a>}</div></div>
}
