import React,{useEffect,useState}from"react";
import{Link,useNavigate}from"react-router-dom";
import{useQuery}from"@tanstack/react-query";
import{Activity,ArrowRight,ChevronRight,Home,Newspaper,Radio,Search,Shield,Target,Trophy,Users}from"lucide-react";
import{skor}from"@/api/skorClient";
import{listCompetitionRegistry}from"@/lib/competitionRegistry";
import{clubDiscovery}from"@/lib/clubGovernanceV38";
import{usePageMeta}from"@/hooks/usePageMeta";

const safe=(p,f=[])=>p.catch(()=>f);
function TgIcon({Icon}){return <div className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-[#BFFE00]/10 text-[#BFFE00]"><Icon className="h-5 w-5"/></div>}
export default function TelegramMiniAppV41(){
 const nav=useNavigate(),[tg,setTg]=useState(null);
 usePageMeta({title:"SKOR Africa Telegram",description:"Live African sports data, competitions, clubs, athletes, trials and news inside Telegram.",url:"https://skor.africa/telegram-app",robots:"noindex,nofollow"});
 useEffect(()=>{const w=window.Telegram?.WebApp;if(!w)return;setTg(w);try{w.ready();w.expand();w.setHeaderColor?.("#080d0a");w.setBackgroundColor?.("#080d0a")}catch(error){console.warn('[SKOR recovery] src/pages/TelegramMiniAppV41.jsx', error)}},[]);
 const{data:competitions=[]}=useQuery({queryKey:["tg-competitions-v41"],queryFn:()=>listCompetitionRegistry().catch(()=>[])});
 const{data:live=[]}=useQuery({queryKey:["tg-live-v41"],queryFn:()=>safe(skor.entities.Match.filter({status:"Live"},"-updated_at",12),[])});
 const{data:trials=[]}=useQuery({queryKey:["tg-trials-v41"],queryFn:()=>clubDiscovery.trials().catch(()=>[])});
 const{data:news=[]}=useQuery({queryKey:["tg-news-v41"],queryFn:()=>safe(skor.entities.BlogPost.filter({status:"published"},"-published_at",6),[])});
 const firstName=tg?.initDataUnsafe?.user?.first_name||"";
 const featured=competitions.slice(0,5);
 const shortcuts=[["Discover","/discover",Trophy],["Clubs","/clubs",Shield],["Athletes","/players",Users],["Trials","/trials",Target],["News","/newsroom",Newspaper],["Search","/search",Search]];
 return <div className="min-h-screen bg-[#080d0a] text-white">
  <main className="mx-auto min-h-screen max-w-xl pb-24">
   <header className="sticky top-0 z-30 border-b border-white/8 bg-[#080d0a]/95 px-4 py-4 backdrop-blur-xl">
    <div className="flex items-center justify-between"><div><p className="text-[10px] font-black tracking-[.18em] text-[#BFFE00]">SKOR AFRICA</p><h1 className="text-xl font-black">{firstName?`Hi ${firstName}`:"Sports, live in Telegram"}</h1></div><Link to="/search" className="grid h-10 w-10 place-items-center rounded-full bg-white/5"><Search className="h-4 w-4"/></Link></div>
   </header>
   <section className="px-4 pt-5">
    <div className="overflow-hidden rounded-[1.7rem] border border-[#BFFE00]/20 bg-gradient-to-br from-[#BFFE00]/15 via-white/[.04] to-white/[.02] p-5">
     <div className="flex items-start justify-between gap-4"><div><div className="inline-flex items-center gap-2 rounded-full bg-red-500/10 px-3 py-1 text-[10px] font-black text-red-300"><Radio className="h-3 w-3"/> LIVE CENTRE</div><h2 className="mt-3 text-3xl font-black tracking-[-.04em]">{live.length?`${live.length} live match${live.length===1?"":"es"}`:"No live matches"}</h2><p className="mt-2 text-sm leading-6 text-white/45">{live.length?"Follow scores and open the full match centre without leaving Telegram.":"Upcoming fixtures and competition pages are still available below."}</p></div><Activity className="h-8 w-8 text-[#BFFE00]"/></div>
     <Link to="/match-centre" className="mt-5 flex items-center justify-between rounded-xl bg-[#BFFE00] px-4 py-3 text-sm font-black text-black"><span>Open live match centre</span><ArrowRight className="h-4 w-4"/></Link>
    </div>
   </section>
   {live.length>0&&<section className="mt-6 px-4"><div className="mb-3 flex items-center justify-between"><h2 className="font-black">Live now</h2><Link to="/match-centre" className="text-xs text-[#BFFE00]">View all</Link></div><div className="space-y-2">{live.slice(0,4).map(m=><Link key={m.id} to={`/match-centre?match=${m.id}`} className="block rounded-2xl border border-white/8 bg-white/[.035] p-4"><div className="flex items-center justify-between gap-3"><div className="min-w-0 flex-1"><p className="truncate text-sm font-bold">{m.home_team_name||"Home"}</p><p className="mt-2 truncate text-sm font-bold">{m.away_team_name||"Away"}</p></div><div className="text-right"><p className="text-xl font-black">{m.home_score??0}</p><p className="mt-1 text-xl font-black">{m.away_score??0}</p></div><span className="rounded-full bg-red-500/10 px-2 py-1 text-[9px] font-black text-red-300">LIVE</span></div></Link>)}</div></section>}
   <section className="mt-7 px-4"><h2 className="mb-3 font-black">Explore SKOR</h2><div className="grid grid-cols-3 gap-2">{shortcuts.map(([label,path,Icon])=><Link key={path} to={path} className="flex min-h-24 flex-col justify-between rounded-2xl border border-white/8 bg-white/[.035] p-3"><TgIcon Icon={Icon}/><span className="mt-3 text-xs font-black">{label}</span></Link>)}</div></section>
   <section className="mt-7 px-4"><div className="mb-3 flex items-center justify-between"><div><p className="text-[10px] font-black tracking-[.14em] text-[#BFFE00]">DISCOVER</p><h2 className="font-black">Competitions</h2></div><Link to="/discover" className="text-xs text-[#BFFE00]">All competitions</Link></div><div className="space-y-2">{featured.map(c=><Link key={c.id} to={`/competition/${c.slug}`} className="flex items-center gap-3 rounded-2xl border border-white/8 bg-white/[.035] p-4">{c.logo_url?<img src={c.logo_url} className="h-12 w-12 rounded-xl bg-white object-contain p-1"/>:<TgIcon Icon={Trophy}/>}<div className="min-w-0 flex-1"><h3 className="truncate text-sm font-black">{c.name}</h3><p className="mt-1 truncate text-[11px] text-white/35">{[c.competition_type,c.country].filter(Boolean).join(" · ")}</p></div><ChevronRight className="h-4 w-4 text-white/25"/></Link>)}</div></section>
   {trials.length>0&&<section className="mt-7 px-4"><div className="mb-3 flex items-center justify-between"><h2 className="font-black">Open trials</h2><Link to="/trials" className="text-xs text-[#BFFE00]">Find more</Link></div><div className="flex gap-3 overflow-x-auto pb-2">{trials.slice(0,5).map(t=><Link key={t.id} to={`/club/${t.clubs?.slug}/trials`} className="w-64 shrink-0 rounded-2xl border border-white/8 bg-white/[.035] p-4"><p className="text-[10px] font-black uppercase text-[#BFFE00]">{t.clubs?.name||"Club trial"}</p><h3 className="mt-2 text-lg font-black">{t.title}</h3><p className="mt-2 line-clamp-2 text-xs leading-5 text-white/35">{t.location||t.description}</p></Link>)}</div></section>}
   {news.length>0&&<section className="mt-7 px-4"><div className="mb-3 flex items-center justify-between"><h2 className="font-black">Latest news</h2><Link to="/newsroom" className="text-xs text-[#BFFE00]">Newsroom</Link></div><div className="space-y-2">{news.slice(0,4).map(n=><Link key={n.id} to={`/blog/${n.slug}`} className="flex gap-3 rounded-2xl border border-white/8 bg-white/[.035] p-4">{n.cover_image_url&&<img src={n.cover_image_url} className="h-16 w-20 rounded-xl object-cover"/>}<div className="min-w-0"><h3 className="line-clamp-2 text-sm font-black">{n.title}</h3><p className="mt-1 line-clamp-1 text-[11px] text-white/30">{n.category||"SKOR Newsroom"}</p></div></Link>)}</div></section>}
  </main>
  <nav className="fixed bottom-0 left-0 right-0 z-40 border-t border-white/8 bg-[#080d0a]/95 backdrop-blur-xl"><div className="mx-auto flex max-w-xl items-center justify-around px-2 py-2">{[[Home,"Home","/telegram-app"],[Radio,"Live","/match-centre"],[Trophy,"Discover","/discover"],[Users,"Athletes","/players"],[Search,"Search","/search"]].map(([Icon,label,path])=><Link key={path} to={path} className="flex flex-1 flex-col items-center gap-1 py-1 text-[10px] text-white/45"><Icon className="h-5 w-5"/><span>{label}</span></Link>)}</div></nav>
 </div>
}
