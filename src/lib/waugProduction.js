export const WAUG_BASE='/waug2026';
export const waugSections=['home','schedule','results','live','sports','medals','institutions','athletes','records','news','about'];
export function lagosDate(now=new Date()){return new Intl.DateTimeFormat('en-CA',{timeZone:'Africa/Lagos',year:'numeric',month:'2-digit',day:'2-digit'}).format(now);}
export function gamesState(game,now=new Date()){
 if(game?.status==='completed')return 'Games completed';
 if(!game?.start_date||!game?.end_date)return 'Games programme';
 game={...game,start_date:game.competition_start_date||game.start_date,end_date:game.closing_date||game.end_date};
 const today=lagosDate(now),day=86400000;
 if(today<game.start_date){const n=Math.round((Date.parse(game.start_date)-Date.parse(today))/day);return `Starts in ${n} ${n===1?'day':'days'}`;}
 if(today>game.end_date)return 'Games completed';
 return `Games Day ${Math.round((Date.parse(today)-Date.parse(game.start_date))/day)+1}`;
}
export function waugRoute(path){const p=path.replace(/^\/competition\/waug-2026/,'/waug2026').split('/').filter(Boolean);const key=p[1]||'home';const aliases={media:'news',operations:'admin',integrations:'about',data:'about','mascot-logo':'about'};return {section:aliases[key]||key,detail:p[2]||null,module:p[3]||null};}
export function resultIsOfficial(e){return e?.verification_status==='official'&&!!e.published_at;}
export function resultText(e){return e?.result_text||(e?.home_score!=null&&e?.away_score!=null?`${e.home_score} - ${e.away_score}`:'');}
export const label=value=>String(value||'').replaceAll('_',' ').replace(/^./,c=>c.toUpperCase());
export const eventName=e=>e.event_type==='individual'&&['tennis','scrabble'].includes(e.sport_slug)&&e.title?e.title:e.home_name&&e.away_name?`${e.home_name} vs ${e.away_name}`:e.title;
