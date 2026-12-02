import React, { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { skor } from "@/api/skorClient";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { BarChart3, FileText, Trophy, ShieldAlert, Handshake, MousePointerClick, Eye, Heart, Users, Plus } from "lucide-react";
import { useToast } from "@/components/ui/use-toast";

const finished = s => ["completed","finished","full_time","full-time","ft"].includes(String(s||"").toLowerCase());
const n = v => Number(v || 0);
const fmt = v => n(v).toLocaleString();

export default function SeasonIntelligenceCommercial({ season, competition, tournamentId, matches = [], teams = [], isOrganizer }) {
  const seasonId = season?.id;
  const qc = useQueryClient();
  const { toast } = useToast();
  const [creatingReport, setCreatingReport] = useState(false);
  const [sponsor, setSponsor] = useState({ company_name:"", tier:"Partner", website_url:"", logo_url:"" });

  const { data: events = [] } = useQuery({
    queryKey:["season-intel-events",seasonId],
    queryFn: async()=>{
      if(!seasonId) return [];
      const bySeason = await skor.supabase.from("match_events").select("*").eq("season_id",seasonId).limit(5000);
      if(!bySeason.error) return bySeason.data || [];
      const ids = matches.map(m=>m.id).filter(Boolean);
      if(!ids.length) return [];
      const fallback = await skor.supabase.from("match_events").select("*").in("match_id",ids).limit(5000);
      if(fallback.error) throw fallback.error;
      return fallback.data || [];
    }, enabled:!!seasonId
  });
  const { data: reports = [] } = useQuery({ queryKey:["season-reports",seasonId], queryFn:async()=>{ const r=await skor.supabase.from("competition_reports").select("*").eq("season_id",seasonId).order("created_at",{ascending:false}); if(r.error) throw r.error; return r.data||[]; }, enabled:!!seasonId });
  const { data: records = [] } = useQuery({ queryKey:["season-records",seasonId], queryFn:async()=>{ const r=await skor.supabase.from("season_records").select("*").eq("season_id",seasonId).order("set_at",{ascending:false}); if(r.error) throw r.error; return r.data||[]; }, enabled:!!seasonId });
  const { data: discipline = [] } = useQuery({ queryKey:["season-discipline",seasonId], queryFn:async()=>{ const r=await skor.supabase.from("season_player_discipline").select("*").eq("season_id",seasonId).order("created_at",{ascending:false}); if(r.error) throw r.error; return r.data||[]; }, enabled:!!seasonId });
  const { data: sponsors = [] } = useQuery({ queryKey:["season-sponsors",seasonId], queryFn:async()=>{ const r=await skor.supabase.from("tournament_sponsors").select("*").eq("season_id",seasonId).order("display_order",{ascending:true}); if(r.error) throw r.error; return r.data||[]; }, enabled:!!seasonId });
  const { data: sponsorMetrics = [] } = useQuery({ queryKey:["season-sponsor-metrics",seasonId], queryFn:async()=>{ const r=await skor.supabase.from("sponsor_metrics").select("*").eq("season_id",seasonId).limit(5000); if(r.error) throw r.error; return r.data||[]; }, enabled:!!seasonId });

  const stats = useMemo(()=>{
    const played=matches.filter(m=>finished(m.status));
    const goals=played.reduce((a,m)=>a+n(m.home_score)+n(m.away_score),0);
    const yellows=events.filter(e=>String(e.event_type).toLowerCase()==="yellow_card").length;
    const reds=events.filter(e=>["red_card","second_yellow","second_yellow_red"].includes(String(e.event_type).toLowerCase())).length;
    const scorers=new Map();
    events.filter(e=>["goal","penalty_goal"].includes(String(e.event_type).toLowerCase())).forEach(e=>{const k=e.profile_id||e.player_id||e.player_name||e.display_name; if(k) scorers.set(k,{name:e.player_name||e.display_name||"Player",value:(scorers.get(k)?.value||0)+1});});
    return {played:played.length,total:matches.length,goals,yellows,reds,avg:played.length?(goals/played.length).toFixed(2):"0.00",top:[...scorers.values()].sort((a,b)=>b.value-a.value).slice(0,10)};
  },[matches,events]);
  const ad = useMemo(()=>sponsorMetrics.reduce((a,m)=>({impressions:a.impressions+n(m.impressions),reach:a.reach+n(m.unique_reach),clicks:a.clicks+n(m.clicks),engagements:a.engagements+n(m.engagements),likes:a.likes+n(m.likes),leads:a.leads+n(m.lead_captures),checkins:a.checkins+n(m.checkins)}),{impressions:0,reach:0,clicks:0,engagements:0,likes:0,leads:0,checkins:0}),[sponsorMetrics]);
  const ctr=ad.impressions?((ad.clicks/ad.impressions)*100).toFixed(2):"0.00";

  async function generateReport(){
    setCreatingReport(true);
    try{
      const id=`season-${seasonId}-${Date.now()}`;
      const payload={id,season_id:seasonId,competition_id:competition?.id||season?.competition_id,tournament_id:tournamentId||null,report_type:season?.status==="Ended"?"final_season":"season_snapshot",title:`${competition?.name||"Competition"} — ${season?.name||"Season"} Report`,status:"draft",template_key:"season-intelligence",snapshot:{statistics:stats,records,discipline:{total:discipline.length,active:discipline.filter(d=>d.status==="active").length},sponsorship:{sponsors:sponsors.length,...ad,ctr:Number(ctr)}},analytics_snapshot:{sponsorship:{...ad,ctr:Number(ctr)}},generated_at:new Date().toISOString()};
      const r=await skor.supabase.from("competition_reports").insert(payload); if(r.error) throw r.error;
      await qc.invalidateQueries({queryKey:["season-reports",seasonId]}); toast({title:"Season report generated"});
    }catch(e){toast({title:"Report could not be generated",description:e.message,variant:"destructive"});}finally{setCreatingReport(false);}
  }
  async function addSponsor(){
    if(!sponsor.company_name.trim()) return;
    const payload={id:`season-sponsor-${seasonId}-${Date.now()}`,season_id:seasonId,competition_id:competition?.id||season?.competition_id,tournament_id:tournamentId||null,company_name:sponsor.company_name.trim(),tier:sponsor.tier||"Partner",website_url:sponsor.website_url||null,logo_url:sponsor.logo_url||null,is_active:true,display_order:sponsors.length+1};
    const r=await skor.supabase.from("tournament_sponsors").insert(payload); if(r.error){toast({title:"Sponsor could not be added",description:r.error.message,variant:"destructive"});return;} setSponsor({company_name:"",tier:"Partner",website_url:"",logo_url:""}); qc.invalidateQueries({queryKey:["season-sponsors",seasonId]});
  }

  return <Tabs defaultValue="statistics" className="space-y-5">
    <TabsList className="bg-secondary flex-wrap h-auto"><TabsTrigger value="statistics">Statistics</TabsTrigger><TabsTrigger value="records">Records</TabsTrigger><TabsTrigger value="discipline">Discipline</TabsTrigger><TabsTrigger value="reports">Reports</TabsTrigger><TabsTrigger value="sponsorship">Sponsorship</TabsTrigger></TabsList>
    <TabsContent value="statistics" className="space-y-5"><SectionTitle icon={BarChart3} title="Season statistics" text="Live season numbers calculated from this season's matches and Match Centre events."/><div className="grid grid-cols-2 md:grid-cols-5 gap-3"><Metric label="Played" value={`${stats.played}/${stats.total}`}/><Metric label="Goals" value={stats.goals}/><Metric label="Goals / match" value={stats.avg}/><Metric label="Yellow cards" value={stats.yellows}/><Metric label="Red cards" value={stats.reds}/></div><Panel title="Top scorers">{stats.top.length?stats.top.map((p,i)=><Row key={i} left={`${i+1}. ${p.name}`} right={`${p.value} goals`}/>):<Empty text="Scorer statistics will appear after goal events are recorded in Match Centre."/>}</Panel></TabsContent>
    <TabsContent value="records" className="space-y-5"><SectionTitle icon={Trophy} title="Season records" text="Record-breaking performances stay attached to this season and can feed competition all-time history."/><Panel>{records.length?records.map(r=><Row key={r.id} left={r.title||r.record_key} sub={r.holder_name||r.value_text} right={r.value_numeric!=null?`${r.value_numeric} ${r.unit||""}`:"Record"}/>):<Empty text="No season records have been registered yet."/>}</Panel></TabsContent>
    <TabsContent value="discipline" className="space-y-5"><SectionTitle icon={ShieldAlert} title="Discipline" text="Season sanctions, suspension service and remaining matches."/><div className="grid grid-cols-2 md:grid-cols-3 gap-3"><Metric label="Sanctions" value={discipline.length}/><Metric label="Active" value={discipline.filter(d=>d.status==="active").length}/><Metric label="Served" value={discipline.filter(d=>d.status==="served").length}/></div><Panel>{discipline.length?discipline.map(d=><Row key={d.id} left={d.reason||d.sanction_type} sub={d.player_profile_id} right={`${Math.max(0,n(d.matches_suspended)-n(d.matches_served))} remaining`}/>):<Empty text="No disciplinary records for this season."/>}</Panel></TabsContent>
    <TabsContent value="reports" className="space-y-5"><SectionTitle icon={FileText} title="Season reports" text="Generate and archive reports without leaving the season workspace." action={isOrganizer?<Button onClick={generateReport} disabled={creatingReport}>{creatingReport?"Generating…":"Generate report"}</Button>:null}/><Panel>{reports.length?reports.map(r=><Row key={r.id} left={r.title} sub={`${r.report_type||"report"} · ${r.status||"draft"}`} right={r.generated_at?new Date(r.generated_at).toLocaleDateString():"Saved"}/>):<Empty text="No reports generated for this season yet."/>}</Panel></TabsContent>
    <TabsContent value="sponsorship" className="space-y-5"><SectionTitle icon={Handshake} title="Sponsorship & ads" text="Manage season sponsors and measure commercial performance."/><div className="grid grid-cols-2 md:grid-cols-4 gap-3"><Metric icon={Eye} label="Impressions" value={fmt(ad.impressions)}/><Metric icon={Users} label="Unique reach" value={fmt(ad.reach)}/><Metric icon={MousePointerClick} label="Clicks" value={fmt(ad.clicks)}/><Metric label="CTR" value={`${ctr}%`}/><Metric label="Engagements" value={fmt(ad.engagements)}/><Metric icon={Heart} label="Likes" value={fmt(ad.likes)}/><Metric label="Leads" value={fmt(ad.leads)}/><Metric label="Check-ins" value={fmt(ad.checkins)}/></div>{isOrganizer&&<div className="rounded-2xl border border-border bg-card p-5"><h3 className="font-heading text-xl">Add season sponsor</h3><div className="mt-4 grid md:grid-cols-4 gap-3"><input className="rounded-xl border border-border bg-background px-3 py-2 text-sm" placeholder="Company name" value={sponsor.company_name} onChange={e=>setSponsor({...sponsor,company_name:e.target.value})}/><input className="rounded-xl border border-border bg-background px-3 py-2 text-sm" placeholder="Tier" value={sponsor.tier} onChange={e=>setSponsor({...sponsor,tier:e.target.value})}/><input className="rounded-xl border border-border bg-background px-3 py-2 text-sm" placeholder="Website URL" value={sponsor.website_url} onChange={e=>setSponsor({...sponsor,website_url:e.target.value})}/><Button onClick={addSponsor}><Plus className="w-4 h-4 mr-1"/>Add sponsor</Button></div></div>}<Panel title="Season sponsors">{sponsors.length?sponsors.map(s=><Row key={s.id} left={s.company_name} sub={s.tier||s.category} right={<Badge variant="outline">{s.is_active===false?"Inactive":"Active"}</Badge>}/>):<Empty text="No sponsors have been assigned to this season yet."/>}</Panel></TabsContent>
  </Tabs>;
}
function SectionTitle({icon:Icon,title,text,action}){return <div className="flex items-start justify-between gap-4"><div><div className="flex items-center gap-2"><Icon className="w-5 h-5 text-primary"/><h2 className="font-heading text-2xl">{title}</h2></div><p className="mt-1 text-sm text-muted-foreground">{text}</p></div>{action}</div>}
function Metric({label,value,icon:Icon}){return <div className="rounded-2xl border border-border bg-card p-4">{Icon&&<Icon className="w-4 h-4 text-primary"/>}<p className="mt-2 text-[10px] uppercase tracking-widest text-muted-foreground font-bold">{label}</p><p className="mt-1 text-2xl font-heading">{value}</p></div>}
function Panel({title,children}){return <div className="rounded-2xl border border-border bg-card overflow-hidden">{title&&<div className="p-4 border-b border-border font-semibold">{title}</div>}<div className="divide-y divide-border/70">{children}</div></div>}
function Row({left,sub,right}){return <div className="p-4 flex items-center justify-between gap-4"><div><p className="text-sm font-semibold">{left}</p>{sub&&<p className="text-xs text-muted-foreground mt-1">{sub}</p>}</div><div className="text-sm font-semibold text-primary text-right">{right}</div></div>}
function Empty({text}){return <div className="p-8 text-center text-sm text-muted-foreground">{text}</div>}
