import {buildMatchStartListPdf} from './squadDocuments';
import {buildRefereeMatchReport} from './refereeReportPdf';
import {loadJsPDF,pdfImage,pdfQr,imageAlias} from './pdfAssets';
// jsPDF is loaded on first use so pages only download it when a document is generated.
let jsPDF;
export async function loadPdfEngine(){ if(!jsPDF) jsPDF=(await loadJsPDF()).jsPDF; return jsPDF; }

// Blank coach slips can be printed before lineups are locked.
export async function buildSubstitutionRequestPdf(match) {
  await loadPdfEngine();
  const doc=new jsPDF({unit:'mm',format:'a4',compress:true});
  const fixture=`${match.home_team_name||'Home'} vs ${match.away_team_name||'Away'}`;
  for(let i=0;i<3;i++) {
    const y=12+i*91;
    doc.setDrawColor(90);doc.rect(12,y,186,84);
    doc.setFont('helvetica','bold');doc.setFontSize(13);doc.text('SKOR AFRICA - SUBSTITUTION REQUEST',18,y+9);
    doc.setFont('helvetica','normal');doc.setFontSize(9);
    doc.text(doc.splitTextToSize(fixture,174).slice(0,2),18,y+16);
    doc.text(`Date: ${safe(match.match_date,'__________')}   Kickoff: ${safe(match.match_time,'__________')}`,18,y+27);
    doc.text('Team: __________________________________   Minute / period: __________',18,y+37);
    doc.text('PLAYER OUT: ____________________________________   Shirt: __________',18,y+48);
    doc.text('PLAYER IN: ______________________________________   Shirt: __________',18,y+59);
    doc.text('Coach signature: __________________   Official approval: __________________',18,y+71);
    doc.setFontSize(7);doc.text('Hand to the match official. Entry is subject to approval and competition rules.',18,y+79);
  }
  doc.setFontSize(7);doc.text('Print A4 at 100% scale. Cut between slips. Keep the approved copy for the match record.',12,292);
  return doc;
}

export async function buildRecordedAnalysisPdf(payload) {
  await loadPdfEngine();
  const doc=new jsPDF({unit:'mm',format:'a4',compress:true});
  doc.setFont('helvetica','bold');doc.setFontSize(16);doc.text('RECORDED MATCH ANALYSIS',14,18);
  doc.setFontSize(10);doc.text(doc.splitTextToSize(`${payload.match.home_team_name} vs ${payload.match.away_team_name}`,182),14,27);
  doc.setFont('helvetica','normal');doc.setFontSize(9);
  doc.text('Untimed observations. Partial coverage; counts are minimum recorded actions.',14,40);
  doc.text('Unrecorded actions are unknown. Official goals and cards are listed separately.',14,46);
  let y=55;
  for(const r of payload.analysis||[]) {
    y=ensure(doc,y,24);
    const team=r.team_id===payload.match.home_team_id?payload.match.home_team_name:payload.match.away_team_name;
    doc.setFont('helvetica','bold');doc.setFontSize(9);doc.text(doc.splitTextToSize(`${r.player} - ${team}`,182),14,y);
    doc.setFont('helvetica','normal');doc.text(`${r.statistic}: ${r.count}   |   Time not recorded`,14,y+8);
    doc.setFontSize(7);doc.text(`Source: ${r.reference}`,14,y+13);y+=23;
  }
  if(!(payload.analysis||[]).length){doc.text('No saved paper-sheet observations were found for this match.',14,y);y+=10;}
  if(payload.detailReport){
    y=section(doc,'Timed analytical actions (partial coverage)',y);
    doc.setFontSize(8);doc.setFont('helvetica','normal');const notes=doc.splitTextToSize('Recorded actions only. These observations do not change the official score. Unrecorded actions are unknown.',182);y=ensure(doc,y,14);doc.text(notes,14,y);y+=14;
    y=table(doc,['Player','Shots / on target','Passes / completed','Accuracy'],(payload.detailReport.players||[]).map(p=>[p.player_name,`${p.shots??"Unknown"} / ${p.shots_on_target??"Unknown"}`,`${p.passes_attempted??"Unknown"} / ${p.passes_completed??"Unknown"}`,p.pass_accuracy==null?'Unknown':`${p.pass_accuracy}%`]),y,[70,37,45,30]);
    y=section(doc,'Goalkeeper intervals',y);
    y=table(doc,['Goalkeeper','From (min)','To (min)','Recorded conceded'],(payload.detailReport.goalkeepers||[]).map(g=>[g.player_name,(g.from_second/60).toFixed(1),(g.to_second/60).toFixed(1),g.goals_conceded]),y,[70,30,30,52]);
  }
  y=ensure(doc,y,18);doc.setFontSize(11);doc.setFont('helvetica','bold');doc.text('Official match events',14,y);y+=8;
  for(const e of payload.events||[]) {
    if(!['approved','confirmed'].includes(String(e.status||'').toLowerCase()))continue;
    const text=`${e.minute==null?'Time unknown':e.minute+" min"} - ${String(e.event_type||'').replaceAll('_',' ')} - ${e.player_name||e.team_name||''}`;
    const lines=doc.splitTextToSize(text,182);y=ensure(doc,y,lines.length*4+5);doc.setFont('helvetica','normal');doc.setFontSize(9);doc.text(lines,14,y);y+=lines.length*4+4;
  }
  addPageNumber(doc);return doc;
}

const safe=(v,d='—')=>v===null||v===undefined||v===''?d:String(v);
const fmtDate=v=>{if(!v)return '—';try{return new Date(v).toLocaleDateString(undefined,{year:'numeric',month:'short',day:'numeric'});}catch{return String(v)}};
const fmtDateTime=v=>{if(!v)return '—';try{return new Date(v).toLocaleString();}catch{return String(v)}};

function imageData(url){return pdfImage(url);}
function addPageNumber(doc){const n=doc.getNumberOfPages();for(let i=1;i<=n;i++){doc.setPage(i);const w=doc.internal.pageSize.getWidth();const h=doc.internal.pageSize.getHeight();doc.setFontSize(7);doc.setTextColor(90);doc.text(`SKOR Africa • Page ${i} of ${n}`,14,h-8);doc.text('skor.africa',w-14,h-8,{align:'right'});}}
function ensure(doc,y,needed=10){if(y+needed>280){doc.addPage();return 18;}return y;}
function line(doc,label,value,x,y,w=82){doc.setFont('helvetica','bold');doc.setFontSize(7);doc.setTextColor(80);doc.text(label.toUpperCase(),x,y);doc.setFont('helvetica','normal');doc.setFontSize(9);doc.setTextColor(0);const lines=doc.splitTextToSize(safe(value),w);doc.text(lines,x,y+4);return y+4+lines.length*4.2;}
function section(doc,title,y){y=ensure(doc,y,12);doc.setFillColor(235,238,240);doc.rect(14,y-4,182,8,'F');doc.setFont('helvetica','bold');doc.setFontSize(9);doc.setTextColor(0);doc.text(title.toUpperCase(),17,y+1);return y+9;}
function table(doc,headers,rows,y,widths){const ws=widths||headers.map(()=>182/headers.length);const total=ws.reduce((sum,w)=>sum+w,0);const header=()=>{doc.setFillColor(235,238,240);doc.rect(14,y-4,total,7,'F');doc.setFont('helvetica','bold');doc.setFontSize(7);let x=14;headers.forEach((h,i)=>{doc.text(String(h),x+1,y);x+=ws[i]});y+=6;doc.setFont('helvetica','normal');};header();for(const row of rows){if(y>278){doc.addPage();y=18;header();}let x=14;doc.setFontSize(7);row.forEach((v,i)=>{const t=doc.splitTextToSize(safe(v,''),Math.max(8,ws[i]-2))[0]||'';doc.text(t,x+1,y);x+=ws[i]});doc.setDrawColor(220);doc.line(14,y+2,196,y+2);y+=5;}return y+2;}
async function header(doc,payload){const t=payload.tournament||{};const logo=await imageData(t.logo_url);const pageWidth=doc.internal.pageSize.getWidth();doc.setFillColor(10,13,15);doc.rect(0,0,pageWidth,34,'F');doc.setTextColor(191,254,0);doc.setFont('helvetica','bold');doc.setFontSize(12);doc.text('SKOR AFRICA',14,12);doc.setTextColor(255);doc.setFontSize(16);doc.text(safe(t.name,'Competition'),14,22,{maxWidth:135});doc.setFontSize(7);doc.setFont('helvetica','normal');doc.text('OFFICIAL COMPETITION DOCUMENT',14,28);if(logo)try{doc.addImage(logo,'PNG',pageWidth-41,5,25,25,imageAlias(logo))}catch(error){console.warn('[SKOR recovery] src/lib/documentPdf.js', error)}
}
async function addSponsorStrip(doc,payload,y){const sponsors=(payload.sponsors||[]).slice(0,6);if(!sponsors.length)return y;doc.setFontSize(6);doc.setTextColor(100);doc.text('PARTNERS',14,y);let x=42;for(const s of sponsors){const img=await imageData(s.logo_url);if(img){try{doc.addImage(img,'PNG',x,y-4,16,8);x+=20;}catch(error){console.warn('[SKOR recovery] src/lib/documentPdf.js', error)}}}return y+7;}

export async function buildOfficialMatchSheetPdf(payload,registry){
  await loadPdfEngine();
  const doc=new jsPDF({unit:'mm',format:'a4',compress:true});await header(doc,payload);let y=42;const m=payload.match||{};const season=payload.season?.name||payload.season?.year||m.season_id||'—';
  doc.setFont('helvetica','bold');doc.setFontSize(15);doc.setTextColor(0);doc.text('OFFICIAL MATCH SHEET',14,y);y+=8;
  y=await addSponsorStrip(doc,payload,y);
  const left=[['Season',season],['Round / Matchweek',m.round_name||m.stage||m.round_number],['Match ID',m.id],['Date',fmtDate(m.match_date)]];
  const right=[['Kickoff',m.match_time],['Venue',m.venue],['Generated',fmtDateTime(registry.generated_at)],['Document Ref',registry.verification_code]];
  let yl=y,yr=y;left.forEach(([a,b])=>yl=line(doc,a,b,14,yl,80));right.forEach(([a,b])=>yr=line(doc,a,b,110,yr,80));y=Math.max(yl,yr)+3;
  doc.setFont('helvetica','bold');doc.setFontSize(14);doc.text(`${safe(m.home_team_name,'Home')}  vs  ${safe(m.away_team_name,'Away')}`,105,y,{align:'center'});y+=8;

  const teams=payload.lineup?.teams||[];
  for(const team of teams){const teamName=team.team_id===m.home_team_id?m.home_team_name:m.away_team_name;y=section(doc,`${teamName} • Starting players`,y);const starters=(team.players||[]).filter(p=>p.is_starting);y=table(doc,['#','Player','Pos','C','GK'],starters.map(p=>[p.jersey_number,p.display_name,p.position,p.is_captain?'C':'',p.is_goalkeeper?'GK':'']),y,[14,104,32,16,16]);y=section(doc,`${teamName} • Substitutes`,y);const bench=(team.players||[]).filter(p=>p.is_substitute||!p.is_starting);y=table(doc,['#','Player','Pos'],bench.map(p=>[p.jersey_number,p.display_name,p.position]),y,[18,124,40]);const officials=(payload.teamOfficials||[]).filter(o=>o.team_id===team.team_id);if(officials.length){y=section(doc,`${teamName} • Team officials`,y);y=table(doc,['Name','Role'],officials.map(o=>[o.full_name,o.role]),y,[120,62]);}}

  y=section(doc,'Match officials',y);y=table(doc,['Role','Official'],(payload.matchOfficials||[]).map(o=>[o.role,o.full_name||o.user_email||'Assigned official']),y,[70,112]);
  const ev=payload.events||[];
  y=section(doc,'Goals',y);y=table(doc,['Min','Team','Scorer','Assist'],ev.filter(e=>['goal','penalty_goal','own_goal'].includes(String(e.event_type).toLowerCase())).map(e=>[e.minute,e.team_name||e.team_id,e.player_name,e.related_player_name]),y,[18,54,55,55]);
  y=section(doc,'Cards',y);y=table(doc,['Min','Team','Player','Card'],ev.filter(e=>['yellow_card','second_yellow','second_yellow_red','red_card','yellow','red'].includes(String(e.event_type).toLowerCase())).map(e=>[e.minute,e.team_name||e.team_id,e.player_name,e.event_type]),y,[18,54,70,40]);
  y=section(doc,'Substitutions',y);y=table(doc,['Min','Team','Player In','Player Out'],ev.filter(e=>String(e.event_type).toLowerCase()==='substitution').map(e=>[e.minute,e.team_name||e.team_id,e.player_name,e.related_player_name||e.metadata?.player_out_name]),y,[18,48,58,58]);

  y=section(doc,'Match conditions & notes',y);const fields=[['Pitch condition',m.pitch_condition||payload.matchMeta?.pitch_condition],['Weather',m.weather||payload.matchMeta?.weather],['Attendance',m.attendance],['Notes',payload.matchMeta?.notes],['Referee comments',payload.matchMeta?.referee_comments]];for(const [a,b] of fields)y=line(doc,a,b,14,y,176)+2;
  y=section(doc,'Signatures',y);y=ensure(doc,y,35);[['Home Team Representative',14],['Away Team Representative',76],['Referee',138]].forEach(([label,x])=>{doc.line(x,y+18,x+50,y+18);doc.setFontSize(7);doc.text(label,x,y+23)});y+=30;
  const verifyUrl=`${window.location.origin}/verify/${registry.verification_code}`;const qr=await pdfQr(verifyUrl);y=ensure(doc,y,44);if(qr)try{doc.addImage(qr,'PNG',14,y,32,32,imageAlias(qr))}catch(error){console.warn('[SKOR recovery] src/lib/documentPdf.js', error)}doc.setFont('helvetica','bold');doc.setFontSize(8);doc.text('VERIFY THIS DOCUMENT',52,y+7);doc.setFont('helvetica','normal');doc.setFontSize(7);doc.text(registry.verification_code,52,y+13);doc.text(`Version ${registry.version} • ${registry.status}`,52,y+19);doc.text(verifyUrl,52,y+25,{maxWidth:135});addPageNumber(doc);return doc;
}

export async function buildTabularDocumentPdf({title,tournament,rows=[],columns=[],registry,subtitle}){
  await loadPdfEngine();
  const doc=new jsPDF({unit:'mm',format:'a4',compress:true});await header(doc,{tournament});let y=43;doc.setFont('helvetica','bold');doc.setTextColor(0);doc.setFontSize(15);doc.text(title.toUpperCase(),14,y);y+=6;doc.setFont('helvetica','normal');doc.setFontSize(8);doc.setTextColor(90);doc.text(subtitle||`Generated ${fmtDateTime(registry.generated_at)}`,14,y);y+=10;const headers=columns.map(c=>c.label);const width=182/Math.max(1,columns.length);y=table(doc,headers,rows.map((r,ri)=>columns.map(c=>typeof c.value==='function'?c.value(r,ri):r[c.value||c.key])),y,headers.map(()=>width));y=ensure(doc,y,40);const verifyUrl=`${window.location.origin}/verify/${registry.verification_code}`;doc.setFontSize(7);doc.setTextColor(80);doc.text(`Document ${registry.verification_code} • Version ${registry.version} • ${registry.status}`,14,y+8);doc.text(verifyUrl,14,y+13);addPageNumber(doc);return doc;
}

export function pdfToBlob(doc){return doc.output('blob');}
export function savePdf(doc,filename){doc.save(filename);}

export async function buildMembershipCardsPdf({tournament,players=[],registry}){
  await loadPdfEngine();
  const doc=new jsPDF({unit:'mm',format:'a4',compress:true});await header(doc,{tournament});let x=14,y=42;const cardW=86,cardH=54,gapX=10,gapY=8;for(let i=0;i<players.length;i++){const p=players[i];if(i>0&&i%8===0){doc.addPage();await header(doc,{tournament});x=14;y=42;}const col=i%2,row=Math.floor((i%8)/2);x=14+col*(cardW+gapX);y=42+row*(cardH+gapY);doc.setDrawColor(170);doc.roundedRect(x,y,cardW,cardH,3,3);doc.setFillColor(10,13,15);doc.roundedRect(x,y,cardW,12,3,3,'F');doc.setTextColor(191,254,0);doc.setFont('helvetica','bold');doc.setFontSize(7);doc.text('SKOR AFRICA',x+4,y+7);doc.setTextColor(0);doc.setFontSize(11);doc.text(safe(p.display_name,'Player'),x+4,y+22,{maxWidth:56});doc.setFont('helvetica','normal');doc.setFontSize(7);doc.text(`${safe(p.team_name,'Team')} • ${safe(p.position,'Player')}`,x+4,y+29,{maxWidth:56});doc.text(`Shirt: ${safe(p.jersey_number)}  ID: ${safe(p.id).slice(0,12).toUpperCase()}`,x+4,y+35,{maxWidth:56});doc.text(safe(tournament.name),x+4,y+42,{maxWidth:56});doc.setFontSize(5.5);doc.setTextColor(90);doc.text(registry.verification_code,x+4,y+49);const qr=await pdfQr(`${window.location.origin}/verify/${registry.verification_code}`);if(qr)try{doc.addImage(qr,'PNG',x+64,y+19,17,17,imageAlias(qr))}catch(error){console.warn('[SKOR recovery] src/lib/documentPdf.js', error)}}
  addPageNumber(doc);return doc;
}

export async function buildScoreSheetPdf({tournament,matches=[],registry}){
  await loadPdfEngine();
  const doc=new jsPDF({unit:'mm',format:'a4',compress:true});for(let i=0;i<Math.max(1,matches.length);i++){if(i>0)doc.addPage();await header(doc,{tournament});const m=matches[i]||{};let y=43;doc.setFont('helvetica','bold');doc.setTextColor(0);doc.setFontSize(15);doc.text('BLANK MATCH SCORE SHEET',14,y);y+=10;[['Match',`${safe(m.home_team_name,'Home Team')} vs ${safe(m.away_team_name,'Away Team')}`],['Date / Time',`${safe(m.match_date)} • ${safe(m.match_time)}`],['Venue',m.venue],['Round',m.round_name||m.stage]].forEach(([a,b])=>{y=line(doc,a,b,14,y,175)+2});y=section(doc,'Score',y);doc.setFontSize(22);doc.text(`${safe(m.home_team_name,'HOME')}   ____  -  ____   ${safe(m.away_team_name,'AWAY')}`,105,y+10,{align:'center',maxWidth:180});y+=22;for(const title of ['Goals','Cards','Substitutions']){y=section(doc,title,y);y=table(doc,['Min','Team','Player','Details'],Array.from({length:6},()=>['','','','']),y,[18,45,60,59]);}y=section(doc,'Officials & Signatures',y);y=ensure(doc,y,40);[['Referee',14],['Home Rep.',76],['Away Rep.',138]].forEach(([a,x])=>{doc.line(x,y+18,x+50,y+18);doc.setFontSize(7);doc.text(a,x,y+23)});doc.setFontSize(6);doc.setTextColor(90);doc.text(`${registry.verification_code} • Version ${registry.version}`,14,281);}
  addPageNumber(doc);return doc;
}

export async function buildVerifiedMatchDocumentPdf({type,payload,registry}){
  await loadPdfEngine();
  const doc=new jsPDF({unit:'mm',format:'a4',compress:true});await header(doc,payload);let y=42;const m=payload.match||{};const v=payload.verification||{};const titles={OFFICIAL_MATCH_SHEET:'OFFICIAL MATCH SHEET',MATCH_REPORT:'OFFICIAL MATCH REPORT',STATISTICS_REPORT:'MATCH STATISTICS REPORT',VERIFICATION_CERTIFICATE:'MATCH VERIFICATION CERTIFICATE',REFEREE_MATCH_REPORT:'REFEREE MATCH REPORT',MATCH_OFFICIALS_SHEET:'MATCH OFFICIALS SHEET',INCIDENT_REPORT:'INCIDENT REPORT'};doc.setTextColor(0);doc.setFont('helvetica','bold');doc.setFontSize(15);doc.text(titles[type]||type.replaceAll('_',' '),14,y);y+=9;doc.setFontSize(13);doc.text(`${safe(m.home_team_name)} ${safe(m.home_score,0)} - ${safe(m.away_score,0)} ${safe(m.away_team_name)}`,14,y);y+=9;[['Competition',payload.tournament?.name],['Match ID',m.id],['Date',fmtDate(m.match_date)],['Venue',m.venue],['Verification',v.verification_status],['Revision',v.current_revision],['Generated',fmtDateTime(registry.generated_at)],['Document ref',registry.verification_code]].forEach(([a,b])=>{y=line(doc,a,b,14,y,176)+1});
  if(type==='OFFICIAL_MATCH_SHEET'){
    const teams=payload.lineup?.teams||[];
    for(const side of teams){
      const teamName=side.team_id===m.home_team_id?m.home_team_name:side.team_id===m.away_team_id?m.away_team_name:side.team_id;
      y=section(doc,`${safe(teamName)} lineup`,y);
      const starters=(side.players||[]).filter(p=>p.is_starting);const bench=(side.players||[]).filter(p=>!p.is_starting);
      y=table(doc,['No.','Starting players','Role'],starters.map(p=>[p.jersey_number??'',p.display_name||p.player_name||p.player_id,[p.is_captain?'Captain':'',p.is_goalkeeper?'GK':''].filter(Boolean).join(' / ')]),y,[24,112,46]);
      y=section(doc,`${safe(teamName)} substitutes`,y);
      y=table(doc,['No.','Substitute'],bench.map(p=>[p.jersey_number??'',p.display_name||p.player_name||p.player_id]),y,[28,154]);
    }
    y=section(doc,'Match officials',y);y=table(doc,['Role','Official','Status'],(payload.assignments||[]).map(a=>[a.role,a.official_display_name||a.user_email||a.user_id,a.status]),y,[58,78,46]);
    y=section(doc,'Goals',y);y=table(doc,['Min','Team','Player','Assist'],(payload.events||[]).filter(e=>['goal','penalty_goal','own_goal'].includes(String(e.event_type).toLowerCase())).map(e=>[e.minute,e.team_name||e.team_id,e.player_name,e.related_player_name]),y,[18,50,58,56]);
    y=section(doc,'Cards',y);y=table(doc,['Min','Team','Player','Event'],(payload.events||[]).filter(e=>['yellow_card','second_yellow_red','red_card'].includes(String(e.event_type).toLowerCase())).map(e=>[e.minute,e.team_name||e.team_id,e.player_name,e.event_type]),y,[18,50,65,49]);
    y=section(doc,'Substitutions',y);y=table(doc,['Min','Team','Player in','Player out'],(payload.events||[]).filter(e=>String(e.event_type).toLowerCase()==='substitution').map(e=>[e.minute,e.team_name||e.team_id,e.player_name,e.related_player_name]),y,[18,50,57,57]);
    if(payload.refereeReport){y=section(doc,'Match conditions and referee summary',y);[['Pitch',payload.refereeReport.pitch_condition],['Weather',payload.refereeReport.weather],['Attendance',payload.refereeReport.attendance],['Comments',payload.refereeReport.referee_comments]].forEach(([a,b])=>{y=line(doc,a,b,14,y,176)+1});}
    y=section(doc,'Verification sign-offs',y);y=table(doc,['Role','Status','Signed at'],(payload.signoffs||[]).filter(s=>s.verification_revision===v.current_revision).map(s=>[s.role,s.status,fmtDateTime(s.signed_at)]),y,[55,45,82]);
  }
  if(type==='VERIFICATION_CERTIFICATE'){y=section(doc,'Certification',y);doc.setFontSize(11);doc.setFont('helvetica','normal');const txt=`This SKOR Africa record passed the competition's configured verification workflow for Revision ${safe(v.current_revision)}. This confirms platform verification only and does not imply certification by a governing body unless separately stated.`;doc.text(doc.splitTextToSize(txt,175),14,y);y+=22;y=section(doc,'Required sign-offs',y);y=table(doc,['Role','Status','Signed at'],(payload.signoffs||[]).map(s=>[s.role,s.status,fmtDateTime(s.signed_at)]),y,[55,45,82]);}
  if(type==='MATCH_REPORT'||type==='REFEREE_MATCH_REPORT'){y=section(doc,'Goals',y);y=table(doc,['Min','Team','Player','Assist'],(payload.events||[]).filter(e=>['goal','penalty_goal','own_goal'].includes(String(e.event_type).toLowerCase())).map(e=>[e.minute,e.team_name||e.team_id,e.player_name,e.related_player_name]),y,[18,50,58,56]);y=section(doc,'Cards & dismissals',y);y=table(doc,['Min','Team','Player','Event'],(payload.events||[]).filter(e=>['yellow_card','second_yellow_red','red_card'].includes(String(e.event_type).toLowerCase())).map(e=>[e.minute,e.team_name||e.team_id,e.player_name,e.event_type]),y,[18,50,65,49]);y=section(doc,'Substitutions',y);y=table(doc,['Min','Team','Player in','Player out'],(payload.events||[]).filter(e=>String(e.event_type).toLowerCase()==='substitution').map(e=>[e.minute,e.team_name||e.team_id,e.player_name,e.related_player_name]),y,[18,50,57,57]);if(payload.refereeReport){y=section(doc,'Referee report',y);[['Pitch',payload.refereeReport.pitch_condition],['Weather',payload.refereeReport.weather],['Attendance',payload.refereeReport.attendance],['Comments',payload.refereeReport.referee_comments],['Notes',payload.refereeReport.additional_notes]].forEach(([a,b])=>{y=line(doc,a,b,14,y,176)+1});}}
  if(type==='STATISTICS_REPORT'){y=section(doc,'Team comparison',y);const teams=payload.teamStats||[];const homeStats=teams.find(row=>row.team_id===m.home_team_id)||{};const awayStats=teams.find(row=>row.team_id===m.away_team_id)||{};const stat=(row,key)=>row[key]==null?'Unavailable':row[key];const pct=(row,key)=>row[key]==null?'Unavailable':`${row[key]}%`;y=table(doc,['Metric',m.home_team_name,m.away_team_name],[['Goals',m.home_score??homeStats.goals??'Unavailable',m.away_score??awayStats.goals??'Unavailable'],['Shots',stat(homeStats,'shots'),stat(awayStats,'shots')],['Shots on target',stat(homeStats,'shots_on_target'),stat(awayStats,'shots_on_target')],['Passes',stat(homeStats,'passes_attempted'),stat(awayStats,'passes_attempted')],['Pass accuracy',pct(homeStats,'pass_accuracy'),pct(awayStats,'pass_accuracy')],['Tackles won',stat(homeStats,'tackles_won'),stat(awayStats,'tackles_won')],['Interceptions',stat(homeStats,'interceptions'),stat(awayStats,'interceptions')]],y,[76,53,53]);y=section(doc,'Player performance',y);y=table(doc,['Player','Min','G','A','Rating'],(payload.playerStats||[]).filter(p=>p.appearance).map(p=>[p.player_name,p.minutes_played,p.goals,p.assists,p.rating==null?'—':Number(p.rating).toFixed(1)]),y,[85,25,20,20,32]);}
  if(type==='MATCH_OFFICIALS_SHEET'){y=section(doc,'Assigned officials',y);y=table(doc,['Role','Official','Status'],(payload.assignments||[]).map(a=>[a.role,a.official_display_name||a.user_email||a.user_id,a.status]),y,[58,78,46]);}
  if(type==='INCIDENT_REPORT'){y=section(doc,'Incidents',y);y=table(doc,['Min','Type','Severity','Description'],(payload.incidents||[]).map(i=>[i.minute,i.incident_type,i.severity,i.description]),y,[18,45,32,87]);}
  y=ensure(doc,y,38);const verifyUrl=`${window.location.origin}/verify/${registry.verification_code}`;const qr=await pdfQr(verifyUrl);if(qr)try{doc.addImage(qr,'PNG',14,y,28,28,imageAlias(qr))}catch(error){console.warn('[SKOR recovery] src/lib/documentPdf.js', error)}doc.setFontSize(7);doc.setTextColor(80);doc.text(`Revision ${safe(v.current_revision)} • ${safe(registry.status)} • ${registry.verification_code}`,48,y+9);doc.text(verifyUrl,48,y+15,{maxWidth:142});addPageNumber(doc);return doc;
}

function operationalPageHeader(doc,{payload,title,subtitle,pageNo,totalPages}){
  const m=payload.match||{};
  const t=payload.tournament||{};
  const pageWidth=doc.internal.pageSize.getWidth();
  doc.setTextColor(25);doc.setFont('helvetica','bold');doc.setFontSize(7);
  doc.text(safe(t.name,'SKOR COMPETITION').toUpperCase(),14,10,{maxWidth:55});
  doc.setFontSize(13);doc.text(title, pageWidth/2, 12,{align:'center'});
  doc.setFont('helvetica','normal');doc.setFontSize(6.8);doc.setTextColor(75);
  doc.text(subtitle||'A4 PORTRAIT • OFFICIAL OPERATIONS',pageWidth/2,18,{align:'center'});
  doc.setFont('helvetica','bold');doc.setFontSize(6.8);doc.setTextColor(45);
  doc.text(`PAGE ${pageNo} / ${totalPages}`,pageWidth-14,10,{align:'right'});
  doc.setDrawColor(30);doc.setLineWidth(.45);doc.line(14,22,pageWidth-14,22);
  return 29;
}

function operationalFooter(doc,{payload,registry,pageNo,totalPages}){
  const m=payload.match||{};const t=payload.tournament||{};const w=doc.internal.pageSize.getWidth();const h=doc.internal.pageSize.getHeight();
  doc.setFont('helvetica','normal');doc.setFontSize(5.8);doc.setTextColor(75);
  const fixture=`${safe(m.home_team_name,'HOME')} vs ${safe(m.away_team_name,'AWAY')}`;
  doc.text(`${safe(t.name,'Competition')} • ${fixture} • Match ${safe(m.id).slice(0,24)}`,14,h-8,{maxWidth:w-60});
  doc.text(`Page ${pageNo} / ${totalPages}`,w-14,h-8,{align:'right'});
  doc.setFontSize(5.2);doc.text(`${registry.verification_code} • v${registry.version}`,14,h-4.5);
  doc.text('SKOR.AFRICA',w-14,h-4.5,{align:'right'});
}

function operationalMetaStrip(doc,payload,registry,y){
  const m=payload.match||{};const w=doc.internal.pageSize.getWidth();
  const entries=[
    ['DATE',fmtDate(m.match_date)],['KICKOFF',m.match_time],['VENUE',m.venue],['ROUND',m.round_name||m.stage||m.round_number],['DOCUMENT',registry.verification_code]
  ];
  const gap=2;const cell=(w-28-gap*(entries.length-1))/entries.length;let x=14;
  entries.forEach(([label,value])=>{doc.setDrawColor(175);doc.rect(x,y,cell,11);doc.setFont('helvetica','bold');doc.setFontSize(5.3);doc.setTextColor(95);doc.text(label,x+2,y+3.5);doc.setFont('helvetica','normal');doc.setFontSize(6.5);doc.setTextColor(25);doc.text(doc.splitTextToSize(safe(value,''),cell-4)[0]||'',x+2,y+8);x+=cell+gap;});
  return y+15;
}

function darkTeamBar(doc,label,x,y,w){doc.setFillColor(30,30,30);doc.rect(x,y,w,7,'F');doc.setTextColor(255);doc.setFont('helvetica','bold');doc.setFontSize(7);doc.text(safe(label).toUpperCase(),x+3,y+4.8);doc.setTextColor(0);}

function analysisMetricGrid(doc,{title,x,y,w,rows=5,cols=4}){
  const headerH=5.5,rowH=5.1;doc.setDrawColor(45);doc.setLineWidth(.25);doc.setFillColor(245);doc.rect(x,y,w,headerH,'FD');doc.setFont('helvetica','bold');doc.setFontSize(6.1);doc.setTextColor(35);doc.text(title.toUpperCase(),x+2,y+4.2);doc.setFont('helvetica','normal');doc.setFontSize(4.6);doc.setTextColor(110);doc.text('# shirt  •  minute',x+w-2,y+4.1,{align:'right'});
  const cellW=w/cols;
  for(let r=0;r<rows;r++){
    const ry=y+headerH+r*rowH;for(let c=0;c<cols;c++){
      // Each cell records shirt number AND minute: [ # __ | min __' ]
      const cx=x+c*cellW;doc.rect(cx,ry,cellW,rowH);const split=cx+cellW*0.5;doc.setDrawColor(170);doc.setLineDashPattern([0.6,0.6],0);doc.line(split,ry+0.8,split,ry+rowH-0.8);doc.setLineDashPattern([],0);doc.setDrawColor(45);
      doc.setFont('helvetica','bold');doc.setFontSize(5.3);doc.setTextColor(80);doc.text('#',cx+1.2,ry+3.9);doc.setFont('helvetica','normal');doc.setFontSize(4.3);doc.setTextColor(120);doc.text("min",split+0.8,ry+3.7);doc.text("'",cx+cellW-1.4,ry+3.7);
    }
  }
  return y+headerH+rows*rowH+2.5;
}

function analysisTwoColumnPage(doc,{payload,registry,pageNo,totalPages,title,subtitle,metrics}){
  let y=operationalPageHeader(doc,{payload,title,subtitle,pageNo,totalPages});
  const m=payload.match||{};const w=doc.internal.pageSize.getWidth();const gap=6;const colW=(w-28-gap)/2;const lx=14;const rx=14+colW+gap;
  darkTeamBar(doc,`HOME — ${safe(m.home_team_name,'HOME')}`,lx,y,colW);darkTeamBar(doc,`AWAY — ${safe(m.away_team_name,'AWAY')}`,rx,y,colW);y+=9;
  let yl=y,yr=y;
  metrics.forEach(metric=>{yl=analysisMetricGrid(doc,{title:metric.title||metric,x:lx,y:yl,w:colW,rows:metric.rows||5,cols:metric.cols||4});yr=analysisMetricGrid(doc,{title:metric.title||metric,x:rx,y:yr,w:colW,rows:metric.rows||5,cols:metric.cols||4});});
  operationalFooter(doc,{payload,registry,pageNo,totalPages});
}

function compactSectionTitle(doc,title,y){const w=doc.internal.pageSize.getWidth();doc.setFillColor(238);doc.setDrawColor(80);doc.rect(14,y,w-28,7,'FD');doc.setFont('helvetica','bold');doc.setFontSize(7);doc.setTextColor(25);doc.text(title.toUpperCase(),17,y+4.8);return y+10;}
function ruledArea(doc,y,rows=5){const w=doc.internal.pageSize.getWidth();doc.setDrawColor(185);for(let i=0;i<rows;i++){doc.line(14,y,w-14,y);y+=7;}return y+2;}

export async function buildSportMatchDocumentPdf({type,payload,registry}) {
  await loadPdfEngine();
  const doc=new jsPDF({unit:'mm',format:'a4',compress:true}),m=payload.match||{};
  doc.setFontSize(17);doc.text('SKOR Africa | Competition documents',14,20);
  doc.setFontSize(11);doc.text(`${safe(m.sport,'Sport')} | ${type.replaceAll('_',' ')}`,14,30);
  let y=40;
  for(const [name,value] of [['Competition',payload.tournament?.name],['Fixture',m.away_team_name?`${safe(m.home_team_name)} vs ${safe(m.away_team_name)}`:safe(m.home_team_name)],['Date',fmtDate(m.match_date)],['Venue',m.venue],['Match status',m.status],['Result status',m.games_result_status||payload.engine?.verification_status||'Not confirmed by this document'],['Score',m.home_score==null||m.away_score==null?'Not recorded':`${m.home_score} - ${m.away_score}`],['Document reference',registry.verification_code]])y=line(doc,name,value,14,y,176)+2;
  if(payload.performances?.length){y=section(doc,'Individual / race results',y);y=table(doc,['Position','Participant','Performance','Status'],payload.performances.map(p=>[p.position??'',p.athlete_name||p.athlete_id||'',p.result_text||(p.value??''),p.status_code||'']),y,[20,72,60,30]);}
  y=section(doc,'Sets / periods / rounds',y);
  y=table(doc,['Unit','Home','Away'],(payload.units?.length?payload.units:Array.from({length:7},()=>({}))).map(u=>[u.unit_number?`${u.unit_type} ${u.unit_number}`:'',u.home_score??'',u.away_score??'']),y,[82,50,50]);
  if(type==='TEAM_LIST'||type==='OFFICIAL_MATCH_SHEET')for(const side of payload.lineup?.teams||[]){y=section(doc,side.team_id===m.home_team_id?m.home_team_name:m.away_team_name,y);y=table(doc,['Number','Participant','Role'],(side.players||[]).map(p=>[p.jersey_number,p.display_name||p.player_name,p.is_starting?'Starter':'Reserve']),y,[24,112,46]);}
  if(type==='SUBSTITUTION_RECORD'){y=section(doc,'Substitution record',y);y=table(doc,['Period / time','Player out','Player in','Notes'],Array.from({length:8},()=>['','','','']),y,[28,58,58,38]);}
  if(type==='OFFICIALS_SHEET'){y=section(doc,'Assigned officials',y);y=table(doc,['Role','Name'],(payload.matchOfficials||[]).map(o=>[o.role,o.full_name||o.official_display_name||'Name not recorded']),y,[65,117]);}
  if(type==='REFEREE_MATCH_REPORT'||type==='INCIDENT_REPORT'){
    y=section(doc,'Recorded events',y);y=table(doc,['Time','Team / side','Participant','Event'],(payload.events||[]).filter(e=>!['voided','deleted','VOIDED','DELETED'].includes(e.status)).map(e=>[e.minute??'',e.team_name||'',e.player_name||'',e.event_type||'']),y,[18,50,62,52]);
    y=section(doc,'Officials comments / incidents',y);for(let i=0;i<5;i++){y=ensure(doc,y,7);doc.line(14,y,196,y);y+=7;}
  }
  y=section(doc,'Official confirmation',y);doc.setFontSize(8);doc.text('Name / signature: _____________________   Date: _____________________',14,y);
  doc.setFontSize(7);doc.text('Operational copy. Generating this document does not verify or publish the result.',14,287);addPageNumber(doc);return doc;
}

export async function buildOperationalMatchDocumentPdf({type,payload,registry}){
  await loadPdfEngine();
  if(type==='TEAM_LIST')return buildMatchStartListPdf(payload,registry);
  if(type==='ADVANCED_MATCH_ANALYSIS_REPORT')return buildRecordedAnalysisPdf(payload);
  if(!['football','soccer'].includes(String(payload.match?.sport||payload.tournament?.sport||'football').toLowerCase()))return buildSportMatchDocumentPdf({type,payload,registry});
  const m=payload.match||{};
  if(type==='MATCH_ANALYSIS_DOCUMENT'){
    const doc=new jsPDF({unit:'mm',format:'a4',orientation:'portrait',compress:true});
    const totalPages=4;
    // Page 1 — match/team overview + core counting sheet.
    let y=operationalPageHeader(doc,{payload,title:'MATCH ANALYSIS SHEET',subtitle:'OVERVIEW • A4 PORTRAIT • SIMPLE MODE',pageNo:1,totalPages});
    y=operationalMetaStrip(doc,payload,registry,y);
    doc.setFont('helvetica','bold');doc.setFontSize(11);doc.setTextColor(20);doc.text(`${safe(m.home_team_name,'HOME')}  vs  ${safe(m.away_team_name,'AWAY')}`,105,y,{align:'center'});y+=7;
    const gap=6,colW=(210-28-gap)/2,lx=14,rx=14+colW+gap;
    darkTeamBar(doc,`HOME — ${safe(m.home_team_name,'HOME')}`,lx,y,colW);darkTeamBar(doc,`AWAY — ${safe(m.away_team_name,'AWAY')}`,rx,y,colW);y+=9;
    let yl=y,yr=y;
    const overview=[{title:'SHOT / ATTEMPT',rows:5},{title:'SHOT ON TARGET',rows:5},{title:'GOAL',rows:4},{title:'CORNER',rows:4},{title:'OFFSIDE',rows:4}];
    overview.forEach(metric=>{yl=analysisMetricGrid(doc,{title:metric.title,x:lx,y:yl,w:colW,rows:metric.rows,cols:4});yr=analysisMetricGrid(doc,{title:metric.title,x:rx,y:yr,w:colW,rows:metric.rows,cols:4});});
    operationalFooter(doc,{payload,registry,pageNo:1,totalPages});

    doc.addPage();analysisTwoColumnPage(doc,{payload,registry,pageNo:2,totalPages,title:'MATCH ANALYSIS SHEET',subtitle:'ATTACK • A4 PORTRAIT • SIMPLE MODE',metrics:[
      {title:'PROGRESSIVE CARRY',rows:5},{title:'SUCCESSFUL DRIBBLE / TAKE-ON',rows:4},{title:'KEY PASS',rows:4},{title:'CHANCE CREATED',rows:4},{title:'THROUGH BALL',rows:4},{title:'TOUCH IN BOX',rows:5}
    ]});

    doc.addPage();analysisTwoColumnPage(doc,{payload,registry,pageNo:3,totalPages,title:'MATCH ANALYSIS SHEET',subtitle:'DEFENCE • A4 PORTRAIT • SIMPLE MODE',metrics:[
      {title:'SUCCESSFUL TACKLE',rows:8},{title:'INTERCEPTION',rows:5},{title:'CLEARANCE',rows:6},{title:'RECOVERY',rows:6},{title:'BLOCK',rows:4},{title:'LAST-MAN CLEARANCE',rows:2}
    ]});

    doc.addPage();analysisTwoColumnPage(doc,{payload,registry,pageNo:4,totalPages,title:'MATCH ANALYSIS SHEET',subtitle:'DUELS / OTHER • A4 PORTRAIT • SIMPLE MODE',metrics:[
      {title:'GROUND DUEL WON',rows:6},{title:'AERIAL DUEL WON',rows:4},{title:'DEFENSIVE DUEL',rows:4},{title:'PRESSURE',rows:7},{title:'ERROR',rows:3},{title:'ERROR LEADING TO SHOT',rows:2},{title:'ERROR LEADING TO GOAL',rows:2},{title:'CROSS',rows:4}
    ]});
    return doc;
  }

  // Once the match has started, the referee's report is filled from the match record (standard layout);
  // before kick-off it stays a blank form for the referee to complete by hand.
  if(type==='REFEREE_MATCH_REPORT'&&(m.actual_kickoff_at||(payload.events||[]).length||['live','completed','finished','ended','full_time'].includes(String(m.status||'').toLowerCase())))return buildRefereeMatchReport(jsPDF,payload);
  const doc=new jsPDF({unit:'mm',format:'a4',orientation:'portrait',compress:true});
  const titleMap={REFEREE_MATCH_REPORT:'REFEREE MATCH REPORT',INCIDENT_REPORT:'INCIDENT REPORT',SCORE_SHEET:'MATCH SCORE SHEET',SUBSTITUTION_RECORD:'SUBSTITUTION RECORD'};
  let y=operationalPageHeader(doc,{payload,title:titleMap[type]||type.replaceAll('_',' '),subtitle:'OFFICIAL MATCHDAY DOCUMENT • A4 PORTRAIT',pageNo:1,totalPages:1});
  y=operationalMetaStrip(doc,payload,registry,y);
  doc.setFont('helvetica','bold');doc.setFontSize(11);doc.setTextColor(20);doc.text(`${safe(m.home_team_name,'HOME')}  vs  ${safe(m.away_team_name,'AWAY')}`,105,y,{align:'center'});y+=8;

  if(type==='SCORE_SHEET'){
    y=compactSectionTitle(doc,'Score',y);doc.setFont('helvetica','bold');doc.setFontSize(20);doc.text(`${safe(m.home_team_name,'HOME')}   ____  -  ____   ${safe(m.away_team_name,'AWAY')}`,105,y+7,{align:'center',maxWidth:180});y+=17;
    for(const item of [['GOALS',8],['CARDS / DISCIPLINE',6],['SUBSTITUTIONS',6]]){y=compactSectionTitle(doc,item[0],y);y=table(doc,['Min','Team','#','Player','Detail'],Array.from({length:item[1]},()=>['','','','','']),y,[16,42,14,66,44]);}
    y=compactSectionTitle(doc,'Full-time confirmation',y);doc.line(14,y+17,68,y+17);doc.line(78,y+17,132,y+17);doc.line(142,y+17,196,y+17);doc.setFontSize(6);doc.text('REFEREE',14,y+22);doc.text('HOME REPRESENTATIVE',78,y+22);doc.text('AWAY REPRESENTATIVE',142,y+22);
  }
  if(type==='SUBSTITUTION_RECORD'){
    for(const [label,name] of [['HOME',m.home_team_name],['AWAY',m.away_team_name]]){darkTeamBar(doc,`${label} — ${safe(name,label)}`,14,y,182);y+=9;y=table(doc,['No.','Min','Player Out','#','Player In','#','Reason / Notes'],Array.from({length:8},(_,i)=>[i+1,'','','','','','']),y,[12,18,42,12,42,12,44]);y+=3;}
    y=compactSectionTitle(doc,'Match officials',y);y=table(doc,['Role','Official'],(payload.matchOfficials||[]).map(o=>[o.role,o.official_display_name||o.full_name||o.user_email||'']),y,[65,117]);
  }
  if(type==='REFEREE_MATCH_REPORT'){
    y=compactSectionTitle(doc,'Match conditions',y);y=table(doc,['Pitch condition','Weather','Attendance','Kickoff delay'],[['','','','']],y,[48,48,43,43]);
    y=compactSectionTitle(doc,'Disciplinary summary',y);y=table(doc,['Item','Home','Away','Notes'],[['Yellow cards','','',''],['Red cards','','',''],['Penalties awarded','','',''],['Other disciplinary action','','','']],y,[62,25,25,70]);
    y=compactSectionTitle(doc,'Match interruptions / incidents',y);y=ruledArea(doc,y,5);
    y=compactSectionTitle(doc,'Referee comments',y);y=ruledArea(doc,y,7);
    y=compactSectionTitle(doc,'Declaration & signature',y);doc.line(14,y+17,90,y+17);doc.line(116,y+17,196,y+17);doc.setFontSize(6);doc.text('REFEREE NAME / SIGNATURE',14,y+22);doc.text('DATE / TIME',116,y+22);
  }
  if(type==='INCIDENT_REPORT'){
    y=compactSectionTitle(doc,'Incident details',y);y=table(doc,['Incident type','Minute / period','Team / player','Severity'],[['','','','']],y,[52,35,60,35]);
    y=compactSectionTitle(doc,'Location / match context',y);y=ruledArea(doc,y,3);
    y=compactSectionTitle(doc,'Description',y);y=ruledArea(doc,y,9);
    y=compactSectionTitle(doc,'Immediate action taken',y);y=ruledArea(doc,y,5);
    y=compactSectionTitle(doc,'Reporting official',y);doc.line(14,y+17,90,y+17);doc.line(116,y+17,196,y+17);doc.setFontSize(6);doc.text('NAME / SIGNATURE',14,y+22);doc.text('DATE / TIME',116,y+22);
  }
  operationalFooter(doc,{payload,registry,pageNo:1,totalPages:1});
  return doc;
}

