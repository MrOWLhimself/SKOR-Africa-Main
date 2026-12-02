import React from 'react';
import {Link,useLocation,useNavigate} from 'react-router-dom';
import {Menu,X} from 'lucide-react';
const labels=['Overview','Sports','Schedule','Results','Medals','Athletes','States','Venues','News','Media'];
export default function Eko2026Shell({children}){
 const loc=useLocation(),navg=useNavigate(),[open,setOpen]=React.useState(false);
 const base=loc.pathname.startsWith('/competition/eko-2026')?'/competition/eko-2026':'/eko2026';
 const nav=labels.map((label,i)=>[label,i===0?base:`${base}/${label.toLowerCase()}`]);
 return <div className="min-h-screen bg-white text-slate-900">
  <div className="bg-[#294EA3] text-white"><div className="mx-auto flex max-w-7xl items-center justify-between px-4 py-2 text-[11px] font-black tracking-[.16em]"><span>SKOR AFRICA DEMONSTRATION ENVIRONMENT</span><span className="hidden sm:inline">NIG EKO 2026 • DIGITAL GAMES PROTOTYPE</span></div></div>
  <header className="sticky top-0 z-40 border-b bg-white/95 backdrop-blur"><div className="mx-auto flex max-w-7xl items-center gap-5 px-4 py-3"><Link to={base}><img src="/eko-2026-logo.webp" className="h-14 w-auto" alt="EKO 2026"/></Link><nav className="ml-auto hidden gap-1 xl:flex">{nav.map(([label,path])=><Link key={path} to={path} className={`rounded-full px-3 py-2 text-sm font-bold ${loc.pathname===path?'bg-[#294EA3] text-white':'text-slate-600 hover:bg-slate-100'}`}>{label}</Link>)}</nav><button onClick={()=>navg('/eko2026/command')} className="hidden rounded-full bg-[#101828] px-4 py-2 text-sm font-black text-white sm:block">LOC Command Centre</button><button className="ml-auto xl:hidden" onClick={()=>setOpen(v=>!v)}>{open?<X/>:<Menu/>}</button></div>{open&&<div className="border-t bg-white px-4 py-4 xl:hidden"><div className="grid grid-cols-2 gap-2">{nav.map(([label,path])=><Link onClick={()=>setOpen(false)} key={path} to={path} className="rounded-xl bg-slate-50 px-3 py-3 text-sm font-bold">{label}</Link>)}<Link to="/eko2026/command" className="col-span-2 rounded-xl bg-[#101828] px-3 py-3 text-center text-sm font-black text-white">LOC Command Centre</Link></div></div>}</header>
  {children}
  <footer className="mt-16 border-t bg-[#101828] text-white"><div className="mx-auto grid max-w-7xl gap-8 px-4 py-10 md:grid-cols-[1fr_auto]"><div><img src="/eko-2026-logo.webp" className="h-16 w-auto rounded bg-white p-1" alt="EKO 2026"/><p className="mt-4 max-w-xl text-sm leading-6 text-white/55">Demonstration environment showing how SKOR Africa can power an EKO 2026 digital Games ecosystem. Demo results, athlete records and operational figures are illustrative until official LOC data is supplied.</p></div><div className="self-end text-sm"><div className="font-black text-[#FFD719]">Technology powered by SKOR Africa</div><div className="mt-1 text-white/45">White-label multi-sport infrastructure</div></div></div></footer>
 </div>
}
