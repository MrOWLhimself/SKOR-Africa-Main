import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { skor } from '@/api/skorClient';
import { matchdayLineupService } from '@/lib/matchdayLineupService';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { CheckCircle2, Lock, Pencil, RotateCcw, ShieldX } from 'lucide-react';
import { toast } from 'sonner';
import { Link } from 'react-router-dom';

export default function OrganizerLineupReview() {
  const matchId = new URLSearchParams(window.location.search).get('match');
  const qc = useQueryClient();
  const [note, setNote] = useState('');
  const [active, setActive] = useState(null);
  const { data: matches = [] } = useQuery({ queryKey: ['review-match', matchId], queryFn: () => skor.entities.Match.filter({ id: matchId }), enabled: Boolean(matchId) });
  const match = matches[0];
  const teams = match ? [{ id: match.home_team_id, name: match.home_team_name, side: 'HOME' }, { id: match.away_team_id, name: match.away_team_name, side: 'AWAY' }] : [];
  const action = useMutation({
    mutationFn: async ({ submissionId, type }) => {
      if (type === 'approve_lock') return matchdayLineupService.approveAndLockLineup(submissionId);
      if (type === 'approve') return matchdayLineupService.approveLineup(submissionId);
      if (type === 'changes') return matchdayLineupService.requestLineupChanges(submissionId, note);
      if (type === 'reject') return matchdayLineupService.rejectLineup(submissionId, note);
      if (type === 'reopen') return matchdayLineupService.reopenLineup(submissionId, note);
      return matchdayLineupService.lockLineup(submissionId);
    },
    onSuccess: () => { setNote(''); setActive(null); qc.invalidateQueries({ queryKey: ['review-lineup', matchId] }); toast.success('Lineup status updated'); },
    onError: error => toast.error(error.message),
  });

  if (!matchId) return <div className="p-10 text-center text-muted-foreground">Open lineup review from an organizer fixture.</div>;
  return <div className="mx-auto max-w-6xl px-4 py-8"><p className="text-xs font-black uppercase tracking-[.16em] text-primary">Organizer review</p><h1 className="font-heading text-4xl">{match ? `${match.home_team_name} vs ${match.away_team_name}` : 'Match lineups'}</h1><p className="mb-6 text-sm text-muted-foreground">Review each team independently. Submitted selections cannot be edited silently.</p><div className="grid gap-5 lg:grid-cols-2">{teams.map(team => <TeamReviewLoader key={team.id} matchId={matchId} team={team} note={note} setNote={setNote} active={active} setActive={setActive} action={action} />)}</div></div>;
}

function TeamReviewLoader({ matchId, team, ...props }) {
  const { data } = useQuery({ queryKey: ['review-lineup', matchId, team.id], queryFn: () => matchdayLineupService.getMatchdaySquad({ matchId, teamId: team.id }), enabled: Boolean(matchId && team.id) });
  return <TeamReview team={team} data={data} matchId={matchId} {...props} />;
}

function TeamReview({ team, data, matchId, note, setNote, active, setActive, action }) {
  const submission = data?.submission;
  const players = data?.players || [];
  const starters = players.filter(player => player.is_starting);
  const bench = players.filter(player => player.is_substitute);
  return <section className="rounded-2xl border border-border/60 bg-card p-5"><div className="mb-4 flex items-start justify-between"><div><p className="text-xs font-black text-primary">{team.side}</p><h2 className="font-heading text-2xl">{team.name}</h2><p className="text-xs text-muted-foreground">{submission?.submitted_at ? `Submitted ${new Date(submission.submitted_at).toLocaleString('en-NG')}` : 'No submission yet'}</p></div><Badge variant="outline">{submission?.status || 'NOT SUBMITTED'}</Badge></div>{!submission || ['DRAFT', 'CHANGES_REQUESTED', 'REJECTED'].includes(submission.status) ? <Button asChild size="sm" variant="outline" className="mb-4"><Link to={`/squad?match=${encodeURIComponent(matchId)}&team=${encodeURIComponent(team.id)}&manual=1`}>Enter physical team sheet</Link></Button> : null}{submission ? <><KitLine kit={submission.kit} /><List title={`Starting XI, ${starters.length}`} players={starters} editable={!['DRAFT', 'FINALIZED'].includes(String(submission.status).toUpperCase())} matchId={matchId} teamId={team.id} /><List title={`Bench, ${bench.length}`} players={bench} editable={!['DRAFT', 'FINALIZED'].includes(String(submission.status).toUpperCase())} matchId={matchId} teamId={team.id} />{['SUBMITTED', 'UNDER_REVIEW'].includes(submission.status) && <div className="mt-4 flex flex-wrap gap-2"><Button size="sm" onClick={() => action.mutate({ submissionId: submission.id, type: 'approve_lock' })}><CheckCircle2 className="h-4 w-4" />Approve & Lock</Button><Button size="sm" variant="outline" onClick={() => setActive(`${submission.id}:changes`)}><RotateCcw className="h-4 w-4" />Request changes</Button><Button size="sm" variant="destructive" onClick={() => setActive(`${submission.id}:reject`)}><ShieldX className="h-4 w-4" />Reject</Button></div>}{submission.status === 'APPROVED' && <Button className="mt-4" size="sm" onClick={() => action.mutate({ submissionId: submission.id, type: 'lock' })}><Lock className="h-4 w-4" />Lock lineup</Button>}{['APPROVED', 'LOCKED', 'MATCH_STARTED'].includes(String(submission.status).toUpperCase()) && <Button className="mt-4 ml-2" size="sm" variant="outline" onClick={() => setActive(`${submission.id}:reopen`)}><RotateCcw className="h-4 w-4" />Reopen lineup (override)</Button>}{active?.startsWith(submission.id) && <div className="mt-4 rounded-xl border p-3"><label className="text-xs font-bold">Organizer note</label><textarea value={note} onChange={event => setNote(event.target.value)} className="mt-2 min-h-24 w-full rounded-lg border bg-background p-3 text-sm" placeholder={active.endsWith('reopen') ? 'Reason for reopening (kept in the lineup history), e.g. captain and shirt numbers to correct before kickoff' : 'Explain what the club must correct'} />{active.endsWith('reopen') && <p className="mt-1 text-xs text-muted-foreground">The club manager can then edit and submit again, or you can enter the physical team sheet. You approve and lock it again afterwards.</p>}<div className="mt-2 flex gap-2"><Button size="sm" disabled={note.trim().length < 3} onClick={() => action.mutate({ submissionId: submission.id, type: active.endsWith('reject') ? 'reject' : active.endsWith('reopen') ? 'reopen' : 'changes' })}>Confirm</Button><Button size="sm" variant="ghost" onClick={() => setActive(null)}>Cancel</Button></div></div>}</> : <div className="rounded-xl bg-secondary p-8 text-center text-sm text-muted-foreground">Waiting for the club manager or a physical team sheet.</div>}</section>;
}
const KIT_NAMES = { away: 'Away kit', alternate: 'Alternate kit', bibs: 'Bibs / changed numbers' };
function KitLine({ kit }) { return KIT_NAMES[kit] ? <p className="mb-3 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs font-semibold text-amber-200">Wearing {KIT_NAMES[kit]}. Shirt numbers may differ from registration (shown as "reg. #").</p> : null; }
const regNote = player => (player.registered_jersey_number != null && player.jersey_number != null && Number(player.registered_jersey_number) !== Number(player.jersey_number) ? ` (reg. #${Number(player.registered_jersey_number)})` : '');

// Organiser can correct a match-day shirt number after submission or lock (player arrived in another shirt). Logged.
function List({ title, players, editable, matchId, teamId }) {
  const qc = useQueryClient();
  const change = useMutation({
    mutationFn: ({ player, number, reason }) => matchdayLineupService.changeLineupNumber({ lineupPlayerId: player.id, number, reason }),
    onSuccess: (_, { player, number }) => { qc.invalidateQueries({ queryKey: ['review-lineup', matchId, teamId] }); qc.invalidateQueries({ queryKey: ['match-lineup-players', matchId] }); toast.success(`${player.display_name} now wears #${number}`); },
    onError: error => toast.error(error.message),
  });
  const ask = player => {
    const raw = window.prompt(`Shirt number ${player.display_name} is wearing today`, player.jersey_number ?? '');
    if (raw === null) return;
    const number = Number(String(raw).trim());
    if (!Number.isInteger(number) || number < 0 || number > 99) { toast.error('Use a whole number from 0 to 99'); return; }
    const reason = window.prompt('Reason (optional, kept in the lineup log)', 'Kit change') || '';
    change.mutate({ player, number, reason });
  };
  return <div className="mb-3 rounded-xl bg-secondary/70 p-3"><p className="mb-2 text-xs font-black uppercase tracking-wider text-primary">{title}</p><div className="grid grid-cols-1 gap-2 sm:grid-cols-2">{players.map(player => <div key={player.id} className="flex items-center gap-2 text-sm"><span className="min-w-0 flex-1">#{player.jersey_number ?? '?'} {player.display_name}<span className="text-muted-foreground">{regNote(player)}</span>{player.is_captain ? ' (C)' : ''}</span>{editable && <button type="button" onClick={() => ask(player)} disabled={change.isPending} aria-label={`Change shirt number for ${player.display_name}`} className="grid h-8 w-8 shrink-0 place-items-center rounded-lg border border-border text-muted-foreground hover:text-primary"><Pencil className="h-3.5 w-3.5" /></button>}</div>)}</div></div>;
}
