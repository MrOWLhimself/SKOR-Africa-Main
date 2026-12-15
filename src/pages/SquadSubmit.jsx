import { lineupRulesForSport, startLabelFor } from '@/lib/lineupRules';
import React, { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { skor } from '@/api/skorClient';
import AlertsNudge from '@/components/notifications/AlertsNudge';
import { matchdayLineupService } from '@/lib/matchdayLineupService';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { CheckCircle2, ChevronLeft, ChevronRight, Plus, Save, Search, ShieldAlert, Trash2, Users } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { toast } from 'sonner';
import { coachSquad } from '@/lib/coach';

const FITNESS_TAG = { doubtful: ['Doubtful', 'bg-amber-400/20 text-amber-300'], injured: ['Injured', 'bg-red-500/20 text-red-300'], unavailable: ['Away', 'bg-white/10 text-muted-foreground'] };
import LineupShareButton from '@/components/matchday/LineupShareButton';
import LineupPitch from '@/components/matchday/LineupPitch';
import { placeStarters, slotPositions, usableShapes } from '@/lib/lineupPitch';

const STEPS = ['Matchday squad', 'Starting XI', 'Roles and bench', 'Review'];
const EDITABLE = ['DRAFT', 'CHANGES_REQUESTED', 'REJECTED'];
export const KITS = [['home', 'Home kit'], ['away', 'Away kit'], ['alternate', 'Alternate kit'], ['bibs', 'Bibs / changed numbers']];
export const OFFICIAL_ROLES = ['Head coach', 'Assistant coach', 'Goalkeeper coach', 'Team manager', 'Physiotherapist', 'Team doctor', 'Kit manager', 'Team official'];

const normalize = (player, saved = {}) => ({
  player_id: player.profile_id || player.sport_person_id || null,
  tournament_player_id: player.id,
  display_name: player.display_name || player.player_name || 'Player',
  position: player.position || 'Player',
  jersey_number: saved.jersey_number ?? player.jersey_number ?? null,
  // Registered number from the player's registration; the match-day number above can differ when the kit changes.
  registered_jersey_number: player.jersey_number ?? null,
  is_starting: Boolean(saved.is_starting),
  is_substitute: Boolean(saved.is_substitute),
  is_captain: Boolean(saved.is_captain),
  is_goalkeeper: Boolean(saved.is_goalkeeper || String(player.position).toLowerCase().includes('goal')),
  position_x: saved.position_x ?? null,
  position_y: saved.position_y ?? null,
  eligibility: player.eligibility,
});

export default function SquadSubmit() {
  const params = new URLSearchParams(window.location.search);
  const matchId = params.get('match');
  const teamId = params.get('team');
  const tournamentId = params.get('tournament');
  // Players on the pitch for this competition: 11, or 7 (6 + keeper) / 5 (4 + keeper) for small-sided football.
  // Volleyball 6, basketball 5, handball 7 (+ keeper), tennis / table tennis 1-2 ... (src/lib/lineupRules.js).
  // The competition comes from the link, or from the match when the link has none (e.g. opened from the club side),
  // so small-sided competitions never fall back to 11-a-side.
  const { data: rules = lineupRulesForSport('football', 11) } = useQuery({ queryKey: ['tournament-lineup-rules', tournamentId, matchId], enabled: Boolean(tournamentId || matchId), staleTime: 300000, queryFn: async () => {
    let tid = tournamentId;
    if (!tid && matchId) { const { data: m } = await skor.supabase.from('matches').select('tournament_id').eq('id', matchId).maybeSingle(); tid = m?.tournament_id; }
    if (!tid) return lineupRulesForSport('football', 11);
    // Football: the competition's format (private.format_rules_for_tournament) is the single source of truth.
    const { data: fmt } = await skor.supabase.rpc('skor_format_rules', { p_tournament: tid });
    if (fmt?.side) return { side: fmt.side, min: fmt.min, max: fmt.max, squad: fmt.squad, squad_min: fmt.squad_min ?? fmt.min, keeper: fmt.keeper, football: true, legacy: Boolean(fmt.legacy), format: fmt };
    const { data } = await skor.supabase.from('tournaments').select('players_on_field,sport').eq('id', tid).maybeSingle();
    return lineupRulesForSport(data?.sport || 'football', data?.players_on_field);
  } });
  const side = rules.max;
  const maxSquad = rules.squad;
  const startLabel = startLabelFor(rules);
  const manual = params.get('manual') === '1';
  const qc = useQueryClient();
  const [step, setStep] = useState(0);
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState([]);
  const [revision, setRevision] = useState(null);
  const [confirming, setConfirming] = useState(false);
  const [officials, setOfficials] = useState(null);
  const [kit, setKit] = useState(null);
  const [shapePick, setShapePick] = useState(null);

  const { data: matches = [] } = useQuery({ queryKey: ['phase3-match', matchId], queryFn: () => skor.entities.Match.filter({ id: matchId }), enabled: Boolean(matchId) });
  const match = matches[0];
  const rosterTournamentId = tournamentId || match?.tournament_id;
  const { data: players = [], isLoading, isError: playersFailed, refetch: reloadPlayers } = useQuery({ queryKey: ['phase3-eligible', rosterTournamentId, teamId], queryFn: () => matchdayLineupService.getEligiblePlayers({ tournamentId: rosterTournamentId, teamId }), enabled: Boolean(rosterTournamentId && teamId) });
  // Coach availability (v344). Silent when the viewer is not team staff or the feature is not switched on yet.
  const { data: coachData } = useQuery({ queryKey: ['coach-squad', teamId], queryFn: () => coachSquad(teamId), enabled: Boolean(teamId), retry: false, staleTime: 60_000 });
  const fitness = useMemo(() => new Map((coachData?.players || []).map(p => [String(p.id), p.status])), [coachData]);
  const { data: squadData } = useQuery({ queryKey: ['phase3-squad', matchId, teamId], queryFn: () => matchdayLineupService.getMatchdaySquad({ matchId, teamId }), enabled: Boolean(matchId && teamId) });
  const submission = squadData?.submission;
  const { data: savedOfficials } = useQuery({ queryKey: ['lineup-officials', matchId], queryFn: () => matchdayLineupService.getLineupOfficials(matchId), enabled: Boolean(matchId) });
  // Club staff saved on the club profile, offered as one-tap picks.
  const { data: clubStaff = [] } = useQuery({ queryKey: ['lineup-club-staff', teamId], enabled: Boolean(teamId), queryFn: async () => {
    const { data: team } = await supabase.from('teams').select('club_id').eq('id', teamId).maybeSingle();
    if (!team?.club_id) return [];
    const [a, b] = await Promise.all([supabase.from('club_staff').select('full_name,role,status').eq('club_id', team.club_id), supabase.from('club_staff_members').select('full_name,role,status').eq('club_id', team.club_id)]);
    return [...(a.data || []), ...(b.data || [])].filter(x => x.full_name && String(x.status || 'active').toLowerCase() !== 'inactive');
  } });
  const officialsList = officials ?? (savedOfficials?.[teamId] || []);
  const kitValue = kit ?? submission?.kit ?? 'home';
  const numbersOpen = kitValue !== 'home';
  // Kit is saved alongside the draft; older databases without the kit column simply keep the home kit.
  const saveKit = async () => { if (kit === null) return; try { await matchdayLineupService.setLineupKit({ matchId, teamId, kit }); } catch (error) { toast.warning(`Kit not saved: ${error.message}`); } };
  const saveOfficials = useMutation({
    mutationFn: () => matchdayLineupService.saveLineupOfficials({ matchId, teamId, officials: officialsList.filter(o => String(o.full_name || '').trim().length >= 2) }),
    onSuccess: data => { setOfficials(data.team_officials || []); qc.invalidateQueries({ queryKey: ['lineup-officials', matchId] }); toast.success('Team officials saved'); },
    onError: error => toast.error(error.message),
  });
  const editOfficial = (i, changes) => setOfficials(officialsList.map((o, j) => j === i ? { ...o, ...changes } : o));

  useEffect(() => {
    if (!players.length) return;
    const saved = new Map((squadData?.players || []).map(player => [player.tournament_player_id, player]));
    setSelected(players.filter(player => saved.has(player.id)).map(player => normalize(player, saved.get(player.id))));
    setRevision(submission?.draft_revision ?? null);
  }, [players, squadData, submission?.draft_revision]);

  const ids = useMemo(() => new Set(selected.map(player => player.tournament_player_id)), [selected]);
  const starters = selected.filter(player => player.is_starting);
  // Small pitch: shapes from the format that fit the outfield players (e.g. 2-1, 1-2, 1-1-1 for 4-a-side).
  const outfield = rules.keeper ? side - 1 : side;
  const shapes = usableShapes(rules.format?.formations, outfield);
  const shape = shapes.includes(shapePick) ? shapePick : shapes.includes(submission?.formation) ? submission.formation : shapes[0] || null;
  const placed = useMemo(() => (shape ? placeStarters(starters, shape, rules.keeper) : null), [shape, starters, rules.keeper]);
  const pitchPos = useMemo(() => (placed ? slotPositions(placed) : new Map()), [placed]);
  // Everyone in the matchday squad who is not starting is a substitute. Bench numbers run 1, 2, 3... among the
  // substitutes only (not the squad list position), unless the team typed its own order.
  // No-goalkeeper competitions: nobody is sent as a goalkeeper, even players registered in that position.
  const noKeeper = Boolean(rules.football && !rules.legacy && rules.format?.goalkeeper_mode === 'none');
  const roster = useMemo(() => {
    let next = 0;
    return selected.map(player => {
      const base = noKeeper ? { ...player, is_goalkeeper: false } : player;
      if (base.is_starting) return { ...base, ...(pitchPos.get(base.tournament_player_id) || {}), is_substitute: false, bench_order: null };
      next += 1;
      return { ...base, is_substitute: true, bench_order: Number(base.bench_order) > 0 ? Number(base.bench_order) : next };
    });
  }, [selected, pitchPos, noKeeper]);
  const benchNumber = useMemo(() => new Map(roster.filter(p => p.is_substitute).map(p => [p.tournament_player_id, p.bench_order])), [roster]);
  const bench = roster.filter(player => player.is_substitute).sort((a, b) => a.bench_order - b.bench_order);
  const validation = matchdayLineupService.validateLineup(roster, rules);
  const canEdit = !submission || EDITABLE.includes(String(submission.status).toUpperCase());
  // Approved players first; players still waiting for the organiser are listed after, greyed out with the reason.
  const filtered = players.filter(player => `${player.display_name || player.player_name} ${player.position || ''} ${player.jersey_number || ''}`.toLowerCase().includes(search.toLowerCase()))
    .sort((a, b) => (a.eligibility === 'ELIGIBLE' ? 0 : 1) - (b.eligibility === 'ELIGIBLE' ? 0 : 1));
  const awaitingApproval = players.filter(player => player.eligibility !== 'ELIGIBLE').length;
  const update = (id, changes) => setSelected(list => list.map(player => player.tournament_player_id === id ? { ...player, ...changes } : player));

  const toggleSquad = player => {
    if (!canEdit || player.eligibility !== 'ELIGIBLE') return;
    if (ids.has(player.id)) setSelected(list => list.filter(item => item.tournament_player_id !== player.id));
    else if (selected.length < maxSquad) setSelected(list => [...list, normalize(player)]);
    else toast.error(`The matchday squad is full (${maxSquad} players).`);
  };
  const toggleStarter = id => {
    const player = selected.find(item => item.tournament_player_id === id);
    if (!player.is_starting && starters.length >= side) return toast.error(`${startLabel} is already full.`);
    update(id, { is_starting: !player.is_starting, is_substitute: player.is_starting });
  };

  // The chosen shape is saved on the submission; older databases without it simply skip this.
  const saveShape = async () => { if (!shape || shape === submission?.formation) return; try { await matchdayLineupService.setLineupShape({ matchId, teamId, shape }); } catch (error) { toast.warning(`Shape not saved: ${error.message}`); } };
  const save = useMutation({
    mutationFn: async () => { const data = await matchdayLineupService.saveMatchdaySquadDraft({ matchId, teamId, players: roster, expectedRevision: revision }); await saveKit(); await saveShape(); return data; },
    onSuccess: data => { setRevision(data.draft_revision); qc.invalidateQueries({ queryKey: ['phase3-squad', matchId, teamId] }); toast.success('Draft saved'); },
    onError: error => toast.error(error.message),
  });
  const submit = useMutation({
    mutationFn: async () => { const data = await matchdayLineupService.submitLineup({ matchId, teamId, players: roster, expectedRevision: revision }); await saveKit(); await saveShape(); return data; },
    onSuccess: () => { setConfirming(false); qc.invalidateQueries({ queryKey: ['phase3-squad', matchId, teamId] }); qc.invalidateQueries({ queryKey: ['match-lineup-players', matchId] }); toast.success(manual ? 'Physical team sheet entered for review' : 'Lineup submitted for organizer review'); },
    onError: error => toast.error(error.message),
  });

  if (!matchId || !teamId || (!tournamentId && !manual)) return <div className="mx-auto max-w-xl px-4 py-20 text-center text-muted-foreground"><Users className="mx-auto mb-4 h-12 w-12 opacity-30" /><p>Open this page from a fixture in the Club Manager dashboard.</p></div>;

  return <div className="mx-auto max-w-4xl px-4 py-6 sm:py-10">
    <AlertsNudge className="mb-4" reason="Get a phone alert the moment the organiser approves or sends back this lineup." />
    <header className="mb-6 rounded-2xl border border-border/60 bg-card p-5">
      <div className="flex flex-wrap justify-between gap-3"><div><p className="text-xs font-black uppercase tracking-[.16em] text-primary">Matchday operations</p><h1 className="mt-1 font-heading text-3xl sm:text-4xl">{match ? `${match.home_team_name} vs ${match.away_team_name}` : 'Matchday lineup'}</h1><p className="text-sm text-muted-foreground">{match?.match_date || 'Date TBA'} {match?.match_time ? `at ${match.match_time}` : ''} {match?.venue ? `, ${match.venue}` : ''}</p></div><div className="flex flex-wrap items-start gap-2"><Badge variant="outline" className="h-fit px-3 py-1.5">{submission?.status || 'DRAFT'}</Badge>{match && ['SUBMITTED', 'UNDER_REVIEW', 'APPROVED', 'LOCKED', 'MATCH_STARTED', 'FINALIZED'].includes(String(submission?.status || '').toUpperCase()) && <LineupShareButton match={match} teamId={teamId} players={roster} status={['APPROVED', 'LOCKED', 'MATCH_STARTED', 'FINALIZED'].includes(String(submission?.status || '').toUpperCase()) ? 'Confirmed lineup' : 'Submitted lineup · awaiting organiser approval'} className="!border-primary/40 !text-primary" />}</div></div>
      {manual && <div className="mt-4 rounded-xl border border-primary/30 bg-primary/10 p-3 text-sm">Enter the physical team sheet using players registered for this tournament. The organizer is recorded as the submitter. Missing players must be registered before this lineup can be submitted.</div>}
      {submission?.change_request_notes && <div className="mt-4 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-sm"><ShieldAlert className="mr-2 inline h-4 w-4" />{submission.change_request_notes}</div>}
      <div className="mt-5 grid grid-cols-4 gap-1">{STEPS.map((rawLabel, index) => { const label = rawLabel === 'Starting XI' ? startLabel : rawLabel; return <button key={label} onClick={() => setStep(index)} className={`rounded-lg px-1 py-2 text-[10px] font-bold sm:text-xs ${step === index ? 'bg-primary text-primary-foreground' : 'bg-secondary text-muted-foreground'}`}>{label}</button>; })}</div>
    </header>

    {step === 0 && <Panel title="Select matchday squad" subtitle={`${selected.length}/${maxSquad} selected${rules.squad_min && rules.squad_min < maxSquad ? ` · pick at least ${rules.squad_min}` : ''}`}><label className="mb-4 flex items-center gap-2 rounded-xl border bg-secondary px-3"><Search className="h-4 w-4" /><input value={search} onChange={event => setSearch(event.target.value)} placeholder="Search player, position or number" className="h-11 w-full bg-transparent text-sm outline-none" /></label>{!isLoading && awaitingApproval > 0 && <p role="note" className="mb-3 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-200">{awaitingApproval} of {players.length} registered player{players.length === 1 ? ' is' : 's are'} not yet approved by the organiser, so they cannot be picked. Only organiser-approved players can play. Ask the organiser to approve your squad.</p>}<div className="grid gap-2 sm:grid-cols-2">{isLoading ? <p>Loading registered players...</p> : playersFailed ? <div role="alert" className="sm:col-span-2 rounded-xl border border-destructive p-6 text-sm"><p>Could not load the competition squad. Please retry.</p><Button variant="outline" onClick={() => reloadPlayers()}>Retry</Button></div> : filtered.length === 0 ? <div className="sm:col-span-2 rounded-xl border border-dashed p-6 text-center text-sm text-muted-foreground">No players found. Check the search and confirm players are registered to this team in this competition.</div> : filtered.map(player => <button key={player.id} disabled={!canEdit || player.eligibility !== 'ELIGIBLE'} onClick={() => toggleSquad(player)} className={`flex items-center gap-3 rounded-xl border p-3 text-left ${ids.has(player.id) ? 'border-primary bg-primary/10' : 'border-border/60 bg-secondary/50'} disabled:opacity-40`}><span className="flex h-10 w-10 items-center justify-center rounded-lg bg-background font-heading text-lg">{player.jersey_number || '?'}</span><span className="min-w-0 flex-1"><span className="block truncate text-sm font-semibold">{player.display_name || player.player_name}</span><span className="block text-xs text-muted-foreground">{player.position || 'Player'} · {player.eligibility_reason || player.eligibility}</span></span><span className="text-xs font-bold">{ids.has(player.id) ? 'Selected' : 'Select'}</span></button>)}</div></Panel>}

    {step === 1 && <Panel title={`Choose ${startLabel}`} subtitle={`${starters.length}/${side} selected${rules.keeper && side < 11 ? ` (${side - 1} + keeper)` : ""}`}><div className="grid gap-2 sm:grid-cols-2">{selected.map(player => <button key={player.tournament_player_id} disabled={!canEdit} onClick={() => toggleStarter(player.tournament_player_id)} className={`flex items-center gap-3 rounded-xl border p-3 text-left ${player.is_starting ? 'border-primary bg-primary/10' : 'border-border/60'}`}><span className="font-heading text-lg text-primary">#{player.jersey_number || '?'}</span><span className="flex-1 text-sm font-semibold">{player.display_name}{FITNESS_TAG[fitness.get(String(player.tournament_player_id))] && <span className={`ml-2 rounded-full px-2 py-0.5 text-[10px] font-black ${FITNESS_TAG[fitness.get(String(player.tournament_player_id))][1]}`}>{FITNESS_TAG[fitness.get(String(player.tournament_player_id))][0]}</span>}</span><span className="text-xs font-bold">{player.is_starting ? 'STARTING' : 'SQUAD'}</span></button>)}</div>{placed && starters.length > 0 && <div className="mt-5"><LineupPitch starters={starters} shape={shape} shapes={shapes} onShape={setShapePick} keeper={rules.keeper} canEdit={canEdit} onChange={changes => setSelected(list => list.map(p => { const c = changes.find(x => x.id === p.tournament_player_id); const gkMove = changes.some(x => 'is_goalkeeper' in x.changes); return c ? { ...p, ...c.changes } : gkMove && p.is_starting && p.is_goalkeeper ? { ...p, is_goalkeeper: false } : p; }))} /></div>}</Panel>}

    {step === 2 && <Panel title="Assign roles and bench" subtitle={`Choose one captain${rules.keeper ? " and confirm the goalkeeper" : ""}. Changing kit for this match? Pick the kit and enter the numbers on the shirts.`}><div className="mb-3 rounded-xl border bg-secondary/50 p-3"><label className="text-xs font-black uppercase tracking-wider text-primary" htmlFor="lineup-kit">Kit for this match</label><select id="lineup-kit" value={kitValue} disabled={!canEdit} onChange={event => setKit(event.target.value)} className="mt-1 h-11 w-full rounded-lg border bg-background px-3 text-sm">{KITS.map(([k, label]) => <option key={k} value={k}>{label}</option>)}</select><p className="mt-1 text-xs text-muted-foreground">{numbersOpen ? 'Enter the number each player wears today. Their registered number stays on their registration and prints next to it on the match sheet.' : 'Registered numbers are used. Choose another kit to enter different numbers for this match.'}</p></div><div className="space-y-2">{selected.map(player => <div key={player.tournament_player_id} className="flex flex-wrap items-center gap-2 rounded-xl border p-3">{numbersOpen && canEdit ? <label className="flex flex-col items-center"><span className="sr-only">Shirt number for {player.display_name}</span><input inputMode="numeric" pattern="[0-9]*" maxLength={2} value={player.jersey_number ?? ''} onChange={event => { const v = event.target.value.replace(/[^0-9]/g, '').slice(0, 2); update(player.tournament_player_id, { jersey_number: v === '' ? null : Number(v) }); }} className="h-11 w-14 rounded-lg border bg-background text-center font-heading text-lg text-primary" />{player.registered_jersey_number != null && Number(player.registered_jersey_number) !== Number(player.jersey_number) && <span className="mt-0.5 text-[10px] text-muted-foreground">reg. #{player.registered_jersey_number}</span>}</label> : <span className="w-8 font-heading text-lg text-primary">#{player.jersey_number ?? '?'}</span>}<span className="min-w-[140px] flex-1 text-sm font-semibold">{player.display_name}</span><Badge variant="outline">{player.is_starting ? 'Starter' : 'Bench'}</Badge>{rules.keeper && <Button size="sm" variant={player.is_goalkeeper ? 'default' : 'outline'} disabled={!canEdit} onClick={() => update(player.tournament_player_id, { is_goalkeeper: !player.is_goalkeeper })}>GK</Button>}<Button size="sm" variant={player.is_captain ? 'default' : 'outline'} disabled={!canEdit} onClick={() => setSelected(list => list.map(item => ({ ...item, is_captain: item.tournament_player_id === player.tournament_player_id })))}>Captain</Button>{!player.is_starting && <input aria-label={`Bench order for ${player.display_name}`} type="number" min="1" value={benchNumber.get(player.tournament_player_id) ?? ''} onChange={event => update(player.tournament_player_id, { bench_order: Number(event.target.value) || null, is_substitute: true })} className="h-9 w-16 rounded-md border bg-background px-2" />}</div>)}</div></Panel>}

    {(step === 2 || step === 3) && <Panel title="Team officials" subtitle="Bench staff for this match. They print on the start list and match sheet. You can change them until the match is finalised, even after the lineup is locked.">
      <div className="space-y-2">{officialsList.map((o, i) => <div key={i} className="flex flex-wrap items-center gap-2 rounded-xl border p-2">
        <input aria-label="Official name" value={o.full_name || ''} onChange={e => editOfficial(i, { full_name: e.target.value })} placeholder="Full name" maxLength={80} className="h-11 min-w-[160px] flex-1 rounded-lg border bg-background px-3 text-sm" />
        <select aria-label="Role" value={o.role || 'Head coach'} onChange={e => editOfficial(i, { role: e.target.value })} className="h-11 rounded-lg border bg-background px-2 text-sm">{OFFICIAL_ROLES.map(r => <option key={r} value={r}>{r}</option>)}</select>
        <button type="button" aria-label={`Remove ${o.full_name || 'official'}`} onClick={() => setOfficials(officialsList.filter((_, j) => j !== i))} className="grid h-11 w-11 place-items-center rounded-lg border text-muted-foreground hover:text-red-500"><Trash2 className="h-4 w-4" /></button>
      </div>)}</div>
      {officialsList.length === 0 && <p className="text-sm text-muted-foreground">No team officials yet. Add at least the head coach.</p>}
      {clubStaff.filter(c => !officialsList.some(o => o.full_name === c.full_name)).length > 0 && <div className="mt-3 flex flex-wrap gap-2"><span className="w-full text-xs text-muted-foreground">From your club staff:</span>{clubStaff.filter(c => !officialsList.some(o => o.full_name === c.full_name)).map(c => <button key={`${c.full_name}-${c.role}`} type="button" onClick={() => setOfficials([...officialsList, { full_name: c.full_name, role: OFFICIAL_ROLES.find(r => r.toLowerCase() === String(c.role || '').toLowerCase()) || 'Team official' }])} className="rounded-full border px-3 py-1.5 text-xs font-semibold">+ {c.full_name}{c.role ? ` · ${c.role}` : ''}</button>)}</div>}
      <div className="mt-3 flex flex-wrap gap-2">
        <Button type="button" variant="outline" disabled={officialsList.length >= 12} onClick={() => setOfficials([...officialsList, { full_name: '', role: officialsList.length ? 'Assistant coach' : 'Head coach' }])}><Plus className="h-4 w-4" />Add official</Button>
        <Button type="button" disabled={saveOfficials.isPending || officials === null} onClick={() => saveOfficials.mutate()}><Save className="h-4 w-4" />Save officials</Button>
      </div>
    </Panel>}

    {step === 3 && <Panel title="Review official lineup" subtitle="Confirm every detail before submission."><div className="grid gap-4 sm:grid-cols-2"><PlayerList title={`${startLabel}, ${starters.length}`} players={starters} /><PlayerList title={`Substitutes, ${bench.length}`} players={bench} /></div>{validation.warnings?.length > 0 && <div className="mt-4 rounded-xl border border-amber-500/30 bg-amber-500/10 p-4">{validation.warnings.map(w => <p key={w} className="mb-1 text-sm text-amber-200">{w}</p>)}</div>}{numbersOpen && <p className="mt-4 text-sm text-muted-foreground">Kit: {KITS.find(k => k[0] === kitValue)?.[1]}</p>}{!validation.valid && <div className="mt-4 rounded-xl border border-red-500/30 bg-red-500/10 p-4">{validation.errors.map(error => <p key={error} className="mb-1 text-sm text-red-300">{error}</p>)}</div>}{confirming && <div className="mt-4 rounded-xl border border-primary/30 bg-primary/10 p-4"><p className="text-sm font-semibold">Submit this official lineup for organizer review?</p><div className="mt-3 flex gap-2"><Button onClick={() => submit.mutate()} disabled={submit.isPending}>Confirm submission</Button><Button variant="outline" onClick={() => setConfirming(false)}>Cancel</Button></div></div>}</Panel>}

    <footer className="sticky bottom-3 mt-5 flex flex-wrap items-center gap-2 rounded-2xl border bg-background/95 p-3 shadow-xl backdrop-blur"><Button variant="outline" disabled={!step} onClick={() => setStep(value => value - 1)}><ChevronLeft className="h-4 w-4" />Back</Button><Button variant="outline" disabled={!canEdit || save.isPending} onClick={() => save.mutate()}><Save className="h-4 w-4" />Save draft</Button><span className="mr-auto text-xs text-muted-foreground">{['LOCKED','MATCH_STARTED','FINALIZED'].includes(String(submission?.status || '').toUpperCase()) ? 'Official lineup locked' : submission?.last_saved_at ? `Last saved ${new Date(submission.last_saved_at).toLocaleTimeString('en-NG', { hour: '2-digit', minute: '2-digit' })}` : 'Not saved yet'}</span>{step < 3 ? <Button onClick={() => setStep(value => value + 1)}>Next<ChevronRight className="h-4 w-4" /></Button> : <Button disabled={!validation.valid || !canEdit} onClick={() => setConfirming(true)}><CheckCircle2 className="h-4 w-4" />Submit official lineup</Button>}</footer>
  </div>;
}

function Panel({ title, subtitle, children }) { return <section className="rounded-2xl border border-border/60 bg-card p-4 sm:p-5"><h2 className="font-heading text-2xl">{title}</h2><p className="mb-4 text-sm text-muted-foreground">{subtitle}</p>{children}</section>; }
export const regNote = player => (player.registered_jersey_number != null && player.jersey_number != null && Number(player.registered_jersey_number) !== Number(player.jersey_number) ? ` (reg. #${player.registered_jersey_number})` : '');
function PlayerList({ title, players }) { return <div className="rounded-xl bg-secondary p-4"><p className="mb-3 text-xs font-black uppercase tracking-wider text-primary">{title}</p>{players.map(player => <p key={player.tournament_player_id} className="mb-2 text-sm">#{player.jersey_number ?? '?'} {player.display_name}<span className="text-muted-foreground">{regNote(player)}</span>{player.is_captain ? ' (C)' : ''}{player.is_goalkeeper ? ' (GK)' : ''}</p>)}</div>; }
