import React,{useMemo,useState} from 'react';
import {useMutation,useQuery,useQueryClient} from '@tanstack/react-query';
import {skor} from '@/api/skorClient';
import {supabase} from '@/lib/supabase';
import {useAuth} from '@/lib/AuthContext';
import {downloadOfficialCompetitionReport} from '@/lib/officialReportPdf';
import {toast} from 'sonner';
import {FileText,Download,Eye,RefreshCw,Globe2,Save,BarChart3} from 'lucide-react';
import SubscriptionGate from '@/components/revenue/SubscriptionGate';
import {normalizeCompetitionStatus} from '@/lib/competitionLifecycle';
import {requireRevenueFeature} from '@/lib/revenueControl';

const REPORT_TYPES=[['pre_competition','Pre-Competition'],['matchday','Matchday'],['weekly','Weekly'],['mid_competition','Mid-Competition'],['final','Final Competition']];
const DEFAULT_SECTIONS=[
 ['chairman_message','Chairman / Organiser Message',''],['about','About the Competition',''],['review','Competition Review',''],['major_moments','Major Moments',''],['sponsor_message','Sponsors & Partners',''],['legacy','Competition Legacy',''],['acknowledgements','Acknowledgements',''],['credits','Credits','Powered by SKOR Africa.']
];
const slugify=s=>String(s||'report').toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/(^-|-$)/g,'').slice(0,80);

export default function TournamentReports(){
 const {user}=useAuth(); const qc=useQueryClient(); const params=new URLSearchParams(location.search); const id=params.get('tournament'); const competitionId=params.get('competition');
 const [reportType,setReportType]=useState('final'); const [selected,setSelected]=useState(null);
 const {data:t}=useQuery({queryKey:['report-t',id],queryFn:()=>skor.entities.Tournament.get(id),enabled:!!id});
 const {data:c}=useQuery({queryKey:['report-c',competitionId],queryFn:()=>skor.entities.Competition.get(competitionId),enabled:!!competitionId});
 const source=t||c; const sourceKey=id||competitionId;
 const {data:reports=[]}=useQuery({queryKey:['competition-reports',sourceKey],queryFn:()=>skor.entities.CompetitionReport.filter(id?{tournament_id:id}:{competition_id:competitionId},'-created_at'),enabled:!!sourceKey});
 const current=useMemo(()=>reports.find(r=>r.id===selected)||reports[0],[reports,selected]);
 const {data:sections=[]}=useQuery({queryKey:['competition-report-sections',current?.id],queryFn:()=>skor.entities.CompetitionReportSection.filter({report_id:current.id},'sort_order'),enabled:!!current?.id});
 const allowed=source&&user&&(user.role==='admin'||user.role==='super_admin'||user.id===source.created_by||user.id===source.created_by_id);
 const isFinalReport=reportType==='final'; const lifecycle=normalizeCompetitionStatus(source?.status);

 const generate=useMutation({mutationFn:async()=>{
   if(!allowed) throw new Error('Only the competition organizer can generate an official report.');
   if(isFinalReport&&lifecycle!=='Completed') throw new Error('The final report unlocks after the competition is completed.');
   await requireRevenueFeature('tournament_full_report',{entity_type:id?'tournament':'competition',entity_id:sourceKey});
   const rpc=id?'generate_competition_report_snapshot':'generate_competition_master_report_snapshot'; const args=id?{p_tournament_id:id}:{p_competition_id:competitionId};
   const {data:snapshot,error}=await supabase.rpc(rpc,args); if(error)throw error;
   const existing=reports.find(r=>r.report_type===reportType && r.status!=='archived');
   const public_slug=existing?.public_slug||`${slugify(source.name)}-${reportType.replaceAll('_','-')}-${Date.now().toString(36)}`;
   const payload={tournament_id:id||null,competition_id:id?(t.competition_id||null):competitionId,season_id:id?(t.season_id||null):null,report_type:reportType,title:`${source.name} — ${REPORT_TYPES.find(x=>x[0]===reportType)?.[1]} Report`,subtitle:'Data. Results. Athletes. Legacy.',public_slug,status:existing?.status||'draft',accent_color:source.accent_color||'#BFFE00',cover_image_url:source.banner_url||null,snapshot,analytics_snapshot:snapshot?.analytics||{},generated_at:new Date().toISOString()};
   let r;if(existing){r=await skor.entities.CompetitionReport.update(existing.id,payload);}else{r=await skor.entities.CompetitionReport.create(payload);for(let i=0;i<DEFAULT_SECTIONS.length;i++){const [section_key,title,body]=DEFAULT_SECTIONS[i];await skor.entities.CompetitionReportSection.create({report_id:r.id,section_key,title,body,sort_order:i*10,is_visible:true,is_editable:true});}}
   return r;
 },onSuccess:r=>{setSelected(r.id);qc.invalidateQueries({queryKey:['competition-reports',sourceKey]});toast.success('Competition report generated from live SKOR data.');},onError:e=>toast.error(e.message)});

 const publish=async(r)=>{const next=r.status==='published'?'review':'published';await skor.entities.CompetitionReport.update(r.id,{status:next,published_at:next==='published'?new Date().toISOString():null});qc.invalidateQueries({queryKey:['competition-reports',sourceKey]});toast.success(next==='published'?'Official report published.':'Report unpublished.');};
 const saveSection=async(s,body)=>{await skor.entities.CompetitionReportSection.update(s.id,{body});qc.invalidateQueries({queryKey:['competition-report-sections',current.id]});toast.success('Section saved.');};
 const download=async()=>{try{await requireRevenueFeature('tournament_full_report',{entity_type:id?'tournament':'competition',entity_id:sourceKey});downloadOfficialCompetitionReport({report:current,snapshot:current?.snapshot||{},sections,publicUrl:`${window.location.origin}/report/${current.public_slug}`});}catch(e){toast.error(e.message)}};
 if(!sourceKey)return <div className="p-10">Select a competition or tournament first.</div>;
 if(source&&user&&!allowed)return <div className="max-w-3xl mx-auto px-4 py-16"><h1 className="font-heading text-4xl">REPORTS ACCESS</h1><p className="text-muted-foreground mt-2">Only the competition organizer or platform admin can manage official reports.</p></div>;
 return <div className="max-w-7xl mx-auto px-4 py-10 space-y-8">
  <header><p className="text-xs text-primary font-bold tracking-[.25em]">SKOR REPORT CENTRE</p><h1 className="font-heading text-5xl">OFFICIAL COMPETITION REPORTS</h1><p className="text-muted-foreground mt-2">Generate, review, publish and download permanent reports from the live competition database.</p></header>
  <SubscriptionGate feature="tournament_full_report" entityType={id?'tournament':'competition'} entityId={sourceKey} title="Premium tournament reports"><section className="rounded-3xl border border-primary/20 bg-card p-5"><div className="grid md:grid-cols-[1fr_auto] gap-4 items-end"><label className="text-sm"><span className="block mb-2 text-muted-foreground">Report type</span><select value={reportType} onChange={e=>setReportType(e.target.value)} className="w-full bg-secondary rounded-xl px-4 py-3">{REPORT_TYPES.map(([v,l])=><option key={v} value={v}>{l} Report</option>)}</select></label><button disabled={generate.isPending||(isFinalReport&&lifecycle!=='Completed')} onClick={()=>generate.mutate()} className="bg-primary disabled:opacity-40 text-black font-bold rounded-xl px-6 py-3 flex items-center gap-2"><RefreshCw className={`w-4 h-4 ${generate.isPending?'animate-spin':''}`}/>{isFinalReport&&lifecycle!=='Completed'?'Available after completion':'Generate / Refresh'}</button></div><p className="mt-3 text-xs text-muted-foreground">Lifecycle: Draft → Open → Live → Completed. The final report uses the locked results, standings, awards, media and newsroom record.</p></section></SubscriptionGate>
  <div className="grid lg:grid-cols-[320px_1fr] gap-6">
   <aside className="space-y-3"><h2 className="font-heading text-2xl">REPORT ARCHIVE</h2>{reports.map(r=><button key={r.id} onClick={()=>setSelected(r.id)} className={`w-full text-left rounded-2xl border p-4 ${current?.id===r.id?'border-primary bg-primary/5':'border-border bg-card'}`}><div className="flex justify-between gap-3"><b>{r.report_type.replaceAll('_',' ')}</b><span className="text-xs uppercase text-primary">{r.status}</span></div><p className="text-xs text-muted-foreground mt-1">{r.generated_at?new Date(r.generated_at).toLocaleString():'Not generated'}</p></button>)}{!reports.length&&<p className="text-sm text-muted-foreground">No reports yet. Generate the first report above.</p>}</aside>
   <main className="space-y-5">{current?<>
    <section className="rounded-3xl border border-border bg-card p-6"><div className="flex flex-wrap justify-between gap-4"><div><p className="text-xs text-primary tracking-widest font-bold">{current.report_type.replaceAll('_',' ').toUpperCase()}</p><h2 className="font-heading text-4xl">{current.title}</h2><p className="text-muted-foreground">{current.subtitle}</p></div><div className="flex flex-wrap gap-2"><button onClick={download} className="px-4 py-2 rounded-xl bg-primary text-black font-bold flex gap-2 items-center"><Download className="w-4 h-4"/>PDF</button><button onClick={()=>window.open(`/report/${current.public_slug}`,'_blank')} className="px-4 py-2 rounded-xl border border-border flex gap-2 items-center"><Eye className="w-4 h-4"/>Preview</button><button onClick={()=>publish(current)} className="px-4 py-2 rounded-xl border border-border flex gap-2 items-center"><Globe2 className="w-4 h-4"/>{current.status==='published'?'Unpublish':'Publish'}</button></div></div>
     <div className="grid grid-cols-2 md:grid-cols-5 gap-3 mt-6">{Object.entries(current.snapshot?.summary||{}).map(([k,v])=><div key={k} className="rounded-xl bg-secondary p-3"><div className="font-heading text-2xl">{v}</div><div className="text-[10px] uppercase text-muted-foreground">{k.replaceAll('_',' ')}</div></div>)}</div>
    </section>
    <section className="rounded-3xl border border-border bg-card p-6"><h3 className="font-heading text-2xl mb-4">EDITABLE NARRATIVE SECTIONS</h3><div className="space-y-5">{sections.map(s=><SectionEditor key={s.id} section={s} onSave={saveSection}/>)}</div></section>
    <section className="rounded-3xl border border-border bg-card p-6"><h3 className="font-heading text-2xl flex gap-2 items-center"><BarChart3 className="text-primary"/>CAPTURED WHILE COMPETITION RUNS</h3><p className="text-sm text-muted-foreground mt-2">The stored snapshot preserves analytics, results, sport statistics, media, sponsors and newsroom coverage at generation time. Refreshing the report captures the latest state without destroying earlier archived reports.</p></section>
   </>:<div className="rounded-3xl border border-dashed border-border p-12 text-center text-muted-foreground"><FileText className="w-10 h-10 mx-auto mb-3"/>Generate a report to begin.</div>}</main>
  </div>
 </div>
}
function SectionEditor({section,onSave}){const [body,setBody]=useState(section.body||'');return <div><div className="flex items-center justify-between"><label className="font-bold">{section.title}</label><button onClick={()=>onSave(section,body)} className="text-xs text-primary flex gap-1 items-center"><Save className="w-3 h-3"/>Save</button></div><textarea value={body} onChange={e=>setBody(e.target.value)} rows={5} className="w-full mt-2 rounded-xl bg-secondary border border-border p-3 text-sm" placeholder={`Write ${section.title.toLowerCase()}...`}/></div>}
