import React from 'react';
import {Link,useLocation,Navigate} from 'react-router-dom';
import FasuPhaseOneShell from '@/components/fasu/FasuPhaseOneShell';
import FasuPhaseThreeAdmin from '@/pages/FasuPhaseThreeAdmin';
import FasuDataGovernance from '@/pages/FasuDataGovernance';
import {FasuDataProvider,FasuAthleteProduction,FasuCairoProduction,FasuGamesProduction,FasuLiveEventProduction,FasuMedalsProduction,FasuSportProduction,FasuUniversityProduction,FasuProfilesProduction,FasuResultsProduction} from '@/pages/FasuProductionPublic';
import {FASU_ZONES} from '@/lib/fasuPhaseOneData';
import {usePageMeta} from '@/hooks/usePageMeta';
function Federation(){return <main><section className="bg-[#07150D] text-white"><div className="mx-auto max-w-7xl px-4 py-14 sm:px-6"><div className="text-xs font-bold uppercase tracking-[.2em] text-[#72E39C]">About FASU</div><h1 className="mt-5 max-w-4xl text-4xl font-black tracking-tight sm:text-6xl">University sport across Africa.</h1><p className="mt-5 max-w-2xl text-base leading-7 text-white/65">The Federation of Africa University Sports brings university athletes together on a continental stage. Explore the Games, participating institutions and performances through this FASU sports portal.</p><Link to="/fasu/cairo-2026/results" className="mt-7 inline-flex min-h-11 items-center rounded-full bg-[#42E17C] px-5 text-sm font-bold text-[#07150D]">Explore Cairo 2026</Link></div></section><section className="mx-auto max-w-7xl px-4 py-12 sm:px-6"><h2 className="text-3xl font-black">Regional zones</h2><div className="mt-7 grid gap-4 sm:grid-cols-2">{FASU_ZONES.map(z=>{const Zone=z.href?Link:'div';return <Zone to={z.href} key={z.key} className="rounded-2xl border bg-white p-6"><div className="text-xs font-bold text-emerald-700">{z.short}</div><h3 className="mt-2 text-lg font-bold">{z.name}</h3><p className="mt-4 text-sm leading-7 text-slate-500">{z.members.join(' · ')}</p>{z.href&&<span className="mt-4 inline-flex min-h-11 items-center text-sm font-bold text-emerald-800">Explore West African university sport</span>}</Zone>;})}</div></section></main>;}
export default function FasuPhaseOne(){
 const p=useLocation().pathname.replace(/\/$/,'')||'/fasu';
 const admin=p.startsWith('/fasu/admin')||p==='/fasu/operations'||p.startsWith('/fasu/manager');
 usePageMeta({title:admin?'FASU operations | SKOR Africa':'FASU Games | Cairo 2026 results, athletes and medals',description:'Explore FASU Games results, medal tables, athletes, universities and the Cairo 2026 programme.',url:'https://skor.africa'+p});
 let body;
 if(p==='/fasu'||p==='/fasu/cairo-2026')body=<FasuCairoProduction/>;
 else if(p==='/fasu/federation'||p==='/fasu/organisation')body=<Federation/>;
 else if(p==='/fasu/cairo-2026/games')body=<FasuGamesProduction/>;
 else if(p==='/fasu/cairo-2026/results')body=<FasuResultsProduction/>;
 else if(p.startsWith('/fasu/cairo-2026/live/'))body=<FasuLiveEventProduction eventRef={p.split('/').pop()}/>;
 else if(p.startsWith('/fasu/cairo-2026/sports/'))body=<FasuSportProduction sportKey={p.split('/').pop()}/>;
 else if(p.startsWith('/fasu/athletes/'))body=<FasuAthleteProduction/>;
 else if(p==='/fasu/universities'||p.startsWith('/fasu/universities/'))body=<FasuUniversityProduction/>;
 else if(p==='/fasu/profiles')body=<FasuProfilesProduction/>;
 else if(p==='/fasu/medals-records')body=<FasuMedalsProduction/>;
 else if(p==='/fasu/scope')body=<Navigate to="/fasu" replace/>;
 else if(p==='/fasu/manager/data-governance')body=<FasuDataGovernance/>;
 else if(admin)body=<FasuPhaseThreeAdmin/>;
 else body=<main className="mx-auto max-w-7xl px-4 py-16"><h1 className="text-3xl font-black">Page unavailable</h1><Link to="/fasu" className="mt-5 inline-block text-emerald-700">Return to FASU</Link></main>;
 return <FasuPhaseOneShell>{admin?body:<FasuDataProvider>{body}</FasuDataProvider>}</FasuPhaseOneShell>;
}
