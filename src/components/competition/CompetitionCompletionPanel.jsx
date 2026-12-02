import React, { useEffect, useMemo, useState } from "react";
import { CheckCircle2, AlertTriangle, Clock3, Trophy, ArrowRight, Archive, FileText, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { skor } from "@/api/skorClient";
import { archiveSeasonToHistory } from "@/lib/competitionFlow";
import { toast } from "sonner";

const DONE = new Set(["completed","finished","full time","full-time","ended","closed"]);
const roundWeight = (m={}) => {
  const s=`${m.round_name||""} ${m.stage||""}`.toLowerCase();
  if(s.includes("final")&&!s.includes("semi")) return 50;
  if(s.includes("semi")) return 40;
  if(s.includes("quarter")) return 30;
  if(s.includes("round of 16")||s.includes("last 16")) return 20;
  return Number(m.round_number||0);
};

export default function CompetitionCompletionPanel({ competition, season, matches=[], teams=[], standings=[], players=[], onCompleted }) {
  const [checklist,setChecklist]=useState(null);
  const [loading,setLoading]=useState(false);
  const [completing,setCompleting]=useState(false);
  const [archived,setArchived]=useState(false);
  const tournamentId=season?.tournament_id;
  const ordered=useMemo(()=>[...matches].sort((a,b)=>roundWeight(a)-roundWeight(b)||String(a.match_date||"").localeCompare(String(b.match_date||""))),[matches]);
  const nextFixture=ordered.find(m=>!DONE.has(String(m.status||"").toLowerCase()) && !["cancelled","canceled","void"].includes(String(m.status||"").toLowerCase()));
  const lastCompleted=[...ordered].reverse().find(m=>DONE.has(String(m.status||"").toLowerCase()));

  async function refresh(){
    if(!tournamentId)return;
    setLoading(true);
    const [{data,error},history] = await Promise.all([
      skor.supabase.rpc("get_competition_completion_checklist_v68_3",{p_tournament_id:tournamentId}),
      skor.entities.HistoricalSeason.filter({season_id:season.id},"",1).catch(()=>[]),
    ]);
    setLoading(false);
    if(error){toast.error(error.message);return;}
    setChecklist(data);
    setArchived(Boolean(history?.[0]));
  }
  useEffect(()=>{refresh();},[tournamentId]);

  async function complete(){
    if(!tournamentId||!season?.id||!competition?.id)return;
    setCompleting(true);
    try{
      const {data,error}=await skor.supabase.rpc("complete_competition_v68_3",{p_tournament_id:tournamentId});
      if(error)throw error;
      const freshSeason=(await skor.entities.Season.filter({id:season.id},"",1))?.[0]||season;
      await archiveSeasonToHistory({season:freshSeason,competition,championForm:{champion_team_name:data?.closure?.champion_team_name||freshSeason.champion_team_name||"",runner_up_team:data?.closure?.runner_up_team_name||""},teams,standings,matches,tournamentPlayers:players,user:null});
      toast.success(`${data?.closure?.champion_team_name||"Champion"} recorded. Competition completed and archived.`);
      await refresh();
      onCompleted?.();
    }catch(e){toast.error(e?.message||"Could not complete competition");}
    finally{setCompleting(false);}
  }

  if(!season||!tournamentId)return null;
  const lifecycleEnded=String(season.status||"").toLowerCase()==="ended"||String(competition?.status||"").toLowerCase()==="completed";
  const completed=archived;
  const blockers=Object.values(checklist?.blockers||{}).filter(Boolean);
  const warnings=Object.values(checklist?.warnings||{}).filter(Boolean);

  return <div className="rounded-2xl border border-border/60 bg-card overflow-hidden">
    <div className="p-5 sm:p-6 border-b border-border/50 flex items-start justify-between gap-4 flex-wrap">
      <div>
        <p className="text-xs font-black uppercase tracking-[.18em] text-primary">Competition Progression</p>
        <h2 className="font-heading text-2xl mt-1">NEXT FIXTURE → FINAL → PERMANENT HISTORY</h2>
        <p className="text-sm text-muted-foreground mt-2">Results advance the competition automatically. Completing the edition locks the champion into History and Hall of Fame without deleting the live record.</p>
      </div>
      <Button variant="outline" size="sm" onClick={refresh} disabled={loading}><RefreshCw className={`w-4 h-4 mr-2 ${loading?"animate-spin":""}`}/>Refresh</Button>
    </div>

    <div className="grid md:grid-cols-3 gap-px bg-border/50">
      <div className="bg-card p-5">
        <p className="text-xs uppercase text-muted-foreground font-bold">Last completed</p>
        <p className="font-semibold mt-2">{lastCompleted?`${lastCompleted.home_team_name} ${lastCompleted.home_score??""}–${lastCompleted.away_score??""} ${lastCompleted.away_team_name}`:"No completed match yet"}</p>
        {lastCompleted?.round_name&&<p className="text-xs text-muted-foreground mt-1">{lastCompleted.round_name}</p>}
      </div>
      <div className="bg-card p-5">
        <p className="text-xs uppercase text-muted-foreground font-bold">Next fixture</p>
        <p className="font-semibold mt-2">{nextFixture?`${nextFixture.home_team_name||"TBC"} vs ${nextFixture.away_team_name||"TBC"}`:"No remaining fixture"}</p>
        <p className="text-xs text-muted-foreground mt-1">{nextFixture?.round_name||nextFixture?.match_date||"Edition schedule complete"}</p>
      </div>
      <div className="bg-card p-5">
        <p className="text-xs uppercase text-muted-foreground font-bold">Archive status</p>
        <p className="font-semibold mt-2 flex items-center gap-2">{completed?<><CheckCircle2 className="w-4 h-4 text-emerald-500"/>Archived</>:lifecycleEnded?<><Archive className="w-4 h-4 text-primary"/>Ready to archive</>:<><Clock3 className="w-4 h-4 text-amber-500"/>Active</>}</p>
        <p className="text-xs text-muted-foreground mt-1">{checklist?.champion_team_name?`Champion: ${checklist.champion_team_name}`:"Champion is set when the final/league table is reconciled."}</p>
      </div>
    </div>

    <div className="p-5 sm:p-6 space-y-4">
      <div className="grid sm:grid-cols-4 gap-3">
        {[
          ["Matches",`${checklist?.completed_matches??0}/${checklist?.total_matches??0}`,checklist?.open_matches===0],
          ["Published",`${Math.max(0,(checklist?.completed_matches??0)-(checklist?.unpublished_matches??0))}/${checklist?.completed_matches??0}`,checklist?.unpublished_matches===0],
          ["Result queries",String(checklist?.unresolved_result_queries??0),checklist?.unresolved_result_queries===0],
          ["Documents",String((checklist?.official_documents??0)+(checklist?.submitted_documents??0)),true],
        ].map(([label,value,ok])=><div key={label} className="rounded-xl border border-border/50 bg-secondary/20 p-4"><div className="flex items-center justify-between"><span className="text-xs text-muted-foreground">{label}</span>{ok?<CheckCircle2 className="w-4 h-4 text-emerald-500"/>:<AlertTriangle className="w-4 h-4 text-amber-500"/>}</div><p className="font-heading text-2xl mt-2">{value}</p></div>)}
      </div>

      {blockers.length>0&&<div className="rounded-xl border border-amber-500/30 bg-amber-500/5 p-4"><p className="text-sm font-bold text-amber-400 mb-2">Completion blockers</p>{blockers.map(x=><p key={x} className="text-sm text-muted-foreground">• {x}</p>)}</div>}
      {warnings.length>0&&<div className="rounded-xl border border-border bg-secondary/20 p-4"><p className="text-sm font-bold mb-1 flex items-center gap-2"><FileText className="w-4 h-4"/>Document note</p>{warnings.map(x=><p key={x} className="text-sm text-muted-foreground">{x}</p>)}</div>}

      <div className="flex items-center justify-between gap-4 flex-wrap pt-1">
        <div className="text-sm text-muted-foreground flex items-center gap-2"><Trophy className="w-4 h-4 text-primary"/>{completed?"This edition remains permanently available in public History and Hall of Fame.":"Complete later if documents or reviews still need attention."}</div>
        {!completed&&<Button onClick={complete} disabled={completing||!checklist?.ready_to_complete} className="bg-primary text-primary-foreground font-black"><Archive className="w-4 h-4 mr-2"/>{completing?"Completing…":"Complete Competition"}<ArrowRight className="w-4 h-4 ml-2"/></Button>}
      </div>
    </div>
  </div>;
}
