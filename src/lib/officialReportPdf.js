// jsPDF is loaded on first use so pages only download it when a document is generated.
import {loadJsPDF,pdfImage,pdfQr} from './pdfAssets';
let jsPDF;
async function loadPdfEngine(){ if(!jsPDF) jsPDF=(await loadJsPDF()).jsPDF; return jsPDF; }

const safe = (v, d='—') => (v === null || v === undefined || v === '' ? d : String(v));
const num = v => Number(v || 0).toLocaleString();
const done = s => ['completed','ended','finished','ft','full time','full-time'].includes(String(s||'').toLowerCase());

function imageData(url){return pdfImage(url);}

function pageTitle(doc,title,subtitle){doc.setFont('helvetica','bold');doc.setFontSize(17);doc.text(title,14,18);doc.setFont('helvetica','normal');doc.setFontSize(8);doc.setTextColor(110);if(subtitle)doc.text(subtitle,14,24);doc.setTextColor(0);}
function addText(doc,text,x,y,w=180,size=10){doc.setFontSize(size);const lines=doc.splitTextToSize(safe(text,''),w);doc.text(lines,x,y);return y+lines.length*(size*0.42)+3;}
function table(doc,headers,rows,y=32){const widths=(headers.length===1?[180]:headers.map(()=>180/headers.length));doc.setFontSize(7);doc.setFont('helvetica','bold');let x=14;headers.forEach((h,i)=>{doc.text(String(h),x,y);x+=widths[i]});y+=5;doc.setFont('helvetica','normal');for(const row of rows){if(y>278){doc.addPage();y=18;}x=14;row.forEach((v,i)=>{const txt=doc.splitTextToSize(safe(v,''),widths[i]-3)[0]||'';doc.text(txt,x,y);x+=widths[i]});y+=5;}return y;}

export async function downloadOfficialCompetitionReport({report,snapshot,sections=[],publicUrl}){
  await loadPdfEngine();
  const t=snapshot?.tournament||snapshot?.competition||{}; const sum=snapshot?.summary||{}; const sport=String(t.sport|| (snapshot?.is_multi_sport?'Multi-Sport':'Sport'));
  const doc=new jsPDF({unit:'mm',format:'a4'});
  doc.setFillColor(8,10,12);doc.rect(0,0,210,297,'F');doc.setTextColor(190,255,0);doc.setFont('helvetica','bold');doc.setFontSize(12);doc.text('SKOR AFRICA',14,28);doc.setTextColor(255);doc.setFontSize(28);doc.text(doc.splitTextToSize((t.name||report?.title||'COMPETITION').toUpperCase(),180),14,58);doc.setFontSize(15);doc.text(`${(report?.report_type||'final').replaceAll('_',' ').toUpperCase()} REPORT`,14,92);doc.setFont('helvetica','normal');doc.setFontSize(10);doc.setTextColor(190,255,0);doc.text('Data. Results. Athletes. Legacy.',14,104);doc.setTextColor(220);doc.setFontSize(8);doc.text(`${safe(t.start_date,'')} ${t.end_date?'— '+t.end_date:''}`,14,118);doc.text('SKOR.AFRICA',14,280);
  if(publicUrl){const qr=await pdfQr(publicUrl,{dark:'#BFFE00',light:'#080A0C'});if(qr)doc.addImage(qr,'PNG',155,232,38,38);doc.setTextColor(180);doc.setFontSize(6);doc.text('SCAN FOR LIVE DIGITAL RECORD',150,276);}

  doc.addPage();doc.setTextColor(0);pageTitle(doc,'CONTENTS','Official SKOR Africa competition report');
  const contents=['Organiser Message','About the Competition','Competition at a Glance','Participating Teams','Results & Standings','Champions & Awards',`${sport} Statistics`,'Records & Milestones','Digital Audience','Media Coverage','Sponsors & Partners','Competition Legacy','Credits'];
  contents.forEach((c,i)=>doc.text(`${String(i+1).padStart(2,'0')}   ${c}`,18,38+i*11));

  const secMap=Object.fromEntries(sections.map(s=>[s.section_key,s]));
  for(const [key,title] of [['chairman_message','CHAIRMAN / ORGANISER MESSAGE'],['about','ABOUT THE COMPETITION']]){doc.addPage();pageTitle(doc,title,t.name);addText(doc,secMap[key]?.body|| (key==='about'?t.description:'Add the official message in Report Centre before publishing.'),14,36,180,11);}

  doc.addPage();pageTitle(doc,'COMPETITION AT A GLANCE',`${sport} · ${safe(t.location_city,'')} ${safe(t.location_state,'')}`);
  table(doc,['TEAMS','PLAYERS','MATCHES','COMPLETED','GOALS'],[[num(sum.teams),num(sum.players),num(sum.matches),num(sum.completed_matches),num(sum.goals)]],40);
  let y=64;[['Champion',t.champion_team_name],['Runner-up',t.runner_up_team_name],['Third Place',t.third_place_team_name],['Top Scorer',t.top_scorer_name],['Organizer',t.organizer_name]].forEach(([a,b])=>{doc.setFont('helvetica','bold');doc.text(a,14,y);doc.setFont('helvetica','normal');doc.text(safe(b),55,y);y+=8;});

  doc.addPage();pageTitle(doc,'PARTICIPATING TEAMS / SPORTS',t.name);
  if(snapshot.is_multi_sport){table(doc,['SPORT / EVENT','CHAMPION','RUNNER-UP'],(snapshot.tournaments||[]).map(x=>[`${x.sport}: ${x.name}`,x.champion_team_name,x.runner_up_team_name]),34);}else{table(doc,['TEAM'],(snapshot.teams||[]).map(x=>[x.name]),34);}
  if(snapshot.medal_table?.length){doc.addPage();pageTitle(doc,'MEDAL TABLE',t.name);table(doc,['INSTITUTION / TEAM','GOLD','SILVER','BRONZE','TOTAL'],snapshot.medal_table.map(x=>[x.team,x.gold,x.silver,x.bronze,x.total]),34);}
  doc.addPage();pageTitle(doc,'RESULTS',t.name);table(doc,['DATE','MATCH','SCORE','STAGE'],(snapshot.matches||[]).map(m=>[m.match_date,`${m.home_team_name} vs ${m.away_team_name}`,done(m.status)?`${m.home_score}-${m.away_score}${m.home_score_pens!=null?` (${m.home_score_pens}-${m.away_score_pens} pens)`:''}`:m.status,m.round_name||m.stage]),34);
  if((snapshot.standings||[]).length){doc.addPage();pageTitle(doc,'FINAL STANDINGS',t.name);table(doc,['TEAM','P','W','D','L','GF','GA','GD','PTS'],snapshot.standings.map(x=>[x.team_name,x.played,x.won,x.drawn,x.lost,x.goals_for,x.goals_against,x.goal_difference,x.points]),34);}

  doc.addPage();pageTitle(doc,`${sport.toUpperCase()} STATISTICS`,t.name);
  const sd=snapshot.sport_data||{};
  if(sd.top_scorers?.length)table(doc,['PLAYER','TEAM','GOALS','ASSISTS','RATING'],sd.top_scorers.map(x=>[x.display_name||x.player_name,x.team_name,x.goals??x.points,x.assists,x.rating]),34);
  else if(sd.records?.length)table(doc,['EVENT','ATHLETE','TEAM','RESULT'],sd.records.map(x=>[x.discipline,x.athlete_name,x.team_name,x.result_display]),34);
  else addText(doc,'Sport-specific statistics will populate as event data is recorded.',14,40);

  doc.addPage();pageTitle(doc,'DIGITAL AUDIENCE & SKOR ANALYTICS',t.name);const a=snapshot.analytics||{};table(doc,['PAGE VIEWS','UNIQUE VISITORS'],[[num(a.page_views),num(a.unique_visitors)]],38);
  doc.addPage();pageTitle(doc,'MEDIA COVERAGE',t.name);table(doc,['STORY','VIEWS'],(snapshot.news||[]).map(x=>[x.title,x.views||0]),34);
  doc.addPage();pageTitle(doc,'SPONSORS & PARTNERS',t.name);table(doc,['PARTNER','TIER','CATEGORY'],(snapshot.sponsors||[]).map(x=>[x.company_name,x.tier,x.category]),34);
  for(const [key,title] of [['legacy','COMPETITION LEGACY'],['acknowledgements','ACKNOWLEDGEMENTS'],['credits','CREDITS']]){doc.addPage();pageTitle(doc,title,t.name);addText(doc,secMap[key]?.body||'This section can be edited in SKOR Report Centre.',14,36,180,11);}
  doc.addPage();doc.setFillColor(8,10,12);doc.rect(0,0,210,297,'F');doc.setTextColor(190,255,0);doc.setFont('helvetica','bold');doc.setFontSize(26);doc.text('SKOR.AFRICA',14,150);doc.setFontSize(9);doc.setTextColor(220);doc.text('THE PERMANENT DIGITAL RECORD OF THE COMPETITION',14,164);
  doc.save(`${(t.name||'competition').replace(/[^a-z0-9]+/gi,'-').toLowerCase()}-${report?.report_type||'final'}-report.pdf`);
}
