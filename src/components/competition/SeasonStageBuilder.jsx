import React, { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Plus, Trash2, ChevronDown, ChevronUp, Save } from "lucide-react";
import { skor } from "@/api/skorClient";
import { useToast } from "@/components/ui/use-toast";

const TYPES = [
  ["league", "League"], ["group", "Group stage"], ["knockout", "Knockout"],
  ["play_in", "Play-in"], ["round_of_32", "Round of 32"], ["round_of_16", "Round of 16"],
  ["quarter_final", "Quarter-final"], ["semi_final", "Semi-final"], ["third_place", "Third-place"], ["final", "Final"],
];

const labelFor = type => TYPES.find(x => x[0] === type)?.[1] || type || "Stage";
const slugify = value => String(value || "stage").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");

export default function SeasonStageBuilder({ season, competition, tournamentId, stages = [], onChanged }) {
  const { toast } = useToast();
  const [saving, setSaving] = useState(false);
  const [expanded, setExpanded] = useState(null);
  const ordered = useMemo(() => [...stages].sort((a,b) => Number(a.order_index ?? a.order ?? 0) - Number(b.order_index ?? b.order ?? 0)), [stages]);

  const addStage = async () => {
    const order = ordered.length;
    setSaving(true);
    try {
      const row = await skor.entities.CompetitionStage.create({
        competition_id: competition?.id,
        season_id: season?.id,
        tournament_id: tournamentId || null,
        name: order === 0 ? "Group Stage" : `Stage ${order + 1}`,
        slug: `${slugify(season?.name)}-stage-${order + 1}`,
        stage_type: order === 0 ? "group" : "knockout",
        format: order === 0 ? "Group Stage" : "Knockout",
        order_index: order,
        status: "Draft",
        is_active: order === 0,
        is_current: order === 0,
        fixtures_generated: false,
        auto_advance: order === 0,
        groups_count: order === 0 ? 2 : 1,
        teams_per_group: 4,
        qualifiers_per_group: 2,
        home_away: false,
      });
      setExpanded(row?.id || null);
      await onChanged?.();
    } catch (e) { toast({ title: "Could not add stage", description: e?.message, variant: "destructive" }); }
    finally { setSaving(false); }
  };

  const patch = async (stage, values) => {
    setSaving(true);
    try {
      await skor.entities.CompetitionStage.update(stage.id, values);
      await onChanged?.();
      toast({ title: "Stage saved" });
    } catch (e) { toast({ title: "Could not save stage", description: e?.message, variant: "destructive" }); }
    finally { setSaving(false); }
  };

  const remove = async stage => {
    if (!window.confirm(`Remove ${stage.name || "this stage"}?`)) return;
    setSaving(true);
    try {
      await skor.entities.CompetitionStage.delete(stage.id);
      await Promise.all(ordered.filter(x => x.id !== stage.id).map((x, i) => skor.entities.CompetitionStage.update(x.id, { order_index: i })));
      await onChanged?.();
    } catch (e) { toast({ title: "Could not remove stage", description: e?.message, variant: "destructive" }); }
    finally { setSaving(false); }
  };

  const move = async (stage, delta) => {
    const i = ordered.findIndex(x => x.id === stage.id), j = i + delta;
    if (i < 0 || j < 0 || j >= ordered.length) return;
    setSaving(true);
    try {
      // temporary order avoids the unique season/order constraint while swapping
      await skor.entities.CompetitionStage.update(stage.id, { order_index: 9999 });
      await skor.entities.CompetitionStage.update(ordered[j].id, { order_index: i });
      await skor.entities.CompetitionStage.update(stage.id, { order_index: j });
      await onChanged?.();
    } catch (e) { toast({ title: "Could not reorder stages", description: e?.message, variant: "destructive" }); }
    finally { setSaving(false); }
  };

  return <div className="rounded-2xl border border-border bg-card p-5">
    <div className="flex items-start justify-between gap-4">
      <div><h2 className="font-heading text-xl">Stages & format</h2><p className="mt-1 text-sm text-muted-foreground">Build the season in the order matches will be played. Completed stages stay in history when the next stage begins.</p></div>
      <Button size="sm" onClick={addStage} disabled={saving} className="gap-1"><Plus className="w-4 h-4"/> Add stage</Button>
    </div>
    <div className="mt-5 space-y-3">
      {ordered.length === 0 && <div className="rounded-xl border border-dashed border-border p-6 text-center"><p className="font-semibold">No stages yet</p><p className="mt-1 text-sm text-muted-foreground">Add the first stage. You can mix groups, league and knockout stages in one season.</p></div>}
      {ordered.map((stage, i) => <StageRow key={stage.id} stage={stage} index={i} total={ordered.length} expanded={expanded === stage.id} setExpanded={setExpanded} patch={patch} remove={remove} move={move} saving={saving}/>) }
    </div>
  </div>;
}

function StageRow({ stage, index, total, expanded, setExpanded, patch, remove, move, saving }) {
  const [draft, setDraft] = useState(stage);
  React.useEffect(() => setDraft(stage), [stage]);
  const set = (k,v) => setDraft(p => ({...p,[k]:v}));
  const type = draft.stage_type || "group";
  const groupLike = type === "group";
  return <div className="rounded-xl border border-border overflow-hidden">
    <div className="flex items-center gap-3 p-3">
      <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-secondary text-xs font-black">{index + 1}</div>
      <button className="min-w-0 flex-1 text-left" onClick={() => setExpanded(expanded ? null : stage.id)}><p className="truncate text-sm font-semibold">{stage.name || labelFor(type)}</p><p className="text-xs text-muted-foreground">{labelFor(type)}{groupLike ? ` • ${stage.groups_count || 1} groups • top ${stage.qualifiers_per_group || 2} advance` : stage.home_away ? " • two legs" : " • single leg"}</p></button>
      {stage.is_current ? <Badge>Current</Badge> : String(stage.status).toLowerCase()==='draft' ? <Badge variant="outline">Prepared</Badge> : null}
      <Button size="icon" variant="ghost" onClick={() => move(stage,-1)} disabled={saving || index === 0}><ChevronUp className="w-4 h-4"/></Button>
      <Button size="icon" variant="ghost" onClick={() => move(stage,1)} disabled={saving || index === total-1}><ChevronDown className="w-4 h-4"/></Button>
    </div>
    {expanded && <div className="border-t border-border p-4 grid sm:grid-cols-2 gap-4">
      <div><Label>Stage name</Label><Input value={draft.name || ""} onChange={e=>set("name",e.target.value)}/></div>
      <div><Label>Stage type</Label><select value={type} onChange={e=>{set("stage_type",e.target.value);set("format",labelFor(e.target.value));}} className="w-full h-10 rounded-md border border-input bg-background px-3 text-sm">{TYPES.map(([v,l])=><option key={v} value={v}>{l}</option>)}</select></div>
      {groupLike && <><div><Label>Number of groups</Label><Input type="number" min="1" value={draft.groups_count || 1} onChange={e=>set("groups_count",Number(e.target.value))}/></div><div><Label>Teams per group</Label><Input type="number" min="2" value={draft.teams_per_group || 4} onChange={e=>set("teams_per_group",Number(e.target.value))}/></div><div><Label>Teams advancing per group</Label><Input type="number" min="1" value={draft.qualifiers_per_group || 2} onChange={e=>set("qualifiers_per_group",Number(e.target.value))}/></div></>}
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={!!draft.home_away} onChange={e=>set("home_away",e.target.checked)}/> Home and away legs</label>
      {groupLike&&<label className="flex items-start gap-2 text-sm sm:col-span-2"><input type="checkbox" className="mt-1" checked={!!draft.auto_advance} onChange={e=>set('auto_advance',e.target.checked)}/><span>Advance automatically after the group stage<p className="mt-1 text-xs text-muted-foreground">Prepare a knockout stage next. Once every group fixture has a published final result and qualification ties are resolved, SKOR fills the bracket and makes knockout current. Top two per group, with paired groups, are supported.</p></span></label>}
      {stage.progression_error&&<p role="alert" className="text-sm text-destructive sm:col-span-2">Progression needs attention: {stage.progression_error}</p>}
      <div className="sm:col-span-2 flex items-center justify-between gap-3 pt-2"><Button variant="ghost" className="text-destructive" onClick={()=>remove(stage)} disabled={saving}><Trash2 className="w-4 h-4 mr-1"/>Remove</Button><Button onClick={()=>patch(stage,{name:draft.name,slug:slugify(draft.name),stage_type:draft.stage_type,format:draft.format || labelFor(draft.stage_type),groups_count:Number(draft.groups_count)||1,teams_per_group:Number(draft.teams_per_group)||4,qualifiers_per_group:Number(draft.qualifiers_per_group)||2,home_away:!!draft.home_away,auto_advance:groupLike&&!!draft.auto_advance})} disabled={saving}><Save className="w-4 h-4 mr-1"/>Save stage</Button></div>
    </div>}
  </div>;
}
