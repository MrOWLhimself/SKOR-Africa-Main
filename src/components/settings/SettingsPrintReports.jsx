import React,{useMemo,useState} from 'react';
import { oneRowPerTeam } from '@/lib/standingsRows';
import {SectionHeader,SettingsCard,SettingsRow,PrintButton,BottomSheet} from './SettingsSection';
import {FileText,Users,CreditCard,ClipboardList,Calendar,BarChart2,TrendingUp,Settings2,ShieldCheck} from 'lucide-react';
import {Button} from '@/components/ui/button';
import {useQuery} from '@tanstack/react-query';
import {skor} from '@/api/skorClient';
import {supabase} from '@/lib/supabase';
import {generateTournamentDocument,savePdf} from '@/lib/documentService';
import {requireRevenueFeature} from '@/lib/revenueControl';
import {toast} from 'sonner';

const CONFIG_DEFAULT={show_skor_branding:true,show_competition_logo:true,show_sponsors:true,black_white_safe:true,repeat_table_headers:true};

export default function SettingsPrintReports({tournament,teams=[],players=[]}){
  const tournamentId=tournament?.id;const[activeSheet,setActiveSheet]=useState(null);const[activeReport,setActiveReport]=useState(null);const[busy,setBusy]=useState(false);const[config,setConfig]=useState(CONFIG_DEFAULT);
  const{data:matches=[]}=useQuery({queryKey:['report-matches',tournamentId],queryFn:()=>skor.entities.Match.filter({tournament_id:tournamentId}),enabled:!!tournamentId});
  const{data:standings=[]}=useQuery({queryKey:['report-standings',tournamentId],queryFn:()=>skor.entities.Standing.filter({tournament_id:tournamentId},'-points').then(oneRowPerTeam),enabled:!!tournamentId});
  const teamMap=useMemo(()=>new Map(teams.map(t=>[t.id,t.name])),[teams]);
  const normalizedPlayers=useMemo(()=>players.map(p=>({...p,team_name:p.team_name||teamMap.get(p.team_id)||''})),[players,teamMap]);

  const spec=name=>{
    if(name==='teams')return{type:'TEAM_LIST',title:'Registered Teams',rows:teams,columns:[{label:'Team',value:'name'},{label:'Status',value:r=>r.registration_status||''}]};
    if(name==='players')return{type:'PLAYER_LIST',title:'Registered Players',rows:normalizedPlayers,columns:[{label:'Player',value:'display_name'},{label:'Team',value:'team_name'},{label:'Position',value:'position'},{label:'#',value:'jersey_number'}]};
    if(name==='membership')return{type:'MEMBERSHIP_CARD',title:'Player Membership Cards',rows:normalizedPlayers,columns:[]};
    if(name==='scoresheet')return{type:'SCORE_SHEET',title:'Blank Match Score Sheets',rows:matches,columns:[]};
    if(name==='matches')return{type:'FIXTURE_LIST',title:'Fixture List',rows:matches,columns:[{label:'Date',value:'match_date'},{label:'Time',value:'match_time'},{label:'Home',value:'home_team_name'},{label:'Away',value:'away_team_name'},{label:'Venue',value:'venue'},{label:'Status',value:'status'}]};
    if(name==='leaderboard')return{type:'LEADERBOARD',title:'Competition Leaderboard',rows:standings,columns:[{label:'#',value:(r,i)=>r.rank_position??i+1},...(standings.some(s=>s.group_name)?[{label:'Group',value:r=>r.group_name||''}]:[]),{label:'Team',value:'team_name'},{label:'P',value:'played'},{label:'W',value:'won'},{label:'D',value:'drawn'},{label:'L',value:'lost'},{label:'GD',value:'goal_difference'},{label:'Pts',value:'points'}]};
    return{type:'PLAYER_RANKING',title:'Players Ranking',rows:[...normalizedPlayers].sort((a,b)=>(b.goals||0)-(a.goals||0)||(b.assists||0)-(a.assists||0)),columns:[{label:'Player',value:'display_name'},{label:'Team',value:'team_name'},{label:'Goals',value:r=>r.goals||0},{label:'Assists',value:r=>r.assists||0},{label:'Apps',value:r=>r.appearances||0},{label:'Rating',value:r=>r.avg_rating||'—'}]};
  };
  const openReport=async name=>{const feature=name==='membership'?'player_card_download':name==='scoresheet'?'score_sheet_download':'official_report_download';const access=await requireRevenueFeature(feature,{tournament_id:tournamentId,report:name});if(!access.allowed){toast.error(access.reason||'A subscription is required for this action.');window.location.assign(`/pricing?feature=${feature}`);return;}setActiveReport(name);setActiveSheet('export');};
  const generate=async()=>{const s=spec(activeReport);setBusy(true);try{const out=await generateTournamentDocument({documentType:s.type,tournament,title:s.title,rows:s.rows,columns:s.columns,subtitle:`${tournament.name} • Official SKOR Africa document`});savePdf(out.pdf,out.filename);toast.success(`${s.title} v${out.registry.version} generated and stored`);setActiveSheet(null);setActiveReport(null);}catch(e){toast.error(e.message||'Document generation failed')}finally{setBusy(false)}};

  const saveTemplate=async()=>{setBusy(true);try{const {data:{user}}=await supabase.auth.getUser();const payload={tournament_id:tournamentId,competition_id:tournament.competition_id||tournamentId,document_type:'OFFICIAL_MATCH_SHEET',layout_config:config,template_config:{page_size:'A4',orientation:'portrait'},logo_config:{competition_logo:true,skor_logo:true},sponsor_config:{enabled:config.show_sponsors},created_by:user?.id,updated_at:new Date().toISOString()};const{error}=await supabase.from('document_templates').upsert(payload,{onConflict:'tournament_id,document_type'});if(error)throw error;toast.success('Official Match Sheet template saved')}catch(e){toast.error(e.message)}finally{setBusy(false)}};
  return <div className="space-y-6">
    <div><SectionHeader label="Documents & PDFs"/><SettingsCard>
      <SettingsRow icon={Users} label="Teams" subtitle="PDF list of all registered teams" action={<PrintButton onClick={()=>openReport('teams')}/>}/>
      <SettingsRow icon={FileText} label="Players" subtitle="All players across all teams" action={<PrintButton onClick={()=>openReport('players')}/>}/>
      <SettingsRow icon={CreditCard} label="Membership Card" subtitle="Printable player ID cards with SKOR verification" action={<PrintButton onClick={()=>openReport('membership')}/>}/>
      <SettingsRow icon={ClipboardList} label="Score Sheet" subtitle="Blank printable match scoresheets" action={<PrintButton onClick={()=>openReport('scoresheet')}/>}/>
      <SettingsRow icon={Calendar} label="Matches" subtitle="Full fixture list with dates and venues" action={<PrintButton onClick={()=>openReport('matches')}/>}/>
      <SettingsRow icon={BarChart2} label="Leaderboard" subtitle="Current standings table" action={<PrintButton onClick={()=>openReport('leaderboard')}/>}/>
      <SettingsRow icon={TrendingUp} label="Players Ranking" subtitle="Top scorers and player stats" action={<PrintButton onClick={()=>openReport('ranking')}/>}/>
    </SettingsCard></div>
    <div><SectionHeader label="Official Match Sheet template"/><div className="rounded-2xl border border-border bg-card p-5"><div className="flex items-start gap-3"><Settings2 className="h-5 w-5 text-primary mt-1"/><div className="flex-1"><h3 className="font-black">A4 official document configuration</h3><p className="text-xs text-muted-foreground mt-1">Fixture match sheets use the locked Phase 3 lineup only. Logos and sponsors are pulled from this competition.</p></div></div><div className="mt-5 grid gap-3 sm:grid-cols-2">{[['show_skor_branding','SKOR Africa branding'],['show_competition_logo','Competition logo'],['show_sponsors','Sponsor logos'],['black_white_safe','Black & white printer safe'],['repeat_table_headers','Repeat table headers']].map(([k,label])=><label key={k} className="flex items-center justify-between rounded-xl bg-secondary/40 px-4 py-3 text-sm"><span>{label}</span><input type="checkbox" checked={!!config[k]} onChange={e=>setConfig({...config,[k]:e.target.checked})} className="accent-primary"/></label>)}</div><Button onClick={saveTemplate} disabled={busy} className="mt-4 bg-primary text-primary-foreground"><ShieldCheck className="h-4 w-4 mr-2"/>Save Match Sheet Template</Button></div></div>
    <Button className="w-full bg-primary text-primary-foreground" onClick={()=>window.location.assign(`/reports?tournament=${tournamentId}`)}>Open Full Reports Centre</Button>
    <BottomSheet open={activeSheet==='export'} onClose={()=>{setActiveSheet(null);setActiveReport(null)}} title="Generate Official PDF"><div className="space-y-4"><div className="rounded-xl bg-secondary/40 p-4"><p className="font-black">{activeReport?spec(activeReport).title:''}</p><p className="text-xs text-muted-foreground mt-1">This generates a versioned PDF, stores it in SKOR and downloads a copy to this device.</p></div><Button disabled={busy} onClick={generate} className="w-full bg-primary text-primary-foreground">{busy?'Generating…':'Generate, Store & Download PDF'}</Button></div></BottomSheet>
  </div>;
}
