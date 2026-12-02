import React, { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Camera, CheckCircle2, Search, Send } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { supabase } from '@/lib/supabase';

const fileToDataUrl = file => new Promise((resolve,reject)=>{const r=new FileReader();r.onload=()=>resolve(r.result);r.onerror=reject;r.readAsDataURL(file)});

export default function GatigAthleteSelfService(){
  const [params] = useSearchParams();
  const [email,setEmail] = useState(params.get('email') || '');
  const [profile,setProfile] = useState(null);
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState('');
  const [message,setMessage] = useState('');
  const [file,setFile] = useState(null);
  const canUpload = useMemo(()=>profile && !profile.has_photo,[profile]);

  const call = async body => {
    const { data, error: fnError } = await supabase.functions.invoke('gatig-notify',{ body });
    if(fnError){
      let detail = fnError.message || 'Request failed.';
      try{ const ctx = await fnError.context?.json(); if(ctx?.error) detail = ctx.error; }catch{}
      throw new Error(detail);
    }
    if(!data?.success) throw new Error(data?.error || 'Request failed.');
    return data;
  };

  const lookup = async e => {
    e?.preventDefault(); setBusy(true); setError(''); setMessage(''); setProfile(null);
    try{ const data=await call({action:'athlete_lookup',email:email.trim()}); setProfile(data.profile); }
    catch(err){setError(err.message)} finally{setBusy(false)}
  };

  const upload = async () => {
    if(!file) return setError('Choose your passport/profile picture first.');
    if(file.size > 2*1024*1024) return setError('Photo must not exceed 2 MB.');
    if(!['image/jpeg','image/png','image/webp'].includes(file.type)) return setError('Use a JPEG, PNG or WebP image.');
    setBusy(true); setError(''); setMessage('');
    try{
      const photo_data_url = await fileToDataUrl(file);
      const data=await call({action:'athlete_photo_upload',email:email.trim(),photo_data_url});
      setProfile(data.profile); setMessage(data.message || 'Photo uploaded successfully.'); setFile(null);
    }catch(err){setError(err.message)} finally{setBusy(false)}
  };

  return <div className="min-h-screen bg-[#07110D] text-white">
    <main className="max-w-2xl mx-auto px-4 py-10 sm:py-16">
      <div className="mb-8"><p className="text-[#BFFE00] text-xs font-black tracking-[.18em] uppercase">GATIG 2026 student service</p><h1 className="mt-2 text-3xl sm:text-4xl font-black">Find your registration</h1><p className="mt-3 text-white/65">Enter the same email you used when registering for GATIG. If your photo is missing, you can add it here and your accreditation ID will be issued automatically.</p></div>

      <form onSubmit={lookup} className="rounded-2xl border border-white/10 bg-white/[.04] p-4 sm:p-5">
        <label className="text-sm font-bold">Registration email</label>
        <div className="mt-2 flex gap-2"><Input type="email" required value={email} onChange={e=>setEmail(e.target.value)} placeholder="student@email.com" className="h-12 bg-black/20 border-white/15 text-white"/><Button disabled={busy} className="h-12 bg-[#BFFE00] text-[#07110D] hover:bg-[#d4ff4f] font-black"><Search size={17} className="mr-2"/>{busy?'Checking...':'Find profile'}</Button></div>
      </form>

      {error && <div className="mt-4 rounded-xl border border-red-400/25 bg-red-400/10 p-3 text-sm text-red-100">{error}</div>}
      {message && <div className="mt-4 rounded-xl border border-[#BFFE00]/30 bg-[#BFFE00]/10 p-3 text-sm text-[#eaffb0]">{message}</div>}

      {profile && <section className="mt-6 rounded-2xl border border-white/10 bg-white/[.04] overflow-hidden">
        <div className="p-5 flex gap-4 items-center border-b border-white/10">
          {profile.photo_url ? <img src={profile.photo_url} alt="Student" className="h-20 w-20 rounded-xl object-cover border border-white/10"/> : <div className="h-20 w-20 rounded-xl bg-white/5 border border-white/10 grid place-items-center"><Camera className="text-white/35"/></div>}
          <div className="min-w-0"><h2 className="text-xl font-black truncate">{profile.full_name}</h2><p className="text-white/60 text-sm">{profile.institution_name}</p><p className="text-white/45 text-xs mt-1">Matric: {profile.matric_number}</p></div>
        </div>
        <div className="p-5 grid sm:grid-cols-2 gap-3 text-sm">
          <div className="rounded-xl bg-black/20 p-3"><p className="text-white/45 text-xs">Sports</p><p className="font-bold mt-1">{profile.sports?.join(', ') || 'Not listed'}</p></div>
          <div className="rounded-xl bg-black/20 p-3"><p className="text-white/45 text-xs">Status</p><p className="font-bold mt-1">{profile.id_issued ? 'Accreditation ID issued' : profile.accredited ? 'Accredited' : profile.verified ? 'Verified' : 'Registered'}</p></div>
        </div>

        {profile.id_issued && <div className="mx-5 mb-5 rounded-xl border border-[#BFFE00]/25 bg-[#BFFE00]/10 p-4"><div className="flex items-center gap-2 text-[#BFFE00] font-black"><CheckCircle2 size={18}/> GATIG ID ready</div><p className="mt-2 text-2xl font-black tracking-wide">{profile.accreditation_code}</p><p className="mt-1 text-xs text-white/55">Your accreditation record is active.</p></div>}

        {canUpload && <div className="mx-5 mb-5 rounded-xl border border-[#F6B73C]/30 bg-[#F6B73C]/10 p-4"><p className="font-black">Your photo is missing</p><p className="mt-1 text-sm text-white/65">Upload a clear passport/profile picture. JPEG, PNG or WebP, maximum 2 MB.</p><input className="mt-4 block w-full text-sm" type="file" accept="image/jpeg,image/png,image/webp" onChange={e=>setFile(e.target.files?.[0]||null)}/><Button onClick={upload} disabled={busy||!file} className="mt-4 bg-[#F6B73C] text-[#07110D] hover:bg-[#ffc65b] font-black"><Camera size={17} className="mr-2"/>{busy?'Uploading...':'Upload photo and issue ID'}</Button></div>}

        {profile.telegram_url && <div className="mx-5 mb-5 rounded-xl border border-[#4AA3FF]/25 bg-[#4AA3FF]/10 p-4 flex flex-col sm:flex-row gap-3 sm:items-center sm:justify-between"><div><p className="font-black">Get GATIG updates on Telegram</p><p className="mt-1 text-sm text-white/60">Receive schedules, results, medal updates and Games announcements.</p></div><Button onClick={()=>window.open(profile.telegram_url,'_blank')} className="bg-[#4AA3FF] hover:bg-[#68b4ff] text-white font-black"><Send size={17} className="mr-2"/>Connect Telegram</Button></div>}
      </section>}
    </main>
  </div>;
}
