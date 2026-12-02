import React,{useEffect,useMemo,useState} from 'react';
import {useNavigate,useParams} from 'react-router-dom';
import {supabase} from '@/lib/supabase';
import {CheckCircle2,ChevronRight,ImagePlus,Loader2,LockKeyhole,ShieldCheck,Upload} from 'lucide-react';

const empty={full_name:'',email:'',phone:'',matric_number:'',gender:'',date_of_birth:'',faculty:'',department:'',level:''};
const card='rounded-2xl border border-white/10 bg-white/[.035]';

export default function GatigAthleteRegistration(){
 const {institutionSlug}=useParams(); const nav=useNavigate();
 const [ctx,setCtx]=useState(null),[form,setForm]=useState(empty),[sports,setSports]=useState([]),[photo,setPhoto]=useState(null),[busy,setBusy]=useState(false),[error,setError]=useState(''),[done,setDone]=useState(null);
 useEffect(()=>{load()},[institutionSlug]);
 async function load(){setError('');const {data,error}=await supabase.rpc('gatig_registration_form_context',{p_institution_slug:institutionSlug||null});if(error)setError(error.message);else setCtx(data)}
 const selectedInstitution=ctx?.institution;
 const registrationOpen=!!ctx?.registration_open;
 const canSubmit=registrationOpen&&selectedInstitution&&sports.length>0&&form.full_name.trim()&&form.email.trim()&&form.matric_number.trim()&&form.gender&&photo;
 const toggleSport=id=>setSports(v=>v.includes(id)?v.filter(x=>x!==id):[...v,id]);
 const photoPreview=useMemo(()=>photo?URL.createObjectURL(photo):null,[photo]);
 useEffect(()=>()=>{if(photoPreview)URL.revokeObjectURL(photoPreview)},[photoPreview]);
 const choosePhoto=e=>{const f=e.target.files?.[0];setError('');if(!f){setPhoto(null);return}if(f.size>2*1024*1024){setError('Photo must not exceed 2 MB.');e.target.value='';return}if(!['image/jpeg','image/png','image/webp'].includes(f.type)){setError('Use JPEG, PNG or WebP for the photo.');e.target.value='';return}setPhoto(f)};
 async function photoDataUrl(){if(!photo)return null;return await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=()=>reject(new Error('Photo could not be read.'));reader.readAsDataURL(photo)})}
 async function submit(e){e.preventDefault();if(!canSubmit||busy)return;setBusy(true);setError('');try{
   const photo_data_url=await photoDataUrl();
   const {data,error}=await supabase.functions.invoke('gatig-notify',{body:{action:'athlete_register',institution_slug:institutionSlug,full_name:form.full_name.trim(),email:form.email.trim().toLowerCase(),phone:form.phone.trim()||null,matric_number:form.matric_number.trim(),gender:form.gender,date_of_birth:form.date_of_birth||null,faculty:form.faculty.trim()||null,department:form.department.trim()||null,level:form.level.trim()||null,photo_data_url,sport_ids:sports}});
   if(error){
     let message=error.message||'Registration could not be submitted.';
     try{
       const response=error.context;
       if(response&&typeof response.clone==='function'){
         const payload=await response.clone().json();
         if(payload?.error)message=payload.error;
       }
     }catch{}
     throw new Error(message);
   }
   if(!data?.success)throw new Error(data?.error||'Registration could not be submitted.');
   const email=form.email.trim().toLowerCase();
   // Registration must not fail because Supabase Auth email delivery is rate limited.
   // Identity verification is deliberately decoupled and can be completed later.
   setDone({...data,email,verification_pending:true});
 }catch(err){setError(err.message||'Registration could not be submitted.')}finally{setBusy(false)}}
 if(!ctx)return <Shell><Loading text="Loading GATIG registration..."/></Shell>;
 if(!institutionSlug)return <Shell><div className="max-w-3xl mx-auto px-5 py-16"><Title/><div className={`${card} p-5 mt-8`}><h2 className="text-xl font-black">Choose your institution</h2><p className="text-white/45 text-sm mt-1">Use your school's registration link or choose it below.</p><div className="mt-5 grid gap-2">{(ctx.institutions||[]).map(i=><button key={i.id} onClick={()=>nav(`/gatig/register/${i.registration_slug}`)} className="p-4 rounded-xl border border-white/10 hover:border-[#BFFE00]/40 text-left flex items-center justify-between"><span><b>{i.short_name||i.name}</b><span className="block text-xs text-white/40 mt-1">{i.name}</span></span><ChevronRight size={18}/></button>)}</div></div></div></Shell>;
 if(!selectedInstitution)return <Shell><div className="max-w-xl mx-auto px-5 py-24 text-center"><h1 className="text-3xl font-black">Institution link not found</h1><button onClick={()=>nav('/gatig/register')} className="mt-6 px-5 py-3 rounded-xl bg-[#BFFE00] text-black font-black">Choose institution</button></div></Shell>;
 if(done)return <Shell><div className="max-w-xl mx-auto px-5 py-24 text-center"><CheckCircle2 size={52} className="mx-auto text-[#BFFE00]"/><p className="text-[#BFFE00] text-xs font-black tracking-[.18em] mt-6">REGISTRATION RECEIVED</p><h1 className="text-3xl sm:text-4xl font-black mt-3">Registration successful</h1><p className="text-white/55 mt-4">Your GATIG registration under {done.institution_name} has been saved successfully for <b className="text-white">{done.email}</b>.</p><p className="text-white/35 text-sm mt-4">Email verification is separate from registration and will not block your GATIG record. You selected {done.sport_count} sport{done.sport_count===1?'':'s'}. Your school will verify the registration before final GATIG accreditation.</p></div></Shell>;
 if(!registrationOpen)return <Shell><div className="max-w-xl mx-auto px-5 py-24 text-center"><LockKeyhole size={48} className="mx-auto text-[#F6B73C]"/><p className="text-[#F6B73C] text-xs font-black tracking-[.18em] mt-6">GATIG 2026</p><h1 className="text-3xl font-black mt-3">Athlete registration is closed</h1><p className="text-white/45 mt-4">New athlete registrations are not being accepted right now. Existing registrations remain available to school and GATIG officials for verification.</p></div></Shell>;
 return <Shell><div className="max-w-4xl mx-auto px-4 sm:px-6 py-10"><Title/><div className={`${card} p-5 mt-7 flex items-center gap-4`}>{selectedInstitution.logo_url&&<img src={selectedInstitution.logo_url} className="h-14 w-14 object-contain rounded-xl bg-white p-1"/>}<div><p className="text-xs text-[#BFFE00] font-black">REGISTERING UNDER</p><h2 className="font-black text-xl">{selectedInstitution.name}</h2><p className="text-xs text-white/40 mt-1">Institution is locked to this registration link.</p></div></div>
 <form onSubmit={submit} className={`${card} p-5 sm:p-7 mt-4 space-y-7`}><section><h3 className="font-black text-lg">Student details</h3><div className="grid sm:grid-cols-2 gap-3 mt-4"><Input required label="Full name" value={form.full_name} onChange={v=>setForm({...form,full_name:v})}/><Input required type="email" label="Email" value={form.email} onChange={v=>setForm({...form,email:v})}/><Input required label="Matric number" value={form.matric_number} onChange={v=>setForm({...form,matric_number:v})}/><Input label="Phone" value={form.phone} onChange={v=>setForm({...form,phone:v})}/><Select required label="Gender" value={form.gender} onChange={v=>setForm({...form,gender:v})} options={[['','Select gender'],['male','Male'],['female','Female']]}/><Input type="date" label="Date of birth" value={form.date_of_birth} onChange={v=>setForm({...form,date_of_birth:v})}/><Input label="Faculty / School" value={form.faculty} onChange={v=>setForm({...form,faculty:v})}/><Input label="Department" value={form.department} onChange={v=>setForm({...form,department:v})}/><Input label="Level" value={form.level} onChange={v=>setForm({...form,level:v})}/></div></section>
 <section><div className="flex items-end justify-between gap-3"><div><h3 className="font-black text-lg">Sports</h3><p className="text-sm text-white/40 mt-1">Select every sport you will represent your institution in.</p></div><span className="text-sm text-[#BFFE00] font-bold">{sports.length} selected</span></div><div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-2 mt-4">{(ctx.sports||[]).map(s=>{const active=sports.includes(s.id);return <button type="button" key={s.id} onClick={()=>toggleSport(s.id)} className={`rounded-xl border p-4 text-left flex items-center justify-between ${active?'border-[#BFFE00]/50 bg-[#BFFE00]/10':'border-white/10 bg-black/20'}`}><span className="font-bold">{s.name}</span><span className={`h-5 w-5 rounded-full border flex items-center justify-center ${active?'bg-[#BFFE00] border-[#BFFE00] text-black':'border-white/20'}`}>{active&&<CheckCircle2 size={13}/>}</span></button>})}</div></section>
 <section><h3 className="font-black text-lg">Player photo <span className="text-[#BFFE00] font-black text-sm">*</span></h3><p className="text-sm text-white/40 mt-1">Required for registration and accreditation ID. JPEG, PNG or WebP. Maximum 2 MB.</p><label className="mt-4 border border-dashed border-white/15 rounded-xl p-4 flex items-center gap-4 cursor-pointer hover:border-[#BFFE00]/40">{photoPreview?<img src={photoPreview} className="h-16 w-16 rounded-xl object-cover"/>:<div className="h-16 w-16 rounded-xl bg-white/5 flex items-center justify-center"><ImagePlus className="text-white/35"/></div>}<div><p className="font-bold text-sm">{photo?.name||'Choose a photo'}</p><p className="text-xs text-white/35 mt-1">Required, max 2 MB</p></div><input type="file" required accept="image/jpeg,image/png,image/webp" onChange={choosePhoto} className="hidden"/></label></section>
 {error&&<div className="rounded-xl border border-red-400/20 bg-red-400/10 px-4 py-3 text-sm text-red-200">{error}</div>}
 <div className="rounded-xl bg-white/[.035] p-4 flex gap-3"><ShieldCheck className="text-[#BFFE00] shrink-0" size={20}/><p className="text-xs text-white/45">Submitting this form saves your GATIG athlete record first. SKOR Africa email verification is handled separately and will not block registration if email delivery is busy or rate limited.</p></div>
 <button disabled={!canSubmit||busy} className="w-full rounded-xl bg-[#BFFE00] disabled:opacity-40 text-[#07110D] py-4 font-black flex justify-center items-center gap-2">{busy?<Loader2 className="animate-spin" size={18}/>:<Upload size={18}/>} Submit GATIG registration</button></form></div></Shell>
}
function Title(){return <div><p className="text-[#BFFE00] text-xs font-black tracking-[.18em]">SKOR AFRICA × GATIG 2026</p><h1 className="text-3xl sm:text-5xl font-black mt-2">Athlete Registration</h1><p className="text-white/45 mt-3">One form. One athlete profile. Multiple sports.</p></div>}
function Shell({children}){return <div className="min-h-screen bg-[#0A0F0D] text-white">{children}</div>}
function Loading({text}){return <div className="min-h-[70vh] flex items-center justify-center gap-3 text-white/50"><Loader2 className="animate-spin"/>{text}</div>}
function Input({label,value,onChange,type='text',required=false}){return <label className="text-xs text-white/50"><span className="block mb-1.5">{label}{required&&' *'}</span><input required={required} type={type} value={value||''} onChange={e=>onChange(e.target.value)} className="w-full rounded-xl bg-black/20 border border-white/10 px-3 py-3 text-sm text-white outline-none focus:border-[#BFFE00]/50"/></label>}
function Select({label,value,onChange,options,required=false}){return <label className="text-xs text-white/50"><span className="block mb-1.5">{label}{required&&' *'}</span><select required={required} value={value||''} onChange={e=>onChange(e.target.value)} className="w-full rounded-xl bg-[#0E1512] border border-white/10 px-3 py-3 text-sm text-white outline-none">{options.map(([v,l])=><option key={v} value={v}>{l}</option>)}</select></label>}
