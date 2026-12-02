import React,{useEffect,useMemo,useState} from 'react';
import {useParams} from 'react-router-dom';
import {supabase} from '@/lib/supabase';
import {qrUrl} from '@/lib/gatig';
import {BadgeCheck,ShieldAlert,MapPin,Trophy,GraduationCap,IdCard,RefreshCw} from 'lucide-react';

const statusTone={active:'text-[#BFFE00] border-[#BFFE00]/30 bg-[#BFFE00]/8',suspended:'text-amber-300 border-amber-300/30 bg-amber-300/8',revoked:'text-red-300 border-red-300/30 bg-red-300/8'};

export default function GatigAccreditationVerify(){
  const {code}=useParams();
  const [data,setData]=useState(null),[loading,setLoading]=useState(true),[error,setError]=useState('');
  useEffect(()=>{let live=true;(async()=>{setLoading(true);setError('');const{data:profile,error:e}=await supabase.rpc('gatig_public_accreditation_profile',{p_code:code});if(!live)return;if(e)setError(e.message);setData(profile||null);setLoading(false)})();return()=>{live=false}},[code]);
  const verifyUrl=useMemo(()=>typeof window==='undefined'?'':window.location.href,[code]);
  if(loading)return <Shell><div className="py-16 text-center"><RefreshCw className="mx-auto animate-spin text-[#BFFE00]"/><p className="mt-4 text-sm text-white/55">Verifying GATIG accreditation...</p></div></Shell>;
  if(error||!data)return <Shell><div className="py-12 text-center"><ShieldAlert size={50} className="mx-auto text-red-400"/><h1 className="mt-5 text-2xl font-black">Invalid accreditation</h1><p className="mt-2 text-sm text-white/45">This GATIG 2026 ID could not be verified.</p></div></Shell>;
  const sports=Array.isArray(data.sports)?data.sports:[];
  const status=String(data.status||'').toLowerCase();
  const tone=statusTone[status]||'text-white/70 border-white/15 bg-white/5';
  return <div className="min-h-screen bg-[#030704] text-white px-4 py-6 sm:py-10">
    <div className="mx-auto w-full max-w-[620px]">
      <div className="overflow-hidden rounded-[34px] border border-white/15 bg-[#0a100c] shadow-2xl shadow-black/50">
        <div className="relative p-5 sm:p-8">
          <div className="pointer-events-none absolute inset-0 opacity-40" style={{background:'radial-gradient(circle at 20% 12%, rgba(191,254,0,.12), transparent 26%), linear-gradient(135deg, transparent 0 56%, rgba(191,254,0,.04) 56% 57%, transparent 57%)'}}/>
          <div className="relative">
            <div className="flex items-start justify-between gap-4">
              <div><p className="text-[11px] font-black tracking-[.28em] text-[#BFFE00]">SKOR AFRICA</p><p className="mt-1 text-[10px] font-bold tracking-[.36em] text-white/45">GATIG 2026</p></div>
              {data.institution_logo_url?<img src={data.institution_logo_url} alt="Institution logo" className="h-14 w-14 rounded-xl bg-white object-contain p-1.5"/>:<BadgeCheck size={46} className="text-[#BFFE00]"/>}
            </div>
            <div className="mt-8 flex items-center gap-3"><div className="h-px flex-1 bg-[#BFFE00]/35"/><p className="text-center text-[11px] sm:text-xs font-black tracking-[.18em] text-[#BFFE00]">VERIFIED GATIG 2026 ID</p><div className="h-px flex-1 bg-[#BFFE00]/35"/></div>

            <div className="mt-6 grid grid-cols-[1fr_92px] gap-4 sm:grid-cols-[1fr_120px]">
              <div className="overflow-hidden rounded-[28px] border-2 border-[#BFFE00]/90 bg-black/30 aspect-[4/5]">
                {data.photo_url?<img src={data.photo_url} alt={data.full_name} className="h-full w-full object-cover"/>:<div className="flex h-full items-center justify-center text-center text-sm text-white/35">No athlete photo</div>}
              </div>
              <div className="flex flex-col justify-end gap-3">
                <div className="rounded-2xl border border-[#BFFE00]/35 bg-white p-1.5"><img src={qrUrl(verifyUrl,320)} alt="Scan to verify" className="w-full rounded-xl"/></div>
                <p className="text-center text-[9px] font-black tracking-[.12em] text-[#BFFE00]">SCAN TO VERIFY</p>
              </div>
            </div>

            <div className="mt-6">
              <h1 className="text-3xl sm:text-4xl font-black uppercase leading-[1.03] tracking-tight">{data.full_name}</h1>
              <div className="mt-3 inline-flex items-center gap-2 text-sm font-black uppercase text-[#BFFE00]"><BadgeCheck size={17}/>{data.role_label||'Athlete'}</div>
            </div>

            <div className="mt-7 flex items-center gap-4 border-y border-white/10 py-5">
              {data.institution_logo_url&&<img src={data.institution_logo_url} alt="" className="h-14 w-14 shrink-0 rounded-full bg-white object-contain p-1"/>}
              <div className="min-w-0"><p className="font-black leading-tight">{data.institution_name}</p>{(data.institution_city||data.institution_state)&&<p className="mt-1 flex items-center gap-1 text-xs text-white/40"><MapPin size={12}/>{[data.institution_city,data.institution_state].filter(Boolean).join(', ')}</p>}</div>
            </div>

            <div className="mt-5 grid gap-3 sm:grid-cols-2">
              <Info icon={IdCard} label="Accreditation ID" value={data.accreditation_code}/>
              <Info icon={GraduationCap} label="Role" value={data.role_label||'Athlete'}/>
              {sports.length>0&&<Info icon={Trophy} label={sports.length>1?'Sports / events':'Sport / event'} value={sports.map(s=>[s.name,s.event_category||s.weight_class].filter(Boolean).join(' · ')).join(', ')}/>} 
              <div className="rounded-2xl border border-white/10 bg-black/20 p-4"><p className="text-[10px] font-bold uppercase tracking-[.15em] text-white/35">Status</p><div className={`mt-2 inline-flex rounded-full border px-4 py-2 text-xs font-black uppercase ${tone}`}>{status||'unknown'}</div></div>
            </div>

            {(data.department||data.faculty||data.level)&&<div className="mt-3 rounded-2xl border border-white/10 bg-black/20 p-4"><p className="text-[10px] font-bold uppercase tracking-[.15em] text-white/35">Academic profile</p><p className="mt-2 text-sm font-bold">{[data.department,data.faculty,data.level&&`${data.level} Level`].filter(Boolean).join(' · ')}</p></div>}

            <div className="mt-8 text-center"><p className="text-[10px] uppercase tracking-[.32em] text-white/25">Powered by SKOR Africa</p></div>
          </div>
        </div>
        <div className="h-2 bg-[#BFFE00]"/>
      </div>
      <p className="mx-auto mt-4 max-w-lg text-center text-[11px] leading-relaxed text-white/30">This public verification profile intentionally excludes private contact, matriculation and administrative information.</p>
    </div>
  </div>
}

function Info({icon:Icon,label,value}){return <div className="rounded-2xl border border-white/10 bg-black/20 p-4"><div className="flex items-center gap-2 text-white/35"><Icon size={14}/><p className="text-[10px] font-bold uppercase tracking-[.15em]">{label}</p></div><p className="mt-2 break-words text-sm font-black">{value||'-'}</p></div>}
function Shell({children}){return <div className="min-h-screen bg-[#030704] px-4 py-8 text-white"><div className="mx-auto max-w-md rounded-3xl border border-white/10 bg-[#0a100c] p-8">{children}<p className="mt-10 text-center text-[10px] uppercase tracking-[.2em] text-white/25">Powered by SKOR Africa</p></div></div>}
