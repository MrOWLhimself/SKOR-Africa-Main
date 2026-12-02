import { publicImageUrl } from '@/lib/publicImageUrl';
import React,{useState} from 'react';
import {Link} from 'react-router-dom';
import {ArrowUpRight, Activity, CircleDot, Waves, Timer, Swords, Feather, Dices, Trophy, Flag, Users, Globe2, LayoutGrid, CalendarDays, Radio, Newspaper, BookOpen} from 'lucide-react';
import {WAUG_BASE, label} from '@/lib/waugProduction';

export const sectionCopy={
 schedule:['The programme','Find your next event','Explore the competition schedule by sport, university, category and venue. All times are West Africa Time.'],
 results:['The scoreboard','Every result. Every performance.','Scores, podiums and verified performances from across the Games.'],
 live:['Happening now','Inside the action','Follow the events currently marked live. Scores refresh automatically.'],
 sports:['The disciplines','One Games. Many arenas.','Explore each sport, its competition draw, results and athletes.'],
 medals:['The honours','The race for gold','Explore official medal standings, university shares and the story behind every award.'],
 institutions:['The universities','Pride in every performance','Explore university profiles, sporting entries, results and honours.'],
 athletes:['The competitors','Meet the Games','Discover the athletes representing their universities across West Africa.'],
 records:['The WAUG record book','The Games end. Their achievements live on.','Behind every mark is an athlete who trained for this moment. Preserve their name, their university and the performance they gave at WAUG 2026.'],
 news:['The newsroom','Stories from the Games','Reports and coverage connecting the scores to the people behind them.'],
 about:['The edition','West Africa, together','The 15th West African University Games at Obafemi Awolowo University, Ile-Ife.'],
};
const icons={home:LayoutGrid,schedule:CalendarDays,results:Flag,live:Radio,sports:Activity,medals:Trophy,institutions:Globe2,athletes:Users,records:BookOpen,news:Newspaper};
export function SectionIcon({section,size=18}){const Icon=icons[section]||Activity;return <Icon size={size} aria-hidden="true"/>;}
export function SportIcon({slug,size=24}){const Icon=/swim/.test(slug||'')?Waves:/athlet/.test(slug||'')?Timer:/judo|taekwondo/.test(slug||'')?Swords:/badminton/.test(slug||'')?Feather:/scrabble|chess|esport/.test(slug||'')?Dices:CircleDot;return <Icon size={size} strokeWidth={1.5} aria-hidden="true"/>;}
export function Initials({name='',image,size='normal'}){const initials=name.trim().split(/\s+/).filter(Boolean).slice(0,2).map(w=>w[0]).join('').toUpperCase();return <span className={`waug-avatar waug-avatar--${size}`} aria-hidden="true">{initials||'WA'}{publicImageUrl(image)&&<img src={publicImageUrl(image)} alt="" loading="lazy" onError={e=>{e.currentTarget.style.display='none';}}/>}</span>;}
export function StatStrip({items=[],dark=false}){return <dl className={`waug-stat-strip ${dark?'waug-stat-strip--dark':''}`}>{items.filter(i=>i.value!=null).map(i=><div key={i.label}><dt>{i.label}</dt><dd>{typeof i.value==='number'?i.value.toLocaleString():i.value}</dd>{i.detail&&<span>{i.detail}</span>}</div>)}</dl>;}
export function PageHeading({section,title,detail,total}){const copy=sectionCopy[section]||['The Games',title,''];return <header className={`waug-page-heading ${section==='records'&&!detail?'waug-page-heading--records':''}`}><div className="waug-breadcrumb"><Link to={WAUG_BASE}>WAUG 2026</Link><span>/</span>{detail?<><Link to={`${WAUG_BASE}/${section}`}>{label(section)}</Link><span>/</span><span>{title}</span></>:<span>{label(section)}</span>}</div><div className="waug-heading-row"><div><p className="waug-eyebrow"><SectionIcon section={section} size={14}/>{copy[0]}</p><h1>{detail?title:copy[1]}</h1><p className="waug-deck">{detail?`WAUG 2026 · ${section==='events'?'Match and event report':section==='athletes'?'Athlete profile':section==='institutions'?'University profile':'Sport centre'}`:copy[2]}</p></div>{!detail&&total>0&&<div className="waug-page-count"><strong>{total.toLocaleString()}</strong><span>{section==='athletes'?'athlete profiles':section==='institutions'?'university profiles':section==='results'?'results':section==='records'?'entries':'entries'}</span></div>}</div>{section==='records'&&!detail&&<div className="waug-record-hero-footer"><p>Every achievement deserves to be remembered.</p><Link to={`${WAUG_BASE}/results`}>Explore the results <ArrowUpRight size={16}/></Link></div>}</header>;}
export function SportGrid({rows=[]}){return <div className="waug-sport-grid">{rows.map((s,i)=><Link key={s.id||s.slug} to={`${WAUG_BASE}/sports/${s.slug}`} className="waug-sport-tile"><span className="waug-tile-number">{String(i+1).padStart(2,'0')}</span><SportIcon slug={s.slug} size={32}/><h3>{s.name}</h3><p>{s.events!=null?`${s.events} events`:'Programme & results'}</p><ArrowUpRight size={20} className="waug-tile-arrow"/></Link>)}</div>;}
export function JumpNav({items}){return <nav aria-label="On this page" className="waug-jump-nav">{items.map(([id,title])=><a key={id} href={`#${id}`}>{title}</a>)}</nav>;}
export function SectionLabel({title,to,description}){return <div className="waug-section-label"><div><h2>{title}</h2>{description&&<p>{description}</p>}</div>{to&&<Link to={to}>Explore <ArrowUpRight size={16}/><span className="sr-only">{title}</span></Link>}</div>;}
export function EditorialLink({to,eyebrow,title,copy}){return <Link className="waug-editorial-link" to={to}><p className="waug-eyebrow">{eyebrow}</p><h3>{title}</h3><p>{copy}</p><ArrowUpRight size={28}/></Link>;}
export function SharePage({title}){
 const [state,setState]=useState('');
 const share=async()=>{try{const url=window.location.href;if(navigator.share){await navigator.share({title:`${title} · WAUG 2026`,url});setState('Shared');}else if(navigator.clipboard?.writeText){await navigator.clipboard.writeText(url);setState('Link copied');}else{setState('Copy this page address from your browser to share it.');}}catch(error){if(error.name!=='AbortError')setState('Unable to share. Copy this page address from your browser.');}};
 return <div className="waug-share"><button onClick={share}>Share this page <ArrowUpRight size={13}/></button><span role="status">{state}</span></div>;
}
