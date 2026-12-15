import {awardLabel} from '@/lib/footballResults';
import { useFormatRules, formatLabel } from "@/lib/footballFormats";
import { sameGroup } from '@/lib/groupName';
import { standingsColumns, isVolleyballTable, volleyballTableNote } from '@/lib/standingsFormat';
import CompetitionPollsStrip from '@/components/competition/CompetitionPollsStrip';
import { compareFixtures } from '@/lib/fixtureOrder';
import TeamHeadToHead from '@/components/matchday/TeamHeadToHead';
import PlayerLeaders from '@/components/competition/PublicPlayerLeaders';
import {knockoutLabels,fixtureRoundLabel,sortRoundGroups,knockoutRoundRank} from '@/lib/knockoutRounds';
import CommercialSponsorSlot from "@/components/sponsors/CommercialSponsorSlot";
import OrganizerContact from "@/components/competition/OrganizerContact";
import FinishedSeasonOverview from "@/components/competition/FinishedSeasonOverview";
import {isFinishedSeason,buildCompetitionRecap} from "@/lib/competitionRecap";
import ScrabbleCompetition from "@/components/scrabble/ScrabbleCompetition";
import SportPublicSection from '@/components/sports/SportPublicSection';
import {sportPublicPresentation} from '@/lib/sportPublicPresentation';
import RacketEventEntries from '@/components/competition/RacketEventEntries';
import ScrabbleStandings from '@/components/competition/ScrabbleStandings';
import React,{useEffect,useState}from'react';
import { publicClubPath, publicSeasonPath, publicTournamentPath } from '@/lib/publicEntityRoutes';
import{Link,Navigate,useParams,useSearchParams}from'react-router-dom';
import{ArrowRight,Award,Banknote,Bell,CalendarDays,ChevronDown,Clock3,ExternalLink,Image,Info,Landmark,Mail,MapPin,Medal,Newspaper,Radio,Share2,Shield,Trophy,Users}from'lucide-react';
import{getCompetitionRegistry,readCompetitionCache}from'@/lib/competitionRegistry';
import{usePageMeta}from'@/hooks/usePageMeta';
import{useAuth}from'@/lib/AuthContext';
import CompetitionFollowControl from'@/components/competition/CompetitionFollowControl';
import FixtureRoleActions from'@/components/fixtures/FixtureRoleActions';
import{socialMetadata}from'@/lib/socialMetadata';
import{supabase}from'@/lib/supabase';
import CompetitionFanZone from '@/components/competition/CompetitionFanZone';
import FanLeagueBanner from '@/components/fanleague/FanLeagueBanner';

const icons={fixtures:CalendarDays,results:Trophy,standings:Medal,teams:Shield,players:Users,athletes:Users,sports:Trophy,delegations:Shield,schedule:CalendarDays,medals:Medal,news:Newspaper,media:Image,venues:MapPin};

function hexToRgb(hex){
 const raw=String(hex||'').trim().replace('#','');
 if(!/^[0-9a-f]{3}([0-9a-f]{3})?$/i.test(raw))return null;
 const h=raw.length===3?raw.split('').map(x=>x+x).join(''):raw;
 return{r:parseInt(h.slice(0,2),16),g:parseInt(h.slice(2,4),16),b:parseInt(h.slice(4,6),16)};
}
function isLight(hex){
 const c=hexToRgb(hex);if(!c)return false;
 const srgb=[c.r,c.g,c.b].map(v=>{v/=255;return v<=.03928?v/12.92:Math.pow((v+.055)/1.055,2.4)});
 return .2126*srgb[0]+.7152*srgb[1]+.0722*srgb[2]>.45;
}
function alpha(hex,a=.15){
 const c=hexToRgb(hex);return c?`rgba(${c.r},${c.g},${c.b},${a})`:`rgba(191,254,0,${a})`;
}
function ModuleCard({name,Icon,brand,isPageLight,onClick}){
 return <button type="button" onClick={onClick} className={`group w-full rounded-2xl border p-5 text-left sm:p-6 transition hover:-translate-y-0.5 ${isPageLight?'border-black/8 bg-white shadow-[0_10px_35px_rgba(0,0,0,.045)]':'border-white/10 bg-white/[.035]'}`}>
  <div className="flex items-start justify-between gap-3">
   <div className="grid h-11 w-11 place-items-center rounded-xl" style={{background:alpha(brand,.12),color:brand}}><Icon className="h-5 w-5"/></div>
   <ArrowRight className={`h-4 w-4 transition group-hover:translate-x-0.5 ${isPageLight?'text-black/20':'text-white/20'}`}/>
  </div>
  <h3 className={`mt-5 text-base font-black capitalize ${isPageLight?'text-[#101512]':'text-white'}`}>{name.replaceAll('_',' ')}</h3>
  <p className={`mt-2 text-xs leading-5 ${isPageLight?'text-black/45':'text-white/40'}`}>{{fixtures:'Upcoming fixtures and the competition programme.',results:'Scores and completed performances.',standings:'Follow the latest rankings.',players:'Meet the registered players.',athletes:'Meet the registered athletes.',news:'Reports and stories from the competition.',media:'Photos and videos from the competition.'}[name]||'Explore the competition.'}</p>
 </button>
}

const nice=s=>String(s||'').replaceAll('_',' ').replace(/\b\w/g,c=>c.toUpperCase());
const dateLabel=v=>v?new Intl.DateTimeFormat('en-NG',{day:'numeric',month:'short',year:'numeric'}).format(new Date(`${v}T12:00:00`)):'Date TBC';
const money=v=>Number(v)>0?`₦${Number(v).toLocaleString('en-NG')}`:'Free';
function Detail({Icon,label,value,brand}){return <div className="rounded-2xl border border-white/10 bg-white/[.055] p-4 backdrop-blur"><Icon className="h-5 w-5" style={{color:brand}}/><p className="mt-4 text-[9px] font-black uppercase tracking-[.16em] text-white/35">{label}</p><p className="mt-1 text-sm font-black text-white sm:text-base">{value}</p></div>}
function EmptyPanel({children,pageLight}){return <div className={`rounded-2xl border p-7 text-sm ${pageLight?'border-black/8 bg-white text-black/45':'border-white/10 bg-white/[.03] text-white/45'}`}>{children}</div>}
function Panel({children,pageLight}){return <div className={`rounded-2xl border p-5 sm:p-7 ${pageLight?'border-black/8 bg-white shadow-[0_10px_35px_rgba(0,0,0,.04)]':'border-white/10 bg-white/[.035]'}`}>{children}</div>}
function Countdown({date,endDate,status,brand,firstKickoff=null,started=false}){
 const[now,setNow]=useState(Date.now());
 useEffect(()=>{const id=setInterval(()=>setNow(Date.now()),1000);return()=>clearInterval(id)},[]);
 const state=String(status||'').toLowerCase();
 const badge=label=><div className="mt-5 inline-flex items-center gap-2 rounded-xl border border-white/10 bg-white/[.05] px-4 py-3 text-xs font-black uppercase tracking-[.12em]" style={{color:brand}}><span className="h-2 w-2 animate-pulse rounded-full" style={{background:brand}}/>{label}</div>;
 if(['cancelled','canceled'].includes(state))return badge('Tournament cancelled');
 if(state==='postponed')return badge('Tournament postponed');
 if(['ended','completed','finished'].includes(state))return badge('Tournament ended');
 if(started)return badge('Tournament underway');
 if(!date&&!firstKickoff)return ['live','ongoing','in_progress','in progress'].includes(state)?badge('Tournament underway'):null;
 // Count down to the first match's kick-off (Lagos time) when fixtures are scheduled, otherwise to the start date.
 const target=firstKickoff?firstKickoff.getTime():new Date(`${date}T00:00:00`).getTime(),end=endDate?new Date(`${endDate}T23:59:59`).getTime():null,distance=target-now;
 if(end&&now>end)return badge('Tournament ended');
 if(distance<=0)return badge('Tournament underway');
 const units=[['Days',Math.floor(distance/86400000)],['Hours',Math.floor(distance/3600000)%24],['Minutes',Math.floor(distance/60000)%60],['Seconds',Math.floor(distance/1000)%60]];
 return <div className="mt-5"><p className="mb-2 text-[9px] font-black uppercase tracking-[.16em]" style={{color:brand}}>Kick-off countdown</p><div className="grid max-w-xl grid-cols-4 gap-2">{units.map(([label,value])=><div key={label} className="rounded-xl border border-white/10 bg-white/[.05] p-3 text-center"><p className="text-xl font-black text-white sm:text-2xl">{String(value).padStart(2,'0')}</p><p className="mt-1 text-[8px] font-bold uppercase tracking-wider text-white/35">{label}</p></div>)}</div></div>;
}
function CompetitionLiveFocus({liveMatches,nextMatch,latestResult,brand,publicSeason,currentSeason,current}){
 if(liveMatches.length){
  const primary=liveMatches[0],more=liveMatches.length-1;
  return <div className="mt-6 overflow-hidden rounded-2xl border border-red-500/35 bg-[linear-gradient(135deg,rgba(127,29,29,.28),rgba(0,0,0,.3))]">
   <div className="flex flex-wrap items-center justify-between gap-3 border-b border-red-500/20 px-4 py-3 sm:px-5">
    <div className="flex items-center gap-2 text-[10px] font-black uppercase tracking-[.16em] text-red-300"><span className="relative flex h-2.5 w-2.5"><span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-red-400 opacity-70"/><span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-red-500"/></span>Live now · Competition in action</div>
    {more>0&&<span className="text-xs font-bold text-white/45">+{more} other live match{more===1?'':'es'}</span>}
   </div>
   <div className="grid items-center gap-5 p-5 sm:grid-cols-[1fr_auto_1fr] sm:p-6">
    <div className="text-center sm:text-right"><p className="text-lg font-black text-white sm:text-2xl">{primary.home_team_name||'Home team'}</p></div>
    <div className="mx-auto min-w-36 rounded-2xl border border-white/10 bg-black/35 px-5 py-3 text-center">
     <p className="text-4xl font-black tracking-tight text-white">{primary.home_score??0}<span className="px-2 text-white/25">-</span>{primary.away_score??0}</p>
     <p className="mt-1 text-[10px] font-black uppercase tracking-[.14em] text-red-300">{primary.match_minute?`${primary.match_minute}'`:nice(primary.match_period||'Live')}</p>
    </div>
    <div className="text-center sm:text-left"><p className="text-lg font-black text-white sm:text-2xl">{primary.away_team_name||'Away team'}</p></div>
   </div>
   <div className="flex flex-wrap items-center justify-center gap-3 px-5 pb-5">
    <Link to={`/matches/${encodeURIComponent(primary.id)}`} className="inline-flex items-center gap-2 rounded-xl bg-red-500 px-5 py-3 text-sm font-black text-white">Open live match <Radio className="h-4 w-4"/></Link>
    {primary.livestream_link&&<a href={primary.livestream_link} target="_blank" rel="noreferrer" className="inline-flex items-center gap-2 rounded-xl border border-white/12 bg-white/[.07] px-5 py-3 text-sm font-black text-white">Watch stream <ExternalLink className="h-4 w-4"/></a>}
   </div>
  </div>;
 }
 if(nextMatch||latestResult)return <div className="mt-6 grid gap-3 sm:grid-cols-2">
  {nextMatch&&<div className="rounded-2xl border border-white/10 bg-white/[.045] p-5"><p className="text-[9px] font-black uppercase tracking-[.16em]" style={{color:brand}}>Next match</p><p className="mt-3 text-lg font-black text-white">{nextMatch.home_team_name} <span className="text-white/25">vs</span> {nextMatch.away_team_name}</p><p className="mt-2 text-xs text-white/40">{dateLabel(nextMatch.match_date)} · {nextMatch.match_time||'Time TBC'}{nextMatch.venue?` · ${nextMatch.venue}`:''}</p></div>}
  {latestResult&&<div className="rounded-2xl border border-white/10 bg-white/[.045] p-5"><p className="text-[9px] font-black uppercase tracking-[.16em]" style={{color:brand}}>Latest result</p><p className="mt-3 text-lg font-black text-white">{latestResult.home_team_name} <span style={{color:brand}}>{latestResult.home_score} - {latestResult.away_score}</span> {latestResult.away_team_name}</p><p className="mt-2 text-xs text-white/40">{nice(latestResult.round_name||latestResult.stage||'Full time')}</p></div>}
  {current&&publicSeason&&<Link to={publicSeason} className="sm:col-span-2 inline-flex items-center justify-center gap-2 rounded-xl border border-white/10 bg-white/[.05] px-4 py-3 text-sm font-black text-white">View {currentSeason?.name||current.name||'current season'} <ArrowRight className="h-4 w-4"/></Link>}
 </div>;
 return null;
}
function TeamMark({team,name,side='left',pageLight=false}){
 const logo=team?.logo_url||team?.club_logo_url||team?.crest_url||team?.badge_url||team?.image_url||null;
 const to=publicClubPath(team||{});
 const initials=String(name||'Team').split(/\s+/).filter(Boolean).slice(0,2).map(x=>x[0]).join('').toUpperCase();
 const body=<div className={`flex min-w-0 items-center gap-2.5 ${side==='right'?'flex-row-reverse text-right':''}`}>
  {logo?<img src={logo} alt={`${name||'Team'} logo`} className="h-10 w-10 shrink-0 rounded-full object-contain sm:h-12 sm:w-12" loading="lazy"/>:<div className={`grid h-10 w-10 shrink-0 place-items-center rounded-full border text-[10px] font-black sm:h-12 sm:w-12 ${pageLight?'border-black/10 bg-black/[.035] text-black/45':'border-white/10 bg-white/[.05] text-white/45'}`}>{initials||'FC'}</div>}
  <p className={`min-w-0 truncate text-sm font-black sm:text-base ${pageLight?'text-black':'text-white'}`}>{name||'Team'}</p>
 </div>;
 return to?<Link to={to} onClick={e=>e.stopPropagation()} className="min-w-0 hover:opacity-80">{body}</Link>:body;
}
function MatchCard({m,roundLabel,teams=[],pageLight,brand,isResult,dateLabel}){
 const home=teams.find(t=>t.id===m.home_team_id)||{id:m.home_team_id,name:m.home_team_name,logo_url:m.home_team_logo_url||m.home_logo_url};
 const away=teams.find(t=>t.id===m.away_team_id)||{id:m.away_team_id,name:m.away_team_name,logo_url:m.away_team_logo_url||m.away_logo_url};
 const details=<>{awardLabel(m)&&<p className="mb-2 text-center text-xs font-bold" style={{color:brand}}>{awardLabel(m)}</p>}<div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-3 sm:gap-5"><TeamMark team={home} name={m.home_team_name||home?.name||'Home team'} side="right" pageLight={pageLight}/><div className="shrink-0 text-center"><p className="text-[9px] font-black uppercase tracking-[.12em]" style={{color:brand}}>{m.group_name||roundLabel||m.stage||m.round_name||dateLabel(m.match_date)}</p><p className={`mt-1 text-xl font-black ${pageLight?'text-black':'text-white'}`}>{isResult?`${m.home_score} - ${m.away_score}`:(m.match_time||'VS')}</p>{m.went_to_pens&&<p className={`text-[10px] ${pageLight?'text-black/40':'text-white/40'}`}>Pens {m.home_score_pens} - {m.away_score_pens}</p>}</div><TeamMark team={away} name={m.away_team_name||away?.name||'Away team'} pageLight={pageLight}/></div><p className={`mt-3 text-center text-[11px] ${pageLight?'text-black/35':'text-white/35'}`}>{[dateLabel(m.match_date),m.match_time,m.venue].filter(Boolean).join(' · ')}</p></>;
 const classes=`border-t p-4 first:border-t-0 ${pageLight?'border-black/6':'border-white/8'}`;
 return <div className={classes}>{details}<TeamHeadToHead match={m} pageLight={pageLight} brand={brand}/><div className="mt-3 flex flex-wrap justify-center gap-2"><Link to={`/matches/${encodeURIComponent(m.id)}`} className="inline-flex min-h-11 items-center gap-1.5 rounded-full border px-3 py-1.5 text-[10px] font-black uppercase" style={{color:brand}}>Match Centre <ArrowRight className="h-3 w-3"/></Link><FixtureRoleActions match={m} compact/></div></div>;
}
function MatchdayList({matches,teams=[],pageLight,brand,isResult,dateLabel,collapsible=false}){
 // Knockout fixtures are grouped by what is being played (Round of 16 ... Final); the third-place match comes before the final.
 const labels=knockoutLabels(matches);
 const roundKey=m=>fixtureRoundLabel(m,labels)||m.match_date||'Fixtures';
 const groups=sortRoundGroups(Object.entries(matches.reduce((out,m)=>{const key=roundKey(m);(out[key]??=[]).push(m);return out},{})),labels);
 const[open,setOpen]=useState(()=>new Set(groups[0]?[groups[0][0]]:[]));
 return <div className="space-y-3">{groups.map(([name,rows],index)=>{const shown=!collapsible||open.has(name);return <div key={name} className={`overflow-hidden rounded-2xl border ${pageLight?'border-black/8 bg-white':'border-white/10 bg-white/[.035]'}`}><button type="button" onClick={()=>collapsible&&setOpen(prev=>{const next=new Set(prev);next.has(name)?next.delete(name):next.add(name);return next})} className={`flex w-full items-center justify-between gap-4 px-5 py-4 text-left ${pageLight?'text-black':'text-white'}`}><div><p className="font-black">{name}</p><p className={`mt-1 text-xs ${pageLight?'text-black/40':'text-white/40'}`}>{rows.length} match{rows.length===1?'':'es'}{index===0&&collapsible?' · Open by default':''}</p></div>{collapsible&&<ChevronDown className={`h-5 w-5 transition ${shown?'rotate-180':''}`} style={{color:brand}}/>}</button>{shown&&<div>{rows.map(m=><MatchCard key={m.id} m={m} roundLabel={labels.get(m.id)} teams={teams} pageLight={pageLight} brand={brand} isResult={isResult} dateLabel={dateLabel}/>)}</div>}</div>})}</div>;
}
function KnockoutBracket({matches=[],pageLight}) {
 const labels=knockoutLabels(matches);
 const rows=matches.filter(m=>labels.has(m.id));
 if(!rows.length)return null;
 // Rounds in playing order; the third-place match is shown just before the final.
 const rank=knockoutRoundRank;
 const groups=new Map();for(const m of rows){const n=labels.get(m.id);if(!groups.has(n))groups.set(n,[]);groups.get(n).push(m);}
 return <section aria-label="Knockout bracket" className="mb-10"><p className="text-xs font-bold uppercase tracking-widest text-[#7c9900]">Road to the trophy</p><h2 className="mt-2 mb-3 text-3xl font-black">Knockout bracket</h2><p className={`mb-5 text-sm ${pageLight?'text-black/60':'text-white/60'}`}>Follow each round, its results and the teams advancing.</p><div className="overflow-x-auto pb-4"><div className="flex min-w-full gap-5">{[...groups].sort(([a],[b])=>rank(a)-rank(b)).map(([name,fixtures])=><section key={name} className="w-72 shrink-0"><h3 className="mb-4 text-sm font-bold">{name}</h3><div className="space-y-4">{fixtures.sort((a,b)=>String(a.round_name||a.id).localeCompare(String(b.round_name||b.id),undefined,{numeric:true})).map(m=>{const done=['completed','finished','ended','full_time','full time'].includes(String(m.status).toLowerCase());const hp=m.home_penalty_score??m.home_score_pens,ap=m.away_penalty_score??m.away_score_pens;const penalties=hp!=null&&ap!=null&&(m.went_to_pens||Number(m.home_score)===Number(m.away_score));const home=done&&(penalties?Number(hp)>Number(ap):Number(m.home_score)>Number(m.away_score));const away=done&&(penalties?Number(ap)>Number(hp):Number(m.away_score)>Number(m.home_score));return <Link key={m.id} to={`/matches/${encodeURIComponent(m.id)}`} className={`block overflow-hidden rounded-xl border ${pageLight?'border-black/10 bg-white':'border-white/15 bg-white/5'}`}><div className="p-3 text-[11px] opacity-70">{name} · {m.status}</div>{[[m.home_team_name,m.home_score,home],[m.away_team_name,m.away_score,away]].map(([team,score,won],i)=><div key={i} className="flex min-h-12 items-center justify-between gap-3 border-t border-black/10 px-3 py-3 text-sm" style={won?{background:'#BFFE00',color:'#071006',fontWeight:800}:undefined}><span>{team||'Winner to be confirmed'}</span><strong>{done?score??'-':'-'}</strong></div>)}{penalties&&<p className="p-3 text-xs opacity-75">Penalties {hp} - {ap}</p>}</Link>})}</div></section>)}</div></div></section>;
}

function StandingTable({rows,teams=[],label,pageLight,brand,qualificationCount=0,sport=''}){const cols=standingsColumns(rows,sport),vb=isVolleyballTable(rows,sport);const sorted=[...rows].sort((a,b)=>(Number(a.rank_position||0)&&Number(b.rank_position||0)?Number(a.rank_position)-Number(b.rank_position):(b.points||0)-(a.points||0)||(b.goal_difference||0)-(a.goal_difference||0)||(b.goals_for||0)-(a.goals_for||0)));return <div className={`overflow-x-auto rounded-2xl border ${pageLight?'border-black/8 bg-white':'border-white/10 bg-white/[.035]'}`}>{label&&<div className="border-b px-5 py-4 text-sm font-black uppercase tracking-[.12em]" style={{borderColor:pageLight?'rgba(0,0,0,.06)':'rgba(255,255,255,.08)',color:brand}}>{label}</div>}<table className="w-full min-w-[650px] text-sm"><thead><tr className={pageLight?'text-black/35':'text-white/35'}><th className="p-4 text-left">#</th><th className="p-4 text-left">Team</th>{cols.map(([x,,t])=><th key={x} title={t} className="p-4 text-center">{x}</th>)}<th className="p-4 text-center">PTS</th></tr></thead><tbody>{sorted.map((s,i)=><tr key={s.id} className={pageLight?'border-t border-black/6 text-black':'border-t border-white/8 text-white'}><td className="p-4 font-black"><span className={qualificationCount&&i<qualificationCount?'inline-grid h-7 w-7 place-items-center rounded-full text-black':''} style={qualificationCount&&i<qualificationCount?{background:brand}:undefined}>{i+1}</span></td><td className="p-4 font-black">{(()=>{const t=teams.find(x=>x.id===s.team_id);const to=publicClubPath(t||{id:s.team_id});return to?<Link to={to} className="hover:underline">{s.team_name}</Link>:s.team_name})()}</td>{cols.map(([k,get])=><td key={k} className="p-4 text-center">{get(s)}</td>)}<td className="p-4 text-center font-black" style={{color:brand}}>{s.points||0}</td></tr>)}</tbody></table>{vb&&<p className={`px-5 py-3 text-xs ${pageLight?'text-black/45':'text-white/45'}`}>{volleyballTableNote}</p>}</div>}
function HallOfFameGrid({hall,pageLight,brand}){const groupOf=h=>{const type=`${h.record_type||''} ${h.title||''}`.toLowerCase();if(type.includes('champion')&&!type.includes('runner'))return'champions';if(type.includes('best_player')||type.includes('best player')||type.includes('mvp')||type.includes('player_of'))return'players';if(type.includes('top_scorer')||type.includes('top scorer')||type.includes('golden boot'))return'scorers';if(type.includes('goalkeeper')||type.includes('golden glove'))return'goalkeepers';if(type.includes('man_of_match')||type.includes('man of the match')||type.includes('motm'))return'match_awards';if(type.includes('runner')||type.includes('third')||type.includes('fair_play')||type.includes('fair play'))return'team_awards';return'other'},tabs=[['champions','Season champions'],['players','Best players'],['scorers','Top scorers'],['goalkeepers','Goalkeepers'],['match_awards','Man of the match'],['team_awards','Team awards'],['other','Other records']],[tab,setTab]=useState('champions'),rows=hall.filter(h=>groupOf(h)===tab);return <><div className="mb-6 flex gap-2 overflow-x-auto pb-1">{tabs.map(([key,label])=>{const count=hall.filter(h=>groupOf(h)===key).length;return <button key={key} onClick={()=>setTab(key)} className={`whitespace-nowrap rounded-xl px-4 py-2.5 text-xs font-black ${tab===key?'text-black':pageLight?'bg-black/[.04] text-black/50':'bg-white/[.05] text-white/50'}`} style={tab===key?{background:brand}:undefined}>{label}{count?` (${count})`:''}</button>})}</div>{rows.length?<div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{rows.map((h,i)=><Panel key={h.id||i} pageLight={pageLight}><div className="flex items-start justify-between gap-3"><Award className="h-7 w-7" style={{color:brand}}/><span className="rounded-lg px-3 py-1.5 text-sm font-black text-black" style={{background:brand}}>{h.season_year||String(h.season_name||'').match(/\b(19|20)\d{2}\b/)?.[0]||'All-time'}</span></div><p className="mt-5 text-[10px] font-black uppercase tracking-[.14em]" style={{color:brand}}>{nice(h.record_type||h.title)}</p><h3 className={`mt-2 text-xl font-black ${pageLight?'text-black':'text-white'}`}>{h.club_name||h.team_name||h.player_name||h.title||'Competition record'}</h3><p className={`mt-2 text-sm ${pageLight?'text-black/45':'text-white/45'}`}>{[h.season_name,h.value&&`${h.value}${String(h.record_type).includes('scorer')?' goals':''}`,h.notes].filter(Boolean).join(' · ')}</p></Panel>)}</div>:<EmptyPanel pageLight={pageLight}>No records have been added to this Hall of Fame category yet.</EmptyPanel>}</>}

export default function UniversalCompetitionPortalV33(){
 const{slug}=useParams(),[searchParams]=useSearchParams(),selectedSeason=searchParams.get('season'),[d,setD]=useState(null),[err,setErr]=useState(''),[section,setSection]=useState('overview'),[reload,setReload]=useState(0);
 const{user}=useAuth();
 const{data:formatRules}=useFormatRules(d?.current_tournament_id);
 useEffect(()=>{
  let active=true,loading=false;
  setD(selectedSeason?null:readCompetitionCache(slug));setErr('');
  const load=async()=>{if(loading)return;loading=true;try{const data=await getCompetitionRegistry(slug,selectedSeason);if(active){setD(data);setErr('');}}catch(e){if(active)setErr(e.message);}finally{loading=false;}};
  load();const id=setInterval(()=>{if(document.visibilityState==='visible')load();},30000);
  window.addEventListener('online',load);
  return()=>{active=false;clearInterval(id);window.removeEventListener('online',load);};
 },[slug,selectedSeason,reload]);
 useEffect(()=>{const tournamentId=d?.current_tournament_id;if(!tournamentId)return;let active=true;
  const refresh=()=>getCompetitionRegistry(slug,selectedSeason).then(data=>{if(active){setD(data);setErr('')}}).catch(e=>{if(active)setErr(e.message)});
  const channel=supabase.channel(`competition-projection:${tournamentId}`);
  for(const table of ['matches','match_events','standings','tournament_players']){
   channel.on('postgres_changes',{event:'*',schema:'public',table,filter:`tournament_id=eq.${tournamentId}`},refresh);
  }
  channel.subscribe();return()=>{active=false;supabase.removeChannel(channel)};
 },[slug,selectedSeason,d?.current_tournament_id]);
 usePageMeta(d?{
  title:d.seo_title||`${d.name} | SKOR Africa`,
  description:d.seo_description||d.description,
  image:d.share_image_url||d.hero_image_url||d.logo_url,
  url:`https://skor.africa/competition/${d.slug}`,
  structuredData:{'@context':'https://schema.org','@type':'SportsOrganization',name:d.name,url:`https://skor.africa/competition/${d.slug}`,logo:d.logo_url||undefined,description:d.seo_description||d.description}
 }:{});
 if(d?.brand_config?.redirect_path?.startsWith('/competition/') && d.brand_config.redirect_path.split('?')[0] !== `/competition/${slug}`) return <Navigate to={d.brand_config.redirect_path} replace/>;
 if(err&&!d)return <div className="min-h-screen bg-[#080d0a] p-8 text-white" role="alert"><h1 className="text-2xl font-bold">Competition could not load</h1><p className="mt-3 text-sm text-white/60">Please check your connection and try again.</p><button onClick={()=>setReload(v=>v+1)} className="mt-5 rounded-xl bg-[#BFFE00] px-5 py-3 font-bold text-black">Try again</button><Link to="/discover" className="ml-4 text-sm underline">Discover competitions</Link></div>;
 if(!d)return <div className="min-h-screen bg-[#080d0a] p-10 text-white">Loading competition...</div>;

 if(String(d.sport||d.current_tournament?.sport||" ").trim().toLowerCase()==="scrabble") return <ScrabbleCompetition competition={d}/>;
 const mods={...(d.template?.module_defaults||{}),...(d.module_config||{})};
 const modules=Object.entries(mods).filter(([,v])=>v===true);
 const brand=d.accent_color||d.primary_color||'#BFFE00';
 const secondary=d.secondary_color||'#080d0a';
 const pageLight=isLight(secondary);
 const pageBackground=pageLight?'#f7f9f7':secondary;
 const headerText=pageLight?'#111612':'#ffffff';
 const tournamentId=d.current_tournament_id;
 const current=d.current_tournament;
 const seasons=d.seasons||[],history=d.historical_seasons||[],hall=d.hall_of_fame||[];
 const moduleSection=name=>({athletes:'players',schedule:'fixtures',medals:'standings',delegations:'teams',venues:'overview',sports:'overview'}[name]||name);
 const currentSeason=seasons.find(s=>String(s.tournament_id||'')===String(tournamentId||''))||seasons.find(s=>['active','current','draft','registration'].includes(String(s.status||'').toLowerCase()))||null;
 const publicSeason=publicSeasonPath(currentSeason||{},d)||publicTournamentPath(current||{tournament_id:tournamentId});
 const commercialContext={competitionId:current?.competition_id||d.source_id||d.id,seasonId:currentSeason?.id||current?.season_id||null,tournamentId:tournamentId||null};
 const presentation=sportPublicPresentation(d.sport||current?.sport);
 const isTableTennis=String(d.sport||current?.sport||'').toLowerCase()==='table tennis';
 const isIndividualCompetition=!presentation.team;
 const isScrabble=String(d.sport||current?.sport||'').toLowerCase()==='scrabble';
 const completed=isFinishedSeason(current?.status||currentSeason?.status);
 const sections=[['overview',completed?'Season overview':'Overview'],['fixtures',presentation.programme],['results','Results'],['standings',presentation.ranking],['teams','Teams'],['players',isIndividualCompetition?'Athletes':'Players'],['news','News'],['fans','Fan Zone'],['media','Media'],['history','History'],['hall','Hall of Fame'],['registration','Registration'],['about','About'],['contact','Contact']].filter(([key])=>(!isIndividualCompetition||key!=='teams')&&(!completed||key!=='registration'));
 const allMatches=d.competition_matches||[],teams=d.competition_teams||[],standings=d.competition_standings||[],players=d.competition_players||[],news=d.competition_news||[],media=d.competition_media||[],groups=d.competition_groups||[],groupTeams=d.competition_group_teams||[];
 const activeStage=d.current_stage||d.all_stages?.find(s=>s.is_current||String(s.status||'').toLowerCase()==='active')||d.all_stages?.[0]||null;
 const stageMode=String(activeStage?.stage_type||activeStage?.format||currentSeason?.tournament_type||current?.tournament_type||'').toLowerCase();
 const isGroupStage=stageMode==='group'||stageMode.includes('group')||groups.length>0&&groupTeams.length>0;
 const qualificationCount=Number(activeStage?.teams_advance||2);
 const statusOf=m=>String(m.status||'').trim().toLowerCase();
 const finished=m=>['completed','finished','full time','full_time','ended'].includes(statusOf(m));
 const liveMatches=allMatches.filter(m=>['live','in progress','in_progress','ongoing'].includes(statusOf(m)));
 const currentTournamentMatches=allMatches.filter(m=>!tournamentId||m.tournament_id===tournamentId);
 const firstFixture=[...currentTournamentMatches].filter(m=>m.match_date).sort(compareFixtures)[0]||null;
 const firstKickoff=firstFixture?new Date(`${String(firstFixture.match_date).slice(0,10)}T${/^\d{1,2}:\d{2}/.test(String(firstFixture.match_time||''))?String(firstFixture.match_time).padStart(5,'0').slice(0,5):'00:00'}:00+01:00`):null;
 const tournamentStarted=currentTournamentMatches.some(m=>m.actual_kickoff_at||['live','in progress','in_progress','ongoing','completed','finished','full time','full_time','ended'].includes(String(m.status||'').trim().toLowerCase()));
 const nextMatch=currentTournamentMatches.filter(m=>!liveMatches.some(l=>l.id===m.id)&&!finished(m)&&!['cancelled','canceled'].includes(statusOf(m))).sort(compareFixtures)[0]||null;
 const latestResult=[...currentTournamentMatches].filter(finished).sort((a,b)=>`${b.match_date||''} ${b.match_time||''}`.localeCompare(`${a.match_date||''} ${a.match_time||''}`))[0]||null;
 const fixtures=[...currentTournamentMatches].filter(m=>!finished(m)&&!['cancelled','canceled'].includes(statusOf(m))).sort(compareFixtures);
 const results=[...currentTournamentMatches].filter(finished).sort((a,b)=>`${b.match_date||''} ${b.match_time||''}`.localeCompare(`${a.match_date||''} ${a.match_time||''}`));
 const recap=completed?buildCompetitionRecap({tournament:current||{},season:currentSeason||{},matches:currentTournamentMatches,teams,players,hall,history,sport:d.sport||current?.sport}):null;
 const share=async()=>{const payload={title:d.name,text:completed?`Explore the completed season of ${d.name} on SKOR Africa`:`Follow ${d.name} on SKOR Africa`,url:window.location.href};await socialMetadata.track({entity_type:'competition',entity_id:d.source_id||d.id,platform:navigator.share?'native':'copy',event_type:navigator.share?'share':'copy',canonical_path:`/competition/${d.slug}`});if(navigator.share)await navigator.share(payload);else await navigator.clipboard.writeText(window.location.href)};

 return <div className="min-h-screen" style={{background:pageBackground,color:headerText}}>
  
  <header className={`border-b ${pageLight?'border-black/8 bg-white':'border-white/10'}`}>
   <div className="mx-auto flex max-w-7xl items-center gap-3 px-5 py-4 sm:gap-4 sm:py-5">
    {d.logo_url&&<div className="grid h-14 w-14 shrink-0 place-items-center overflow-hidden rounded-xl border border-black/5 bg-white p-1.5 shadow-sm"><img src={d.logo_url} alt={`${d.name} logo`} className="max-h-full max-w-full object-contain"/></div>}
    <div className="min-w-0">
     <p className="text-[9px] font-black tracking-[.2em] sm:text-[10px]" style={{color:brand}}>SKOR COMPETITION</p>
     <h1 className="mt-1 truncate text-base font-black sm:text-xl" style={{color:headerText}}>{d.short_name||d.name}</h1>
    </div>
    <Link to="/discover" className={`ml-auto hidden text-sm font-semibold sm:block ${pageLight?'text-black/45 hover:text-black':'text-white/50 hover:text-white'}`}>All competitions</Link>
   </div>
  </header>

  <main>
   <div className="mx-auto max-w-7xl px-5 pt-4"><CommercialSponsorSlot placementKey="competition_hero" {...commercialContext}/></div>
   <section className="relative isolate overflow-hidden bg-[#08100b] text-white">
    {d.hero_image_url&&<img src={d.hero_image_url} alt="" className="absolute inset-0 -z-20 h-full w-full object-cover opacity-35"/>}
    <div className="absolute inset-0 -z-10 bg-[linear-gradient(90deg,rgba(4,10,7,.96)_0%,rgba(4,10,7,.82)_48%,rgba(4,10,7,.62)_100%)]"/>
    <div className="absolute -right-20 -top-28 -z-10 h-80 w-80 rounded-full blur-3xl" style={{background:alpha(brand,.22)}}/>
    <div className="mx-auto max-w-7xl px-5 py-12 sm:py-16 lg:py-20">
     <div className="max-w-5xl">
      <span className="inline-flex max-w-full items-center rounded-full border border-white/15 bg-white/[.06] px-3 py-1.5 text-[9px] font-bold uppercase tracking-[.13em] text-white/70 sm:text-[10px]">
       {d.competition_type} · {completed?'Completed season archive':d.data_status==='connected'?'Competition centre':'Programme updates'}
      </span>
      <h2 className="mt-6 max-w-4xl text-[clamp(2.65rem,11vw,5.4rem)] font-black leading-[.94] tracking-[-.055em] text-white">{d.name}</h2>
      {(completed||d.description)&&<p className="mt-6 max-w-2xl text-[15px] leading-7 text-white/62 sm:text-lg sm:leading-8">{completed?`${currentSeason?.name||current?.name||d.name} is complete. Explore the final results, confirmed awards and season history.`:d.description}</p>}
      {(d.city||d.country||d.organizer_name)&&<div className="mt-6 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs font-medium text-white/40 sm:text-sm">{[d.city,d.country,d.organizer_name].filter(Boolean).map((x,i)=><React.Fragment key={`${x}-${i}`}>{i>0&&<span className="text-white/20">·</span>}<span>{x}</span></React.Fragment>)}</div>}
      <div className="mt-7 flex flex-wrap gap-3">
       <CompetitionFollowControl competitionId={d.source_id||d.id} tournamentId={tournamentId} user={user}/>
       <button onClick={share} className="inline-flex h-11 items-center gap-2 rounded-xl border border-white/12 bg-white/[.06] px-4 text-sm font-bold text-white/75 hover:bg-white/[.1]"><Share2 className="h-4 w-4"/>Share</button>
       
      </div>
     </div>

     {seasons.filter(s=>s.tournament_id).length>1&&<nav aria-label="Tournament selection" className="mt-6 flex flex-wrap gap-3">{seasons.filter(s=>s.tournament_id).map(s=><Link key={s.id} to={`/competition/${d.slug}?season=${encodeURIComponent(s.id)}`} aria-current={s.tournament_id===tournamentId?'page':undefined} className={`rounded-xl border px-4 py-3 text-sm font-bold ${s.tournament_id===tournamentId?'border-transparent text-black':'border-white/20 text-white'}`} style={s.tournament_id===tournamentId?{background:brand}:undefined}>{s.name}</Link>)}</nav>}

     {current&&<div className="mt-10 rounded-[1.7rem] border border-white/10 bg-black/30 p-5 backdrop-blur sm:p-7">
      <div className="flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
       <div>
        <div className="flex flex-wrap items-center gap-2"><span className="rounded-full px-3 py-1 text-[9px] font-black uppercase tracking-[.15em] text-black" style={{background:brand}}>{completed?'Completed season':'Current season'}</span><span className="text-[10px] font-bold uppercase tracking-[.14em] text-white/35">{nice(current.status)}</span></div>
        <h3 className="mt-4 text-3xl font-black tracking-[-.035em] text-white sm:text-5xl">{current.name}</h3>
        {current.description&&<p className="mt-3 max-w-3xl text-sm leading-6 text-white/50 sm:text-base">{current.description}</p>}
       </div>
       {publicSeason&&<Link to={publicSeason} className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl border border-white/12 bg-white px-5 py-3 text-sm font-black text-black">View {currentSeason?.name||'current season'} <ArrowRight className="h-4 w-4"/></Link>}
      </div>
      {completed?<><div className="mt-6 grid grid-cols-2 gap-3 lg:grid-cols-4"><Detail Icon={Trophy} label={recap?.champion?'Champion':'Season'} value={recap?.champion||'Completed'} brand={brand}/><Detail Icon={CalendarDays} label="Season concluded" value={recap?.end?dateLabel(recap.end):'Archived'} brand={brand}/><Detail Icon={Users} label={isIndividualCompetition?'Athletes':'Teams'} value={recap?.participants||'No entries recorded'} brand={brand}/><Detail Icon={Award} label="Completed results" value={recap?.played||'No results recorded'} brand={brand}/></div><div className="mt-5 inline-flex rounded-xl border border-white/15 bg-white/5 px-4 py-3 text-xs font-bold text-white/70">Season complete · Results and memories remain available</div></>:<>      <div className="mt-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
       <Detail Icon={CalendarDays} label={isIndividualCompetition?"Programme starts":"Kick-off"} value={dateLabel(current.start_date)} brand={brand}/>
       <Detail Icon={Trophy} label={isIndividualCompetition?"Programme ends":"Final"} value={dateLabel(current.end_date)} brand={brand}/>
       <Detail Icon={Users} label={isIndividualCompetition?"Athletes":"Teams"} value={isIndividualCompetition?`${players.length} registered`:`${current.team_count||0} registered · ${current.max_teams||'Open'} max`} brand={brand}/>
       <Detail Icon={Banknote} label={isIndividualCompetition?"Events":"Participation fee"} value={isTableTennis?"Singles and doubles":isScrabble?"Singles":money(current.registration_fee)} brand={brand}/>
      </div>
      <div className="mt-4 flex flex-wrap gap-x-5 gap-y-2 text-xs text-white/40"><span className="inline-flex items-center gap-1.5"><Shield className="h-3.5 w-3.5"/>{isGroupStage ? `Group Stage${groups.length ? ` · ${groups.length} Groups` : ''}${qualificationCount ? ` · Top ${qualificationCount} qualify` : ''}` : nice(activeStage?.stage_name || activeStage?.name || activeStage?.stage_type || currentSeason?.tournament_type || current.tournament_type)}</span><span className="inline-flex items-center gap-1.5"><Clock3 className="h-3.5 w-3.5"/>{isScrabble?currentTournamentMatches.filter(m=>!['cancelled','canceled'].includes(statusOf(m))).length:current.match_count||0} matches loaded</span>{(current.location_city||current.location_state)&&<span className="inline-flex items-center gap-1.5"><MapPin className="h-3.5 w-3.5"/>{[current.location_city,current.location_state].filter(Boolean).join(', ')}</span>}{formatRules?.code&&formatRules.code!=='11s'&&<span className="inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 font-black text-black" style={{background:brand}}>{formatLabel(formatRules)}</span>}{current.registration_open&&<span className="inline-flex items-center gap-1.5"><Bell className="h-3.5 w-3.5"/>Registration open</span>}</div>
      {presentation.football ? <CompetitionLiveFocus liveMatches={liveMatches} nextMatch={nextMatch} latestResult={latestResult} brand={brand} publicSeason={publicSeason} currentSeason={currentSeason} current={current}/> : <SportPublicSection competitionId={d.source_id||d.id} tournamentId={tournamentId||null} sport={d.sport||current?.sport} matches={currentTournamentMatches.filter(m=>liveMatches.some(l=>l.id===m.id)||m.id===nextMatch?.id||m.id===latestResult?.id)} players={players} teams={teams} dark/>}
      <Countdown date={current.start_date} endDate={current.end_date} status={current.status} brand={brand} firstKickoff={firstKickoff} started={tournamentStarted}/><CompetitionPollsStrip tournamentId={tournamentId} brand={brand}/><FanLeagueBanner tournamentId={tournamentId} className="mt-4"/>
</>}
     </div>}
    </div>
   </section>

   <section className={`sticky top-0 z-20 border-b ${pageLight?'border-black/8 bg-[#f7f9f7]/95':'border-white/10 bg-[#080d0a]/95'} backdrop-blur`}>
    <div className="mx-auto flex max-w-7xl gap-1 overflow-x-auto px-5 py-3">{sections.map(([key,label])=><button key={key} onClick={()=>setSection(key)} className={`whitespace-nowrap rounded-xl px-4 py-2.5 text-xs font-black transition ${section===key?'text-black':pageLight?'text-black/50 hover:text-black':'text-white/50 hover:text-white'}`} style={section===key?{background:brand}:undefined}>{label}</button>)}</div>
   </section>

   <section className="mx-auto max-w-7xl px-5 py-10 sm:py-14">
   {section==='overview'&&<div className="mb-6"><CommercialSponsorSlot placementKey="competition_overview_inline" {...commercialContext}/></div>}
   {section==='overview'&&currentSeason&&<div className="mb-6"><CommercialSponsorSlot placementKey="season_overview_inline" {...commercialContext}/></div>}
   {section==='fixtures'&&<div className="mb-6"><CommercialSponsorSlot placementKey="competition_fixtures_inline" {...commercialContext}/></div>}
   {section==='standings'&&<div className="mb-6"><CommercialSponsorSlot placementKey="competition_standings_inline" {...commercialContext}/></div>}
   {(section==='overview'||section==='registration')&&completed&&<FinishedSeasonOverview tournament={current||{}} season={currentSeason||{}} matches={currentTournamentMatches} teams={teams} players={players} hall={hall} history={history} sport={d.sport||current?.sport} pageLight={pageLight} brand={brand} onSection={setSection}/>}
   {section==='overview'&&!completed&&<>
    <div className="mb-6 sm:flex sm:items-end sm:justify-between">
     <div>
      <p className="text-[9px] font-black uppercase tracking-[.18em]" style={{color:brand}}>COMPETITION HUB</p>
      <h2 className={`mt-2 text-2xl font-black sm:text-3xl ${pageLight?'text-[#111612]':'text-white'}`}>Explore {d.short_name||d.name}</h2>
     </div>
     <p className={`mt-2 max-w-xl text-xs leading-5 sm:mt-0 sm:text-right ${pageLight?'text-black/40':'text-white/40'}`}>Follow the fixtures, results, athletes and stories from this competition.</p>
    </div>

    {modules.length>0?<div className="grid grid-cols-2 gap-3 sm:grid-cols-2 lg:grid-cols-4">{modules.map(([k])=>{const I=icons[k]||Trophy;return <ModuleCard key={k} name={isIndividualCompetition&&k==='players'?'athletes':k} Icon={I} brand={brand} isPageLight={pageLight} onClick={()=>setSection(moduleSection(k))}/>})}</div>:<div className={`rounded-2xl border p-6 text-sm ${pageLight?'border-black/8 bg-white text-black/50':'border-white/10 bg-white/[.03] text-white/45'}`}>Competition modules are being configured.</div>}

    {d.data_status!=='connected'&&<div className={`mt-6 rounded-2xl border p-5 text-sm leading-6 ${pageLight?'border-amber-500/20 bg-amber-50 text-amber-900':'border-amber-400/20 bg-amber-500/10 text-amber-100'}`}>Competition information will appear as the organiser confirms the programme.</div>}
    <div className="mt-8 sm:hidden"><Link to="/discover" className={`inline-flex items-center gap-2 text-sm font-black ${pageLight?'text-[#111612]':'text-white'}`}>Browse all competitions <ArrowRight className="h-4 w-4"/></Link></div>
   </>}

   {!presentation.football&&['fixtures','results','standings','players'].includes(section)&&!(isScrabble&&section==='standings')&&!(isTableTennis&&section==='players')&&<SportPublicSection competitionId={d.source_id||d.id} tournamentId={tournamentId||null} sport={d.sport||current?.sport} section={section} matches={currentTournamentMatches} players={players} teams={teams} standings={standings} dark={!pageLight}/>}

   {isTableTennis&&(section==='players'||section==='overview'&&!completed)&&<RacketEventEntries competitionId={d.source_id||d.id} dark={!pageLight}/>}

   {presentation.football&&(section==='fixtures'||section==='results')&&<div><p className="text-[9px] font-black uppercase tracking-[.18em]" style={{color:brand}}>MATCH CENTRE</p><h2 className={`mt-2 mb-2 text-3xl font-black ${pageLight?'text-[#111612]':'text-white'}`}>{section==='fixtures'?'Fixtures':'Results'}</h2><p className={`mb-6 text-sm ${pageLight?'text-black/40':'text-white/40'}`}>{section==='fixtures'?'Open only the matchday you want to view.':'Completed matches across this competition.'}</p>{(section==='fixtures'?fixtures:results).length?<MatchdayList matches={section==='fixtures'?fixtures:results} teams={teams} pageLight={pageLight} brand={brand} isResult={section==='results'} dateLabel={dateLabel} collapsible={section==='fixtures'}/>:<EmptyPanel pageLight={pageLight}>No {section} have been published for this competition.</EmptyPanel>}</div>}

   {section==='standings'&&String(d.sport||current?.sport||'').toLowerCase()==='scrabble'&&<ScrabbleStandings competitionId={d.source_id||d.id} dark={!pageLight}/>}
   {['overview','standings'].includes(section)&&presentation.football&&<KnockoutBracket matches={currentTournamentMatches} pageLight={pageLight}/>}
   {section==='standings'&&presentation.football&&String(d.sport||current?.sport||'').toLowerCase()!=='scrabble'&&<div><p className="text-[9px] font-black uppercase tracking-[.18em]" style={{color:brand}}>CURRENT TABLE</p><h2 className={`mt-2 mb-6 text-3xl font-black ${pageLight?'text-[#111612]':'text-white'}`}>Standings</h2>{standings.length?(isGroupStage&&groups.length?<div className="space-y-5">{groups.map(g=>{const ids=new Set(groupTeams.filter(gt=>gt.group_id===g.id).map(gt=>gt.team_id));const rows=standings.filter(s=>sameGroup(s.group_name,g.group_name)||ids.has(s.team_id));return rows.length?<StandingTable key={g.id} rows={rows} teams={teams} label={g.group_name} pageLight={pageLight} brand={brand} qualificationCount={qualificationCount} sport={d.sport||current?.sport}/>:null})}</div>:<StandingTable rows={standings} teams={teams} label={nice(current?.tournament_type||'League table')} pageLight={pageLight} brand={brand} sport={d.sport||current?.sport}/>):<EmptyPanel pageLight={pageLight}>Standings have not been published yet.</EmptyPanel>}</div>}

   {section==='teams'&&<div><p className="text-[9px] font-black uppercase tracking-[.18em]" style={{color:brand}}>REGISTERED CLUBS</p><h2 className={`mt-2 mb-6 text-3xl font-black ${pageLight?'text-[#111612]':'text-white'}`}>Teams</h2>{teams.length?<div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{teams.map(t=>{const to=publicClubPath(t);const card=<Panel key={t.id} pageLight={pageLight}><div className="flex items-center gap-4">{t.logo_url?<img src={t.logo_url} alt="" className="h-14 w-14 rounded-xl object-contain bg-white p-1"/>:<div className="grid h-14 w-14 place-items-center rounded-xl" style={{background:alpha(brand,.12),color:brand}}><Shield className="h-6 w-6"/></div>}<div><h3 className={`font-black ${pageLight?'text-black':'text-white'}`}>{t.name}</h3><p className={`mt-1 text-xs ${pageLight?'text-black/40':'text-white/40'}`}>{t.home_town||t.captain_name||nice(t.registration_status)}</p></div></div></Panel>;return to?<Link key={t.id} to={to} className="block">{card}</Link>:card})}</div>:<EmptyPanel pageLight={pageLight}>No teams have been connected to this competition.</EmptyPanel>}</div>}

   {section==='players'&&presentation.football&&!isTableTennis&&<div><p className="text-[9px] font-black uppercase tracking-[.18em]" style={{color:brand}}>PLAYER LEADERBOARDS</p><h2 className={`mt-2 mb-6 text-3xl font-black ${pageLight?'text-[#111612]':'text-white'}`}>Player statistics</h2>{players.length?<PlayerLeaders players={players} teams={teams} pageLight={pageLight} brand={brand}/>:<EmptyPanel pageLight={pageLight}>No players have been published for the current competition tournament.</EmptyPanel>}</div>}

   {section==='fans'&&<FanLeagueBanner tournamentId={tournamentId} className="mb-6"/>}
   {section==='fans'&&<CompetitionFanZone tournamentId={tournamentId} competitionName={current?.name||d.name} football={!!presentation.football} brand={brand}/>}
   {section==='news'&&<div><p className="text-[9px] font-black uppercase tracking-[.18em]" style={{color:brand}}>LATEST STORIES</p><h2 className={`mt-2 mb-6 text-3xl font-black ${pageLight?'text-[#111612]':'text-white'}`}>News</h2>{news.length?<div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{news.map(n=><Link key={n.id} to={`/news/${n.slug||n.id}`}><Panel pageLight={pageLight}>{(n.cover_image_url||n.cover_image)&&<img src={n.cover_image_url||n.cover_image} alt="" className="mb-5 aspect-[16/9] w-full rounded-xl object-cover"/>}<p className="text-[9px] font-black uppercase tracking-[.14em]" style={{color:brand}}>{n.category||'Competition news'}</p><h3 className={`mt-2 text-lg font-black leading-6 ${pageLight?'text-black':'text-white'}`}>{n.title}</h3>{n.excerpt&&<p className={`mt-2 line-clamp-3 text-sm leading-6 ${pageLight?'text-black/45':'text-white/45'}`}>{n.excerpt}</p>}</Panel></Link>)}</div>:<EmptyPanel pageLight={pageLight}>No news has been linked to this competition.</EmptyPanel>}</div>}

   {section==='media'&&<div><p className="text-[9px] font-black uppercase tracking-[.18em]" style={{color:brand}}>COMPETITION GALLERY</p><h2 className={`mt-2 mb-6 text-3xl font-black ${pageLight?'text-[#111612]':'text-white'}`}>Media</h2>{media.length?<div className="grid grid-cols-2 gap-3 lg:grid-cols-3">{media.map(a=>{const src=a.thumbnail_url||a.url||a.external_url;return <a key={a.id} href={a.url||a.external_url||src} target="_blank" rel="noreferrer" className={`overflow-hidden rounded-2xl border ${pageLight?'border-black/8 bg-white':'border-white/10 bg-white/[.035]'}`}>{src?<img src={src} alt={a.caption||''} className="aspect-[4/3] w-full object-cover"/>:<div className="grid aspect-[4/3] place-items-center"><Image className="h-8 w-8" style={{color:brand}}/></div>}{a.caption&&<p className={`p-3 text-xs ${pageLight?'text-black/55':'text-white/55'}`}>{a.caption}</p>}</a>})}</div>:<EmptyPanel pageLight={pageLight}>No media has been linked to this competition.</EmptyPanel>}</div>}

   {section==='history'&&<div><p className="text-[9px] font-black uppercase tracking-[.18em]" style={{color:brand}}>PAST SEASONS</p><h2 className={`mt-2 mb-6 text-3xl font-black ${pageLight?'text-[#111612]':'text-white'}`}>{d.name} history</h2>{(()=>{const ended=new Set(['ended','completed','finished','archived','closed']);const canonical=[...history].filter(x=>ended.has(String(x.status||'').toLowerCase())||x.champion_team||x.champion_team_name);const seen=new Set();const rows=canonical.filter(x=>{const key=x.season_id||x.id||`${x.season_year||x.year}:${x.tournament_id||''}`;if(seen.has(key))return false;seen.add(key);return true}).sort((a,b)=>Number(b.season_year||b.year||0)-Number(a.season_year||a.year||0));return rows.length?<div className="space-y-3">{rows.map((s,i)=>{const champion=s.champion_team||s.champion_team_name;const year=s.season_year||s.year;const seasonKey=s.season_id||s.id;const tournamentPath=publicSeasonPath(s,d);return <Panel key={seasonKey||i} pageLight={pageLight}><div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between"><div><p className="text-xs font-black uppercase tracking-[.14em]" style={{color:brand}}>{year||'Season archive'}</p><h3 className={`mt-1 text-xl font-black ${pageLight?'text-black':'text-white'}`}>{s.season_label||s.season_name||s.name||`Season ${year}`}</h3><p className={`mt-2 text-sm ${pageLight?'text-black/45':'text-white/45'}`}>{[champion&&`Champion: ${champion}`,s.runner_up_team&&`Runner-up: ${s.runner_up_team}`,presentation.football&&s.top_scorer_name&&`Top scorer: ${s.top_scorer_name}${s.top_scorer_goals?` (${s.top_scorer_goals})`:''}`].filter(Boolean).join(' · ')||nice(s.status)}</p></div>{tournamentPath?<Link to={tournamentPath} className="inline-flex items-center gap-2 text-sm font-black" style={{color:brand}}>View season <ArrowRight className="h-4 w-4"/></Link>:<span className="text-sm text-gray-500">Tournament archive unavailable</span>}</div></Panel>})}</div>:<EmptyPanel pageLight={pageLight}>No completed season history has been published yet.</EmptyPanel>})()}</div>}

   {section==='hall'&&<div><p className="text-[9px] font-black uppercase tracking-[.18em]" style={{color:brand}}>LEGACY</p><h2 className={`mt-2 mb-6 text-3xl font-black ${pageLight?'text-[#111612]':'text-white'}`}>Hall of Fame</h2>{hall.length?<HallOfFameGrid hall={hall} pageLight={pageLight} brand={brand}/>:<EmptyPanel pageLight={pageLight}>Hall of Fame records appear here when a season is archived.</EmptyPanel>}</div>}

   {section==='registration'&&!completed&&<div><p className="text-[9px] font-black uppercase tracking-[.18em]" style={{color:brand}}>JOIN THE COMPETITION</p><h2 className={`mt-2 mb-6 text-3xl font-black ${pageLight?'text-[#111612]':'text-white'}`}>Registration</h2><Panel pageLight={pageLight}>{current?<><div className="grid gap-3 rounded-2xl bg-[#08100b] p-3 sm:grid-cols-3"><Detail Icon={Bell} label="Status" value={current.registration_open?'Registration open':'Registration closed'} brand={brand}/><Detail Icon={Banknote} label="Fee" value={money(current.registration_fee)} brand={brand}/><Detail Icon={Users} label="Places" value={`${current.team_count||0} of ${current.max_teams||'open'}`} brand={brand}/></div><p className={`mt-5 text-sm leading-6 ${pageLight?'text-black/50':'text-white/50'}`}>Registration applies to {current.name}, the current season of {d.name}.</p>{current.registration_open?<Link to={`/tournament/register?id=${current.id}`} className="mt-5 inline-flex items-center gap-2 rounded-xl px-5 py-3 text-sm font-black text-black" style={{background:brand}}>Register a team <ArrowRight className="h-4 w-4"/></Link>:<p className={`mt-5 text-sm font-bold ${pageLight?'text-black/55':'text-white/55'}`}>Team registration is not currently open.</p>}</>:<p className={pageLight?'text-black/45':'text-white/45'}>No current season is accepting registrations.</p>}</Panel></div>}

   {section==='about'&&<div><p className="text-[9px] font-black uppercase tracking-[.18em]" style={{color:brand}}>COMPETITION IDENTITY</p><h2 className={`mt-2 mb-6 text-3xl font-black ${pageLight?'text-[#111612]':'text-white'}`}>About {d.short_name||d.name}</h2><div className="grid gap-4 lg:grid-cols-3"><Panel pageLight={pageLight}><Info className="h-6 w-6" style={{color:brand}}/><p className={`mt-5 text-sm leading-7 ${pageLight?'text-black/60':'text-white/60'}`}>{d.description||'Official competition information will be published here.'}</p></Panel><Panel pageLight={pageLight}><Landmark className="h-6 w-6" style={{color:brand}}/><div className={`mt-5 space-y-3 text-sm ${pageLight?'text-black/55':'text-white/55'}`}><p>Sport: {nice(d.sport||'To be confirmed')}</p>{d.founded_year&&<p>Founded: {d.founded_year}</p>}{d.organizer_name&&<p>Organizer: {d.organizer_name}</p>}{d.venue_name&&<p>Main venue: {d.venue_name}</p>}</div></Panel><Panel pageLight={pageLight}><Shield className="h-6 w-6" style={{color:brand}}/><h3 className={`mt-5 font-black ${pageLight?'text-black':'text-white'}`}>Competition rules</h3><p className={`mt-2 whitespace-pre-line text-sm leading-6 ${pageLight?'text-black/50':'text-white/50'}`}>{d.rules||'Rules will be published by the competition organizer.'}</p></Panel></div></div>}

   {section==='contact'&&<div><p className="text-[9px] font-black uppercase tracking-[.18em]" style={{color:brand}}>ORGANIZER</p><h2 className={`mt-2 mb-6 text-3xl font-black ${pageLight?'text-[#111612]':'text-white'}`}>About and contact</h2><Panel pageLight={pageLight}><Mail className="h-7 w-7" style={{color:brand}}/><div className={`mt-5 space-y-3 text-sm ${pageLight?'text-black/55':'text-white/55'}`}><OrganizerContact data={d} brand={brand}/></div></Panel></div>}
   </section>
  </main>
 </div>
}
