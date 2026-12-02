import React,{useState} from 'react';
import WaugFollowUpdates from './WaugFollowUpdates';
import {Link,useLocation} from 'react-router-dom';
import {Menu,X,ArrowUpRight} from 'lucide-react';
import {waugSections,label,WAUG_BASE} from '@/lib/waugProduction';
import {SectionIcon} from './WaugDataUI';
import './waug-premium.css';
export default function Waug2026Shell({children,game}){
 const loc=useLocation(),[open,setOpen]=useState(false);
 const admin=loc.pathname.includes('/admin');
 return <div className="waug-site min-h-screen">
 <a href="#waug-main" className="sr-only focus:not-sr-only focus:absolute focus:z-50 focus:bg-white focus:p-4">Skip to content</a>
 <div className="waug-topline"><div className="waug-container"><span>15th West African University Games · Ile-Ife, Nigeria</span><span>2–12 October 2026 · West Africa Time</span></div></div>
 <header className="waug-header"><div className="waug-container waug-header-main">
 <Link to="/waug" className="waug-brand" aria-label="WAUG home"><img src="/assets/waug2026/logo-128.webp" alt="" width="43" height="43"/><div><strong>WAUG<span className="text-[#6c8d00]">.</span></strong><small>WEST AFRICAN UNIVERSITY GAMES</small></div></Link>
 <div className="waug-header-actions"><Link to="/" className="waug-platform-link">SKOR Africa <ArrowUpRight size={13}/></Link><Link to="/waug2026/records" className="waug-predict-link">Explore the records <ArrowUpRight size={14}/></Link><button aria-label={open?'Close Games navigation':'Open Games navigation'} aria-expanded={open} aria-controls="waug-navigation" onClick={()=>setOpen(x=>!x)} className="waug-menu-toggle">{open?<X size={18}/>:<Menu size={18}/>}</button></div></div>
 <nav id="waug-navigation" aria-label="WAUG navigation" className={`waug-nav ${open?'waug-nav--open':''}`}><div className="waug-container waug-nav-inner">{waugSections.map(s=>{const to=s==='home'?'/waug':`${WAUG_BASE}/${s}`;const active=s==='home'?loc.pathname.replace(/\/$/,'').replace(/^\/competition\/waug-2026/,WAUG_BASE)===WAUG_BASE||loc.pathname==='/waug':loc.pathname.replace(/^\/competition\/waug-2026/,WAUG_BASE).startsWith(to);return <Link aria-current={active?'page':undefined} key={s} to={to} onClick={()=>setOpen(false)}><SectionIcon section={s} size={14}/>{s==='home'?'Overview':s==='medals'?'Medals':s==='institutions'?'Universities':s==='records'?'Record book':label(s)}</Link>;})}</div></nav></header>
 {!admin&&<div className="waug-update-bar"><WaugFollowUpdates gameId={game?.id}/></div>}
 <div className={admin?'waug-admin':'waug-public'}>{children}</div>
 <footer className="waug-footer"><div className="waug-container waug-footer-inner"><div><p className="waug-eyebrow text-[#bffe00]">SKOR Africa · WAUG</p><h2 className="mt-4">The Games remembered.<br/><span>The sporting memory forever.</span></h2><p>Results, athletes, universities and records from West African university sport. WAUG retains authority over official Games information.</p>{game?.partner_attribution&&<p>{game.partner_attribution}</p>}</div><div className="waug-footer-links">{[['results','Results centre'],['medals','Medal standings'],['athletes','Athlete directory'],['institutions','University directory'],['records','WAUG record book'],['sports','All sports'],['schedule','Competition schedule'],['about','About the Games']].map(([path,title])=><Link key={path} to={`${WAUG_BASE}/${path}`}>{title}</Link>)}{<a href="https://waugsports.org/" target="_blank" rel="noreferrer">Official WAUG website ↗</a>}</div></div><div className="waug-container waug-footer-bottom"><span>Obafemi Awolowo University · Ile-Ife, Nigeria · All event times WAT</span><Link to="/waug2026/admin">Games operations sign in ↗</Link></div></footer>
 </div>;
}
