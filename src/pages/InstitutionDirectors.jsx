import React from 'react';
import { Link, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, Phone, Mail, UserRound } from 'lucide-react';
import { publicInstitutionDirectorDirectory } from '@/lib/institutionV1';

export default function InstitutionDirectors(){
 const { institutionSlug }=useParams();
 const {data, isLoading, error}=useQuery({queryKey:['institution-directors',institutionSlug],queryFn:()=>publicInstitutionDirectorDirectory(institutionSlug)});
 if(isLoading)return <main className="min-h-screen bg-[#09100C] text-white p-8">Loading sports leadership...</main>;
 if(error)return <main className="min-h-screen bg-[#09100C] text-red-200 p-8">{error.message}</main>;
 const inst=data?.institution||{}; const directors=data?.directors||[];
 return <main className="min-h-screen bg-[#09100C] text-white"><div className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
  <Link to={`/${institutionSlug}`} className="inline-flex items-center gap-2 text-sm text-white/55"><ArrowLeft size={16}/> {inst.short_name||'Institution'} Sports</Link>
  <div className="mt-8"><p className="text-xs font-black tracking-[.18em] text-[#BFFE00]">SPORTS LEADERSHIP DIRECTORY</p><h1 className="mt-2 text-4xl font-black">Current sports directors</h1><p className="mt-2 max-w-2xl text-white/50">Verified offices, current appointments and permanent leadership history on SKOR Africa.</p></div>
  <div className="mt-8 grid gap-4 md:grid-cols-2 xl:grid-cols-3">{directors.map(d=><article key={d.office_id} className="rounded-2xl border border-white/10 bg-white/[.035] p-5">
   <div className="flex gap-4"><div className="grid h-16 w-16 shrink-0 place-items-center overflow-hidden rounded-2xl bg-white/10">{d.photo_url?<img src={d.photo_url} alt="" className="h-full w-full object-cover"/>:<UserRound className="text-white/35"/>}</div><div className="min-w-0"><p className="text-[10px] font-black uppercase tracking-widest text-[#BFFE00]">{d.scope_type}</p><h2 className="mt-1 font-black">{d.display_name||'Appointment pending'}</h2><p className="mt-1 text-xs text-white/45">{d.office_title}</p><p className="text-xs text-white/35">{d.unit_name||inst.short_name}</p></div></div>
   {d.academic_session&&<p className="mt-4 text-xs text-white/45">{d.academic_session}</p>}
   <div className="mt-4 flex flex-wrap gap-2">{d.director_slug&&<Link to={`/${institutionSlug}/directors/${d.director_slug}`} className="rounded-full bg-[#BFFE00] px-4 py-2 text-xs font-black text-[#09100C]">View profile</Link>}{d.show_phone&&d.office_phone&&<a href={`tel:${d.office_phone}`} className="rounded-full border border-white/10 p-2"><Phone size={14}/></a>}{d.show_email&&d.public_email&&<a href={`mailto:${d.public_email}`} className="rounded-full border border-white/10 p-2"><Mail size={14}/></a>}</div>
  </article>)}</div>
 </div></main>
}
