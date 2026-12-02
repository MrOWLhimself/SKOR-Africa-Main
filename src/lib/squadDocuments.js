import { loadJsPDF } from './pdfAssets';
/* global fetch, btoa */
// jsPDF is loaded on first use so pages only download it when a document is generated.
let jsPDF;
async function loadPdfEngine(){ if(!jsPDF) jsPDF=(await loadJsPDF()).jsPDF; return jsPDF; }

let fontFiles;
async function createPdf(){
 await loadPdfEngine();
 if(!fontFiles)fontFiles=Promise.all(['/fonts/SkorSans.ttf','/fonts/SkorSans-Bold.ttf'].map(async url=>{
  const response=await fetch(url);if(!response.ok)throw new Error('PDF fonts could not load. Please retry.');
  const bytes=new Uint8Array(await response.arrayBuffer());let binary='';for(let i=0;i<bytes.length;i+=8192)binary+=String.fromCharCode(...bytes.subarray(i,i+8192));return btoa(binary);
 })).catch(error=>{fontFiles=null;throw error;});
 const fonts=await fontFiles,doc=new jsPDF({unit:'mm',format:'a4',compress:true});
 doc.addFileToVFS('SkorSans.ttf',fonts[0]);doc.addFont('SkorSans.ttf','SkorSans','normal');
 doc.addFileToVFS('SkorSans-Bold.ttf',fonts[1]);doc.addFont('SkorSans-Bold.ttf','SkorSans','bold');return doc;
}
const text=v=>v==null?'':String(v);
const name=p=>text(p.display_name||p.player_name||p.full_name||'Unnamed player');
// Match-day number differs from the registered one (kit change): show "(reg. #8)" so officials can match the ID card.
const regNote=p=>{const now=p.jersey_number==null||p.jersey_number===''?null:Number(p.jersey_number),reg=p.registered_jersey_number==null||p.registered_jersey_number===''?null:Number(p.registered_jersey_number);return reg!=null&&now!=null&&reg!==now?` (reg. #${reg})`:'';};
export const KIT_LABELS={home:'Home kit',away:'Away kit',alternate:'Alternate kit',bibs:'Bibs / changed numbers'};
const number=p=>p.jersey_number==null?'':String(p.jersey_number);
export function squadRows(players=[]){
 const blocked=new Set(['inactive','released','transferred','transferred_out','rejected','withdrawn']);
 return players.filter(p=>!p.transferred_out_at&&![p.status,p.registration_status].some(s=>blocked.has(text(s).toLowerCase())))
  .sort((a,b)=>(Number(a.jersey_number??9999)-Number(b.jersey_number??9999))||name(a).localeCompare(name(b)));
}
export function lineupRows(players=[]){
 const seen=new Set();
 return players.filter(p=>{
  const key=p.tournament_player_id||p.profile_id||p.player_id||name(p).trim().toLowerCase();
  if(seen.has(key))return false;seen.add(key);return true;
 }).sort((a,b)=>(Number(a.order_index??999)-Number(b.order_index??999))||(Number(a.jersey_number??999)-Number(b.jersey_number??999))||name(a).localeCompare(name(b)));
}
function heading(doc,label,title,subtitle,detail=''){
 doc.setFillColor(15,22,18);doc.rect(0,0,210,22,'F');
 doc.setFillColor(191,254,0);doc.rect(0,22,210,1.4,'F');
 doc.setFont('SkorSans','bold');doc.setFontSize(16);doc.setTextColor(191,254,0);doc.text('SKOR AFRICA',12,14);
 doc.setFontSize(7);doc.setTextColor(255);doc.text('COMPETITION DOCUMENTS',198,10,{align:'right'});
 doc.setFont('SkorSans','normal');doc.text('skor.africa',198,16,{align:'right'});
 doc.setTextColor(35,112,73);doc.setFont('SkorSans','bold');doc.setFontSize(8);doc.text(label.toUpperCase(),12,32);
 doc.setTextColor(20);doc.setFontSize(16);const lines=doc.splitTextToSize(title,186);doc.text(lines,12,41);
 let y=41+lines.length*6;doc.setFont('SkorSans','normal');doc.setFontSize(9);
 for(const item of [subtitle,detail].filter(Boolean)){const rows=doc.splitTextToSize(item,186);doc.text(rows,12,y);y+=rows.length*4.2+1;}
 doc.setDrawColor(205,215,208);doc.line(12,y+1,198,y+1);return y+9;
}
function finish(doc,reference='Exported snapshot'){
 const total=doc.getNumberOfPages();
 for(let i=1;i<=total;i++){
  doc.setPage(i);doc.setDrawColor(190,205,195);doc.line(12,281,198,281);doc.setFont('SkorSans','normal');doc.setFontSize(6);doc.setTextColor(100);
  doc.text(`${reference} | Generated ${new Date().toISOString().slice(0,16).replace('T',' ')} UTC`,12,286,{maxWidth:158});
  doc.text(`skor.africa | ${i}/${total}`,198,286,{align:'right'});
 }
 return doc;
}
function section(doc,label,x,y,w){doc.setFillColor(238,244,229);doc.rect(x,y,w,7,'F');doc.setFont('SkorSans','bold');doc.setFontSize(8);doc.setTextColor(20);doc.text(label,x+2,y+4.7);return y+9;}
export async function buildTeamPlayerListPdf({team,tournament,players}){
 const doc=await createPdf();const rows=squadRows(players);
 const header=()=>{let y=heading(doc,'Player registration list',team.name||'Team',tournament?.name||'Competition',`${rows.length} registered squad players`);doc.setFontSize(8);doc.text('Shirt',13,y);doc.text('Player',31,y);doc.text('Position',157,y);doc.line(12,y+2,198,y+2);return y+8;};
 let y=header();
 for(const p of rows){
  doc.setFont('SkorSans','normal');doc.setFontSize(10);const lines=doc.splitTextToSize(name(p),120);doc.setFontSize(8);const position=doc.splitTextToSize(text(p.position),40);const h=Math.max(8,lines.length*4.6+3,position.length*3.8+3);doc.setFontSize(10);
  if(y+h>278){doc.addPage();y=header();}
  doc.text(number(p),13,y);doc.text(lines,31,y);doc.setFontSize(8);doc.text(position,157,y);doc.setDrawColor(220);doc.line(12,y+h-4,198,y+h-4);y+=h;
 }
 if(!rows.length){doc.setFontSize(10);doc.text('No registered squad players recorded.',12,y);}
 return finish(doc,'Team registration snapshot. Blank shirt fields mean no number was supplied.');
}
export async function buildMatchStartListPdf(payload,registry={}){
 const doc=await createPdf();const m=payload.match||{};
 const teams=['home','away'].map(side=>{
  const team=(payload.lineup?.teams||[]).find(t=>t.team_id===m[`${side}_team_id`])||{};
  const players=lineupRows(team.players||[]);const known=players.some(p=>p.is_starting===true);
  const tokens=[];
  if(known){
   tokens.push({heading:'Starting lineup'},...players.filter(p=>p.is_starting).map(p=>({player:p})),{heading:'Substitutes'},...players.filter(p=>!p.is_starting).map(p=>({player:p})));
  }else tokens.push({heading:players.length?'Match squad - starters not supplied':'Lineup not submitted'},...players.map(p=>({player:p})));
  tokens.push({heading:'Team officials'});
  const officials=(payload.teamOfficials||[]).filter(o=>o.team_id===m[`${side}_team_id`]&&(!o.status||['active','approved','confirmed'].includes(String(o.status).toLowerCase())));
  tokens.push(...(officials.length?officials.map(o=>({line:`${o.full_name||'Name not supplied'} - ${o.role||'Official'}`})):[{line:'None recorded'}]));
  const kit=(payload.kits||{})[m[`${side}_team_id`]];
  return {name:m[`${side}_team_name`]||side,status:text(team.status||'NOT_SUBMITTED').replaceAll('_',' ')+(kit&&kit!=='home'?` | ${KIT_LABELS[kit]||kit}`:''),tokens,index:0};
 });
 const title=`${m.home_team_name||'Home'} vs ${m.away_team_name||'Away'}`;
 const subtitle=[payload.tournament?.name,payload.season?.name,m.round_name||m.stage].filter(Boolean).join(' | ');
 const detail=[m.match_date||'Date TBA',m.match_time||'Kickoff TBA',m.venue||'Venue TBA'].join(' | ');
 let lastY=0;
 do{
  const top=heading(doc,'Match start list',title,subtitle,detail);lastY=top;
  teams.forEach((t,i)=>{
   const x=12+i*98,w=88;let y=top;
   doc.setFont('SkorSans','bold');doc.setFontSize(10);const lines=doc.splitTextToSize(t.name,w);doc.text(lines,x,y);y+=lines.length*4.6+2;
   doc.setFont('SkorSans','normal');doc.setFontSize(7);doc.text(`Status: ${t.status}`,x,y);y+=5;
   while(t.index<t.tokens.length){
    const token=t.tokens[t.index];let content='',lines=[],h=9;
    if(!token.heading){
     content=token.player?`${name(token.player)}${regNote(token.player)}${token.player.is_captain?' (C)':''}${token.player.is_goalkeeper||/^(gk|goalkeeper)$/i.test(token.player.position||'')?' (GK)':''}`:token.line;
     doc.setFont('SkorSans','normal');doc.setFontSize(9);lines=doc.splitTextToSize(content,token.player?w-12:w-2);h=Math.max(6,lines.length*4+2);
    }
    if(y+h+(token.heading?7:0)>266)break;
    if(token.heading)y=section(doc,token.heading,x,y,w);
    else{doc.setFont('SkorSans','normal');doc.setFontSize(9);if(token.player)doc.text(number(token.player),x+1,y+3);doc.text(lines,x+(token.player?12:1),y+3);doc.setDrawColor(225);if(token.player)doc.line(x,y+h-1,x+w,y+h-1);y+=h;}
    t.index++;
   }
   lastY=Math.max(lastY,y);
  });
  if(teams.some(t=>t.index<t.tokens.length))doc.addPage();
 }while(teams.some(t=>t.index<t.tokens.length));
 let y=lastY+6;
 const officials=payload.matchOfficials||[];
 if(y+16>274){doc.addPage();y=heading(doc,'Match start list',title,subtitle,detail);}
 y=section(doc,'Match officials',12,y,186);
 if(!officials.length){doc.setFont('SkorSans','normal');doc.setFontSize(9);doc.text('None recorded',13,y+3);}
 for(const o of officials){
  doc.setFont('SkorSans','normal');doc.setFontSize(9);const role=doc.splitTextToSize(text(o.role).replaceAll('_',' '),62),official=doc.splitTextToSize(o.official_display_name||o.full_name||'Name not supplied',116);const h=Math.max(role.length,official.length)*4.5+3;
  if(y+h>277){doc.addPage();y=heading(doc,'Match officials',title,subtitle);}
  doc.text(role,13,y+3);doc.text(official,78,y+3);y+=h;
 }
 return finish(doc,registry.verification_code?`Document ${registry.verification_code} | v${registry.version}`:'Lineup snapshot. Draft selections may change.');
}
