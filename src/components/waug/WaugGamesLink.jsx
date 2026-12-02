import React from 'react';
import {Link} from 'react-router-dom';
import {ArrowRight} from 'lucide-react';
import {useQuery} from '@tanstack/react-query';
import {waugService} from '@/services/waugService';
import {gamesState} from '@/lib/waugProduction';

export default function WaugGamesLink({regional=false}){
 const {data}=useQuery({queryKey:['waug-calendar-promo'],queryFn:()=>waugService.calendar(),staleTime:60000,refetchInterval:60000,refetchIntervalInBackground:false,retry:1});
 const edition={start_date:data?.games_start_date,end_date:data?.games_end_date,closing_date:data?.closing_date};
 return <section aria-label="WAUG 2026 Games" className={`mx-auto my-4 max-w-7xl rounded-2xl border p-5 sm:p-6 ${regional?'border-emerald-200 bg-emerald-50 text-[#07150D]':'border-[#BFFE00]/30 bg-[#101820] text-white'}`}>
  <div className="flex items-center justify-between gap-3">
   <p className={`text-xs font-bold sm:text-sm ${regional?'text-emerald-800':'text-[#BFFE00]'}`}>{regional?'FASU West African regional Games':gamesState(edition)}</p>
   <img src="/assets/waug2026/logo-128.webp" alt="WAUG 2026" width="40" height="40" className="h-10 w-10 shrink-0 rounded-lg bg-white p-1"/>
  </div>
  <div className="mt-4 grid grid-cols-[minmax(0,.9fr)_minmax(0,1.1fr)] items-start gap-4 sm:grid-cols-2 sm:gap-8">
   <h2 className="min-w-0 text-[clamp(1rem,5vw,1.5rem)] font-bold leading-tight sm:text-3xl"><span className="block whitespace-nowrap">WAUG 2026</span><span className="mt-1 block">at OAU</span></h2>
   <p className={`min-w-0 text-[13px] leading-5 sm:text-sm sm:leading-6 ${regional?'text-slate-600':'text-white/70'}`}>15th West African University Games. Ile-Ife, 2–12 October 2026.</p>
  </div>
  <Link to="/waug2026" className="mt-5 flex min-h-12 w-full items-center justify-center gap-3 rounded-xl bg-[#BFFE00] px-4 py-3 text-sm font-bold sm:mt-6 sm:w-fit sm:px-6 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-700" style={{color:'#071006'}}>Explore WAUG 2026<ArrowRight size={18}/></Link>
 </section>;
}
