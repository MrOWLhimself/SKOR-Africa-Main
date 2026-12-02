import React from "react";
import { useQuery } from "@tanstack/react-query";
import { skor } from "@/api/skorClient";

const dash = "-";
const value = v => v == null ? dash : v;
const shot = (r, made, attempted) => r[made] == null || r[attempted] == null ? dash : `${r[made]}/${r[attempted]}`;
const percent = (r, made, attempted) => r[made] == null || r[attempted] == null ? dash : `${r[attempted] ? (100 * r[made] / r[attempted]).toFixed(1) : '0.0'}%`;
const minutes = r => r.did_not_play ? "DNP" : r.minutes_seconds == null ? value(r.minutes_played) : `${Math.floor(r.minutes_seconds / 60)}:${String(r.minutes_seconds % 60).padStart(2, '0')}`;
const columns = [
  ['MIN', minutes], ['PTS', r => value(r.points)],
  ['FG', r => shot(r, 'fgm', 'fga')], ['FG%', r => percent(r, 'fgm', 'fga')],
  ['2P', r => shot(r, 'two_pm', 'two_pa')], ['2P%', r => percent(r, 'two_pm', 'two_pa')],
  ['3P', r => shot(r, 'three_pm', 'three_pa')], ['3P%', r => percent(r, 'three_pm', 'three_pa')],
  ['FT', r => shot(r, 'ftm', 'fta')], ['FT%', r => percent(r, 'ftm', 'fta')],
  ...[['OR','oreb'],['DR','dreb'],['REB','reb'],['AST','ast'],['TO','turnovers'],['STL','stl'],['BLK','blk'],['PF','pf'],['FD','fouls_drawn'],['+/-','plus_minus']].map(([label,key]) => [label,r => value(r[key])]),
];
const comparisons = [
  ['Points', 'points'], ['Field goals', 'fgm', 'fga'], ['2-point shots', 'two_pm', 'two_pa'], ['3-point shots', 'three_pm', 'three_pa'], ['Free throws', 'ftm', 'fta'],
  ['Offensive rebounds', 'oreb'], ['Defensive rebounds', 'dreb'], ['Rebounds', 'reb'], ['Assists', 'ast'], ['Turnovers', 'turnovers'], ['Steals', 'stl'], ['Blocks', 'blk'], ['Personal fouls', 'team_fouls'], ['Fouls drawn', 'fouls_drawn'],
  ['Team offensive rebounds', 'team_oreb'], ['Team defensive rebounds', 'team_dreb'],
  ['Points from turnovers', 'points_from_turnovers'], ['Points in the paint', 'paint_points'], ['Paint shooting', 'paint_made', 'paint_attempts'],
  ['Second chance points', 'second_chance_points'], ['Fast break points', 'fast_break_points'], ['Fast break points from turnovers', 'fast_break_turnover_points'], ['Bench points', 'bench_points'],
  ['Biggest lead', 'biggest_lead'], ['Score at biggest lead (source order)', 'biggest_lead_score'], ['Biggest scoring run', 'biggest_scoring_run'], ['Score at biggest run (source order)', 'biggest_run_score'], ['Points per possession', 'points_per_possession'], ['Time with lead', 'time_with_lead'],
];
async function loadBoxScore(id) {
  const results = await Promise.all([
    skor.supabase.from('basketball_box_scores').select('*').eq('match_id', id).maybeSingle(),
    skor.supabase.from('basketball_player_stats').select('*').eq('match_id', id).order('jersey_number'),
    skor.supabase.from('basketball_team_stats').select('*').eq('match_id', id),
    skor.supabase.from('basketball_quarters').select('*').eq('match_id', id).order('quarter_number'),
  ]);
  for (const r of results) if (r.error) throw r.error;
  return { report: results[0].data, players: results[1].data || [], teams: results[2].data || [], quarters: results[3].data || [] };
}
const localTime = date => date ? new Date(date).toLocaleString('en-GB', { timeZone: 'Africa/Lagos', dateStyle: 'medium', timeStyle: 'short' }) : dash;

export default function BasketballBoxScore({ match }) {
  const { data, isLoading, error, refetch } = useQuery({ queryKey: ['basketball-full-box-score', match.id], queryFn: () => loadBoxScore(match.id), refetchInterval: 30000 });
  if (isLoading) return <p role="status">Loading box score...</p>;
  if (error) return <div role="alert">The box score could not be loaded. <button onClick={() => refetch()} className="underline">Retry</button></div>;
  const { report, players, teams, quarters } = data;
  if (!players.length && !quarters.length) return <p className="text-muted-foreground">Box score not yet available.</p>;
  const sideTeams = [match.home_team_id, match.away_team_id].map(id => teams.find(t => t.team_id === id));
  const cell = (t, key, attempted) => { const r = { ...t?.source_stats, ...t }; return attempted ? `${shot(r,key,attempted)} (${percent(r,key,attempted)})` : value(r[key]); };
  return <div className="space-y-8">
    <div className="rounded-xl border border-border p-4 text-sm text-muted-foreground">{match.publication_status === 'PROVISIONAL' || match.games_result_status === 'submitted' ? 'Provisional result, awaiting independent verification.' : 'Basketball box score'}{report && <p className="mt-2">Game {report.game_number} · Actual start: {localTime(report.actual_start_at)} WAT · Reported duration: {Math.floor(report.duration_seconds / 3600)}h {Math.floor(report.duration_seconds % 3600 / 60)}m</p>}</div>
    <section><h2 className="font-heading text-2xl mb-3">Quarter scores</h2><div className="overflow-x-auto rounded-xl border border-border"><table className="w-full text-sm text-center"><thead className="bg-secondary"><tr><th className="p-3 text-left">Team</th>{quarters.map(q => <th key={q.id} className="p-3">{q.quarter_label || `Q${q.quarter_number}`}</th>)}<th className="p-3">Total</th></tr></thead><tbody>{['home','away'].map(side => <tr key={side} className="border-t border-border"><th className="p-3 text-left">{match[`${side}_team_name`]}</th>{quarters.map(q => <td key={q.id} className="p-3">{value(q[`${side}_score`])}</td>)}<td className="p-3 text-primary font-bold">{value(match[`${side}_score`])}</td></tr>)}</tbody></table></div></section>
    {[['home',match.home_team_id],['away',match.away_team_id]].map(([side,tid]) => <section key={side}><h2 className="font-heading text-2xl mb-3">{match[`${side}_team_name`]} box score</h2><div className="overflow-x-auto rounded-xl border border-border"><table className="w-full text-sm whitespace-nowrap"><thead className="bg-secondary"><tr><th className="p-3 text-left">#</th><th className="p-3 text-left">Player</th>{columns.map(([label]) => <th key={label} className="p-3">{label}</th>)}</tr></thead><tbody>{players.filter(p => p.team_id === tid).map(p => <tr key={p.id} className="border-t border-border"><td className="p-3">{value(p.jersey_number)}</td><th className="p-3 text-left">{p.player_name}{p.is_captain ? ' (C)' : ''}{p.is_starter ? ' *' : ''}</th>{columns.map(([label,format]) => <td key={label} className="p-3 text-center">{p.did_not_play && label !== 'MIN' ? dash : format(p)}</td>)}</tr>)}</tbody></table></div><p className="mt-2 text-xs text-muted-foreground">* Starter · C Captain · DNP Did not play · PF Personal fouls · FD Fouls drawn. Team rebounds are included in team totals.</p></section>)}
    <section><h2 className="font-heading text-2xl mb-3">Team comparison</h2><div className="overflow-x-auto rounded-xl border border-border"><table className="w-full text-sm"><thead className="bg-secondary"><tr><th className="p-3 text-left">Statistic</th><th className="p-3">{match.home_team_name}</th><th className="p-3">{match.away_team_name}</th></tr></thead><tbody>{comparisons.map(([label,key,attempted]) => <tr key={label} className="border-t border-border"><th className="p-3 text-left font-normal">{label}</th>{sideTeams.map((t,i) => <td key={i} className="p-3 text-center">{cell(t,key,attempted)}</td>)}</tr>)}</tbody></table></div></section>
    {report?.scoring_intervals?.length > 0 && <section><h2 className="font-heading text-2xl mb-3">Score progression</h2><p className="text-sm text-muted-foreground mb-3">Cumulative scores at five-minute intervals.</p><div className="overflow-x-auto rounded-xl border border-border"><table className="w-full text-sm text-center"><thead className="bg-secondary"><tr><th className="p-3">Elapsed minutes</th>{report.scoring_intervals.map(x => <th key={(x.elapsed_minutes ?? x.minute)} className="p-3">{(x.elapsed_minutes ?? x.minute)}</th>)}</tr></thead><tbody>{['home','away'].map(side => <tr key={side} className="border-t border-border"><th className="p-3">{match[`${side}_team_name`]}</th>{report.scoring_intervals.map(x => <td key={(x.elapsed_minutes ?? x.minute)} className="p-3">{x[`${side}_score`]}</td>)}</tr>)}</tbody></table></div></section>}
    {report && <section className="rounded-xl border border-border p-5 space-y-3 text-sm"><h2 className="font-heading text-2xl">Game details</h2><p>{report.venue} · Lead changes: {value(report.lead_changes)} · Times tied: {value(report.times_tied)}</p>{(report.coaches || []).map(c => <p key={c.team}>{c.team === 'ABD' ? 'ABUAD' : c.team} coach: {c.name}</p>)}{(report.officials || []).map(o => <p key={o.name}>{o.role}: {o.name}</p>)}{report.data_notes?.length > 0 && <div className="rounded-lg bg-secondary p-3"><p className="font-semibold">Report notes</p>{report.data_notes.map((note,i) => <p key={i}>{typeof note === "string" ? note : JSON.stringify(note)}</p>)}</div>}<p className="text-muted-foreground">Source: {report.source_document_name}. Report generated {localTime(report.report_generated_at)} WAT.</p><p className="text-muted-foreground">The source contains aggregate statistics and interval scores. Possession-level play by play is not available. Player names are shown as printed on the sheet.</p></section>}
  </div>;
}
