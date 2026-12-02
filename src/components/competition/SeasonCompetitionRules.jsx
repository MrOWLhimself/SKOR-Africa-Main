import React, { useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Save, ShieldCheck, GitBranch, Trophy } from "lucide-react";
import { skor } from "@/api/skorClient";
import { useToast } from "@/components/ui/use-toast";

import PlayoffRulesEditor from './PlayoffRulesEditor';
import { validatePlayoffRules } from '@/lib/playoffDraw';

const DEFAULTS = {
  qualify_per_group: 2,
  best_additional_position: 3,
  best_additional_count: 0,
  knockout_field: 16,
  ranking: ["points","goal_difference","goals_scored","wins","fair_play","drawing_of_lots"],
  protect_group_rematches_until: "semi_final",
  automatic_seeding: true,
  automatic_progression: true,
  knockout_resolution_default: "direct_penalties",
  knockout_resolution: {},
};
const KO = [[32,"Round of 32"],[16,"Round of 16"],[8,"Quarter-final"],[4,"Semi-final"],[2,"Final"]];
const RES = [["direct_penalties","Direct penalties if level"],["extra_time_penalties","Extra time, then penalties"],["replay","Replay / organizer resolution"]];
const RANK_LABELS={points:"Points",goal_difference:"Goal difference",goals_scored:"Goals scored",wins:"Wins",fair_play:"Fair play / discipline",drawing_of_lots:"Drawing of lots"};

export default function SeasonCompetitionRules({ season, tournament, stages=[], onChanged }) {
  const { toast } = useToast();
  const [saving,setSaving]=useState(false);
  const groupStage=useMemo(()=>stages.find(s=>String(s.stage_type||"").toLowerCase()==="group"),[stages]);
  const base=useMemo(()=>({ ...DEFAULTS, ...(season?.rules||{}), ...(tournament?.qualification_rules||{}) }),[season,tournament]);
  const [r,setR]=useState(base);
  useEffect(()=>setR(base),[base]);
  const groups=Number(groupStage?.groups_count||0), per=Number(r.qualify_per_group||2), extra=Number(r.best_additional_count||0);
  const customGroups=!!r.group_rules?.length;
  const automatic=groups*per, total=customGroups?r.group_rules.reduce((sum,g)=>sum+Number(g.direct_qualifiers||0)+(Number(g.playoff_rank_end)-Number(g.playoff_rank_start)+1)/2,0):automatic+extra;
  const set=(k,v)=>setR(p=>({...p,[k]:v}));
  const setRound=(n,v)=>setR(p=>({...p,knockout_resolution:{...(p.knockout_resolution||{}),[n]:v}}));
  const save=async()=>{
    setSaving(true);
    try{
      validatePlayoffRules(r);
      const payload={...r,format:r.format||"group_knockout",qualify_per_group:per,best_additional_position:Number(r.best_additional_position||3),best_additional_count:extra,knockout_field:Number(r.knockout_field||total||16),group_stage_draws:true,penalties_group_stage:false,automatic_progression:customGroups?false:r.automatic_progression,auto_progression:customGroups?false:r.auto_progression};
      await skor.entities.Season.update(season.id,{rules:payload});
      if(tournament?.id) await skor.entities.Tournament.update(tournament.id,{qualification_rules:payload});
      if(!customGroups && groupStage?.id && Number(groupStage.qualifiers_per_group||0)!==per) await skor.entities.CompetitionStage.update(groupStage.id,{qualifiers_per_group:per});
      await onChanged?.();
      toast({title:"Qualification & knockout rules saved",description:"Group matches remain draw-enabled. Penalty rules apply only to knockout rounds."});
    }catch(e){toast({title:"Could not save rules",description:e?.message,variant:"destructive"});}
    finally{setSaving(false);}
  };
  return <div className="space-y-4">
    <section className="rounded-2xl border border-border bg-card p-5">
      <div className="flex items-start justify-between gap-4"><div><div className="flex items-center gap-2"><Trophy className="w-5 h-5 text-primary"/><h2 className="font-heading text-xl">Qualification rules</h2></div><p className="mt-1 text-sm text-muted-foreground">Configure who leaves the groups and enters the knockout bracket. No penalties are used in the group stage.</p></div><Badge variant="outline">{total||0} qualifiers</Badge></div>
      <div className="mt-5 grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div hidden={customGroups}><Label>Automatic qualifiers per group</Label><Input type="number" min="1" value={r.qualify_per_group} onChange={e=>set("qualify_per_group",Number(e.target.value))}/></div>
        <div hidden={customGroups}><Label>Extra position to compare</Label><Input type="number" min="1" value={r.best_additional_position} onChange={e=>set("best_additional_position",Number(e.target.value))}/><p className="mt-1 text-xs text-muted-foreground">Example: 3 = best third-placed teams.</p></div>
        <div hidden={customGroups}><Label>Extra teams to qualify</Label><Input type="number" min="0" value={r.best_additional_count} onChange={e=>set("best_additional_count",Number(e.target.value))}/></div>
        <div><Label>Knockout field</Label><select className="w-full h-10 rounded-md border border-input bg-background px-3 text-sm" value={r.knockout_field||16} onChange={e=>set("knockout_field",Number(e.target.value))}>{[32,16,8,4,2].map(n=><option key={n} value={n}>{n} teams</option>)}</select></div>
      </div>
      <div hidden={customGroups} className="mt-4 rounded-xl bg-secondary p-4 text-sm"><b>{groups||"Configured"} groups × top {per}</b>{extra>0?<> + <b>best {extra} team{extra===1?"":"s"} finishing {r.best_additional_position}</b></>:null} = <b>{total} knockout qualifiers</b>.</div>
      <div className="mt-5"><Label>Cross-group ranking order</Label><div className="mt-2 flex flex-wrap gap-2">{(r.ranking||DEFAULTS.ranking).map((x,i)=><Badge key={x} variant="secondary">{i+1}. {RANK_LABELS[x]||x}</Badge>)}</div><p className="mt-2 text-xs text-muted-foreground">Fair play uses Match Centre discipline data after points, goal difference, goals scored and wins. Head-to-head is not used between teams from different groups.</p></div>
    </section>

    <PlayoffRulesEditor rules={r} onChange={setR} onError={description=>toast({title:"Check playoff pairings",description,variant:"destructive"})}/>
    {customGroups&&<p className="rounded-xl border border-border p-4 text-sm">{total} teams advance after the playoffs. Custom group playoffs require organizer confirmation before fixtures are published.</p>}
    <section hidden={customGroups} className="rounded-2xl border border-border bg-card p-5">
      <div className="flex items-center gap-2"><GitBranch className="w-5 h-5 text-primary"/><h2 className="font-heading text-xl">Automatic knockout bracket</h2></div>
      <div className="mt-4 grid sm:grid-cols-3 gap-3">
        <label className="rounded-xl border border-border p-4 flex gap-3"><input type="checkbox" checked={!!r.automatic_seeding} onChange={e=>set("automatic_seeding",e.target.checked)}/><span><b className="block text-sm">Automatic seeding</b><span className="text-xs text-muted-foreground">Generate R32/R16/QF/SF/Final from qualified teams.</span></span></label>
        <label className="rounded-xl border border-border p-4 flex gap-3"><input type="checkbox" checked={r.protect_group_rematches_until==="semi_final"} onChange={e=>set("protect_group_rematches_until",e.target.checked?"semi_final":"none")}/><span><b className="block text-sm">Protect group rematches</b><span className="text-xs text-muted-foreground">Former group opponents cannot meet again before the semi-final.</span></span></label>
        <label className="rounded-xl border border-border p-4 flex gap-3"><input type="checkbox" checked={true} readOnly/><span><b className="block text-sm">Automatic progression</b><span className="text-xs text-muted-foreground">Published knockout winners advance to the next bracket slot automatically.</span></span></label>
      </div>
    </section>

    <section className="rounded-2xl border border-border bg-card p-5">
      <div className="flex items-center gap-2"><ShieldCheck className="w-5 h-5 text-primary"/><h2 className="font-heading text-xl">Knockout match resolution</h2></div>
      <p className="mt-1 text-sm text-muted-foreground">Penalty controls are knockout-only. Group-stage draws remain valid and never open a shootout.</p>
      <div className="mt-4 grid md:grid-cols-2 gap-3">{KO.filter(([n])=>n<=Number(r.knockout_field||16)).map(([n,label])=><div key={n} className="rounded-xl border border-border p-4"><Label>{label}</Label><select className="mt-2 w-full h-10 rounded-md border border-input bg-background px-3 text-sm" value={r.knockout_resolution?.[n]||r.knockout_resolution_default||"direct_penalties"} onChange={e=>setRound(n,e.target.value)}>{RES.map(([v,l])=><option key={v} value={v}>{l}</option>)}</select></div>)}</div>
      <div className="mt-5 flex justify-end"><Button onClick={save} disabled={saving}><Save className="w-4 h-4 mr-2"/>{saving?"Saving…":"Save competition rules"}</Button></div>
    </section>
  </div>;
}
