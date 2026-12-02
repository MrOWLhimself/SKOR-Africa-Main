import { standingsColumns, isVolleyballTable, volleyballTableNote } from '@/lib/standingsFormat';
import React, { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { skor } from "@/api/skorClient";
import { supabase } from "@/lib/supabase";
import EntityLink from "@/components/navigation/EntityLink";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

function StandingsTable({ rows, label, sport }) {
  const cols = standingsColumns(rows, sport);
  const sorted = [...rows].sort((a, b) => (Number(a.rank_position||0)&&Number(b.rank_position||0) ? Number(a.rank_position)-Number(b.rank_position) : Number(b.points||0)-Number(a.points||0) || Number(b.goal_difference||0)-Number(a.goal_difference||0) || Number(b.goals_for||0)-Number(a.goals_for||0)));
  return <div className="mb-4 overflow-hidden rounded-xl border border-border">
    {label && <div className="border-b border-border bg-secondary/60 px-4 py-2"><span className="text-xs font-extrabold uppercase tracking-widest text-primary">{label}</span></div>}
    <Table><TableHeader><TableRow className="bg-secondary/50"><TableHead className="w-10">#</TableHead><TableHead>Team</TableHead>{cols.map(([k, , t]) => <TableHead key={k} title={t} className="text-center">{k}</TableHead>)}<TableHead className="text-center font-bold">Pts</TableHead></TableRow></TableHeader>
      <TableBody>{sorted.map((s, i) => <TableRow key={s.id || `${s.stage_id || "legacy"}-${s.team_id || i}`}><TableCell className="font-medium">{s.rank_position || i + 1}</TableCell><TableCell className="font-medium"><EntityLink type="team" id={s.team_id} clubId={s.club_id} clubSlug={s.club_slug} name={s.team_name}>{s.team_name}</EntityLink></TableCell>{cols.map(([k, get]) => <TableCell key={k} className="text-center">{get(s)}</TableCell>)}<TableCell className="text-center font-bold text-primary">{s.points}</TableCell></TableRow>)}</TableBody>
    </Table>
    {isVolleyballTable(rows, sport) && <p className="border-t border-border px-4 py-2 text-xs text-muted-foreground">{volleyballTableNote}</p>}
  </div>;
}

function QualifiedTeams({ rows, teamsById }) {
  if (!rows.length) return <div className="rounded-2xl border border-dashed border-border p-8 text-center text-sm text-muted-foreground">Qualified teams will appear here only when SKOR has verified them from the official competition source.</div>;
  return <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{rows.map((q, index) => { const team=teamsById.get(q.team_id); const name=team?.name || q.team_id; return <article key={q.id} className="rounded-2xl border border-border bg-card p-4"><div className="flex items-start gap-3"><span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-primary/10 text-xs font-black text-primary">{q.qualification_rank || index + 1}</span><div className="min-w-0"><EntityLink type="team" id={q.team_id} clubId={q.club_id || team?.club_id} name={name} className="font-black">{name}</EntityLink><p className="mt-1 text-xs text-muted-foreground">{q.group_name ? `${q.group_name} · ` : ''}{q.qualification_reason || 'Verified qualifier'}</p></div></div></article>; })}</div>;
}

export default function StandingsTab({ standings, tournamentId, tournamentType }) {
  const [selectedStageId, setSelectedStageId] = useState("auto");
  const isGroupStage = tournamentType === "Group + Knockout" || tournamentType === "group";
  const { data: stages = [] } = useQuery({
    queryKey: ["competition-stages-v729", tournamentId],
    queryFn: async () => { const { data, error } = await supabase.from('competition_stages').select('id,name,slug,stage_type,format,order_index,is_active,is_current,is_frozen,status').eq('tournament_id', tournamentId).order('order_index'); if (error) throw error; return data || []; },
    enabled: !!tournamentId,
  });
  const tableStages = useMemo(() => stages.filter(s => ["league","group","qualifying","qualification","area"].includes(String(s.stage_type || "").toLowerCase())), [stages]);
  const scopedRows = useMemo(() => standings.filter(s => s.stage_id), [standings]);
  const legacyRows = useMemo(() => standings.filter(s => !s.stage_id), [standings]);
  const currentStage = tableStages.find(s => s.is_current) || tableStages.find(s => s.is_active);
  const activeStageId = selectedStageId === "legacy" ? null : selectedStageId !== "auto" ? selectedStageId : (currentStage?.id || tableStages.find(s => scopedRows.some(r => r.stage_id === s.id))?.id || null);
  const activeStage = tableStages.find(s => s.id === activeStageId);
  const activeType = String(activeStage?.stage_type || '').toLowerCase();
  const visibleStandings = activeStageId ? scopedRows.filter(s => s.stage_id === activeStageId) : (scopedRows.length > 0 ? scopedRows : legacyRows);

  const { data: qualifiers = [] } = useQuery({ queryKey: ['stage-qualifiers-v729', tournamentId], queryFn: async () => { const { data,error }=await supabase.from('competition_stage_qualifiers').select('id,team_id,club_id,source_stage_id,target_stage_id,qualification_status,qualification_rank,qualification_reason,group_name,confirmed_at').eq('tournament_id',tournamentId).eq('qualification_status','qualified').order('qualification_rank',{ascending:true,nullsFirst:false}); if(error)throw error; return data||[]; }, enabled: !!tournamentId });
  const { data: qualifierTeams = [] } = useQuery({ queryKey:['qualifier-teams-v729',tournamentId,qualifiers.map(q=>q.team_id).join('|')], queryFn: async()=>{const ids=[...new Set(qualifiers.map(q=>q.team_id).filter(Boolean))]; if(!ids.length)return[]; const {data,error}=await supabase.from('teams').select('id,name,club_id').in('id',ids);if(error)throw error;return data||[];}, enabled: qualifiers.length>0 });
  const teamsById = useMemo(() => new Map(qualifierTeams.map(t => [t.id,t])), [qualifierTeams]);

  const { data: groups = [] } = useQuery({ queryKey: ["tournament-groups", tournamentId, activeStageId], queryFn: () => skor.entities.TournamentGroup.filter({ tournament_id: tournamentId }, "group_order", 50), enabled: (isGroupStage || activeType === "group") && !!tournamentId });
  const { data: groupTeams = [] } = useQuery({ queryKey: ["tournament-group-teams", tournamentId, activeStageId], queryFn: () => skor.entities.GroupTeam.filter({ tournament_id: tournamentId }, "", 200), enabled: (isGroupStage || activeType === "group") && !!tournamentId });

  const renderByStoredGroupName = visibleStandings.some(s => s.group_name);
  return <div>
    {tableStages.length > 1 && <div className="mb-4 flex items-center justify-between gap-3 rounded-xl border border-border bg-card p-3"><div><p className="text-xs font-black uppercase tracking-wider text-primary">Competition stage</p><p className="text-xs text-muted-foreground">Current stage opens by default. Completed stages remain available as history.</p></div><Select value={activeStageId || "legacy"} onValueChange={setSelectedStageId}><SelectTrigger className="w-[210px]"><SelectValue /></SelectTrigger><SelectContent>{tableStages.map(stage => <SelectItem key={stage.id} value={stage.id}>{stage.name || stage.stage_type}{stage.is_current ? ' · Current' : ''}</SelectItem>)}{legacyRows.length > 0 && <SelectItem value="legacy">Legacy table</SelectItem>}</SelectContent></Select></div>}
    {activeType === 'qualification' ? <QualifiedTeams rows={qualifiers} teamsById={teamsById} /> : visibleStandings.length === 0 ? <div className="rounded-2xl border border-dashed border-border p-8 text-center text-sm text-muted-foreground">No standings have been recorded for this stage yet.</div> : renderByStoredGroupName ? [...new Set(visibleStandings.map(s => s.group_name).filter(Boolean))].map(groupName => <StandingsTable key={groupName} rows={visibleStandings.filter(s => s.group_name === groupName)} label={groupName} />) : ((isGroupStage || activeType === 'group') && groups.length > 0 ? <div>{groups.map(group => { const ids=new Set(groupTeams.filter(gt=>gt.group_id===group.id).map(gt=>gt.team_id)); const groupStandings=visibleStandings.filter(s=>ids.has(s.team_id)); return groupStandings.length ? <StandingsTable key={group.id} rows={groupStandings} label={group.group_name} /> : null; })}</div> : <StandingsTable rows={visibleStandings} label={activeStage?.name || null} />)}
  </div>;
}
