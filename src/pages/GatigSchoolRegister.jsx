import React,{useMemo,useState} from 'react';
import {useQuery} from '@tanstack/react-query';
import {supabase} from '@/lib/supabase';
import {Building2,CheckCircle2,Loader2,Mail,ShieldCheck} from 'lucide-react';

export default function GatigSchoolRegister(){
 const [form,setForm]=useState({institution_slug:'',full_name:'',title:'',email:'',phone:'',note:''});
 const [busy,setBusy]=useState(false),[error,setError]=useState(''),[done,setDone]=useState(false);
 const {data:ctx,isLoading}=useQuery({queryKey:['gatig-school-register-context'],queryFn:async()=>{const{data,error}=await supabase.rpc('gatig_registration_form_context',{p_institution_slug:null});if(error)throw error;return data}});
 const institutions=useMemo(()=>ctx?.institutions||[],[ctx]);
 const set=(k,v)=>setForm(x=>({...x,[k]:v}));
 async function submit(e){e.preventDefault();setBusy(true);setError('');try{
  const {data,error}=await supabase.functions.invoke('gatig-notify',{body:{action:'school_claim_register',...form}});if(error)throw error;if(!data?.success)throw new Error(data?.error||'Registration could not be submitted.');
  const redirectTo=`${window.location.origin}/gatig/school-registration-complete`;
  const {error:otpError}=await supabase.auth.signInWithOtp({email:form.email.trim().toLowerCase(),options:{shouldCreateUser:true,emailRedirectTo:redirectTo,data:{full_name:form.full_name.trim(),gatig_school_claim:true}}});if(otpError)throw otpError;
  setDone(true);
 }catch(e){setError(e.message||'Registration could not be submitted.')}finally{setBusy(false)}}
 if(done)return <Shell><div className="max-w-lg mx-auto px-5 py-24 text-center"><CheckCircle2 size={54} className="mx-auto text-[#BFFE00]"/><h1 className="text-3xl font-black mt-6">Check your email</h1><p className="text-white/50 mt-4">Your school coordinator request has been received. Open the verification link sent to <b className="text-white">{form.email}</b> to activate or connect your SKOR Africa account. GATIG will review the school access after verification.</p></div></Shell>;
 return <Shell><div className="max-w-2xl mx-auto px-5 py-12"><div className="text-center"><ShieldCheck size={44} className="mx-auto text-[#BFFE00]"/><p className="text-[#BFFE00] text-xs font-black tracking-[.18em] mt-5">GATIG 2026</p><h1 className="text-3xl sm:text-4xl font-black mt-2">Register as a School Coordinator</h1><p className="text-white/45 mt-3">No SKOR account is required before you start. Submit your school details and we will send an email link to activate or connect your account.</p></div>
 {error&&<div className="mt-6 rounded-xl border border-red-400/25 bg-red-400/10 px-4 py-3 text-sm text-red-200">{error}</div>}
 <form onSubmit={submit} className="mt-8 rounded-2xl border border-white/10 bg-white/[.025] p-5 sm:p-7 space-y-4">
  <Field label="Institution"><select required value={form.institution_slug} onChange={e=>set('institution_slug',e.target.value)} className={input}><option value="">Select institution</option>{institutions.map(i=><option key={i.id} value={i.registration_slug}>{i.short_name||i.name} - {i.name}</option>)}</select></Field>
  <div className="grid sm:grid-cols-2 gap-4"><Field label="Full name"><input required value={form.full_name} onChange={e=>set('full_name',e.target.value)} className={input} placeholder="Coordinator full name"/></Field><Field label="Official position"><input required value={form.title} onChange={e=>set('title',e.target.value)} className={input} placeholder="Sports Director, Coach, etc."/></Field></div>
  <div className="grid sm:grid-cols-2 gap-4"><Field label="Email"><input required type="email" value={form.email} onChange={e=>set('email',e.target.value)} className={input} placeholder="name@school.edu.ng"/></Field><Field label="Phone number"><input required value={form.phone} onChange={e=>set('phone',e.target.value)} className={input} placeholder="080..."/></Field></div>
  <Field label="Verification note (optional)"><textarea value={form.note} onChange={e=>set('note',e.target.value)} className={`${input} min-h-24`} placeholder="Anything GATIG should know about your role or delegation"/></Field>
  <button disabled={busy||isLoading} className="w-full rounded-xl bg-[#BFFE00] text-black font-black py-3.5 flex items-center justify-center gap-2 disabled:opacity-50">{busy?<Loader2 size={18} className="animate-spin"/>:<Building2 size={18}/>} Submit school registration</button>
  <p className="text-xs text-white/35 text-center flex items-center justify-center gap-2"><Mail size={13}/> Your email becomes the login for your SKOR Africa account.</p>
 </form></div></Shell>
}
const input='w-full rounded-xl bg-black/20 border border-white/10 px-3 py-3 text-sm outline-none focus:border-[#BFFE00]/50';
function Field({label,children}){return <label className="block"><span className="text-xs font-black text-white/55">{label}</span><div className="mt-2">{children}</div></label>}
function Shell({children}){return <div className="min-h-screen bg-[#0A0F0D] text-white">{children}</div>}
