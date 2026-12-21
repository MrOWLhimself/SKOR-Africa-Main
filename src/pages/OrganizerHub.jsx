import React, { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link, useSearchParams } from 'react-router-dom';
import { skor } from '@/api/skorClient';
import { useAuth } from '@/lib/AuthContext';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { ArrowRight, Plus, Trophy, Settings, CheckCircle2 } from 'lucide-react';
import { selectCompetitionSeason, readTournamentWorkspaceRows } from '@/lib/competitionWorkspace';
import { organizerQueue, competitionWorkspaceLink } from '@/lib/organizerWorkspace';
import { getCompetitionAccess, isSuperAdmin } from '@/lib/permissionEngine';
import OrganizerNavigation, { ORGANIZER_SECTIONS } from '@/components/organizer/OrganizerNavigation';
import WorkspaceMatchList from '@/components/organizer/WorkspaceMatchList';
import { WaugOrganizerCards } from '@/components/waug/WaugOrganizerWorkspace';
import WorkspaceSwitcher from '@/components/workspace/WorkspaceSwitcher';
import OrganizerReports from '@/components/reports/OrganizerReports';
import { OrganizerQuickActions, OrganizerSetupChecklist, OrganizerSingleMatches } from '@/components/organizer/OrganizerHubExtras';

export default function OrganizerHub() {
  const { user } = useAuth();
  const userId = user?.id || user?._id;
  const [params] = useSearchParams();
  const requested = params.get('section') || 'home';
  const section = ORGANIZER_SECTIONS.some(s => s.id === requested) ? requested : 'home';
  const [search, setSearch] = useState('');
  const { data: competitions = [], isLoading: loadingCompetitions, error: competitionsError } = useQuery({
    queryKey: ["organizer-home-competitions", userId],
    queryFn: async () => {
      if (isSuperAdmin(user)) return skor.entities.Competition.filter({}, '-created_date', 1000);
      const owned = (await Promise.all([userId, user?.email].filter(Boolean).map(created_by => skor.entities.Competition.filter({ created_by }, '-created_date', 100)))).flat();
      const access = (await Promise.all([
        ...(userId ? [skor.entities.CompetitionAccess.filter({user_id:userId})] : []),
        ...(user?.email ? [skor.entities.CompetitionAccess.filter({email:user.email})] : []),
      ])).flat();
      const linked = (await Promise.all([...new Set(access.map(r=>r.competition_id).filter(Boolean))].map(id=>skor.entities.Competition.filter({id})))).flat()
        .filter(c=>getCompetitionAccess({user,competition:c,accessRows:access.filter(r=>r.competition_id===c.id)}).canManage);
      // Competitions whose tournament (edition) this organiser runs, even if someone else created the competition record.
      const myTournaments = userId ? await skor.entities.Tournament.filter({ created_by: userId }, '-created_date', 100) : [];
      const ownedIds = new Set([...owned, ...linked].map(c => c.id));
      const viaTournament = (await Promise.all([...new Set(myTournaments.map(t => t.competition_id).filter(id => id && !ownedIds.has(id)))]
        .map(id => skor.entities.Competition.filter({ id })))).flat();
      return [...new Map([...owned,...linked,...viaTournament].map(c=>[c.id,c])).values()];
    },
    enabled: !!userId,
  });

  const { data: legacyTournaments = [], isLoading: loadingLegacy, error: legacyError } = useQuery({
    queryKey: ["organizer-home-legacy-tournaments", userId],
    queryFn: () => skor.entities.Tournament.filter({ created_by: userId }, "-created_date", 100),
    enabled: !!userId,
  });

  const competitionIds = competitions.map((c) => c.id).filter(Boolean);
  const { data: seasons = [], error: seasonsError, isLoading: loadingSeasons } = useQuery({
    queryKey: ["organizer-home-seasons", competitionIds.join(",")],
    queryFn: async () => (await Promise.all(competitionIds.map((id) => skor.entities.Season.filter({ competition_id: id }, "-start_date", 100)))).flat(),
    enabled: competitionIds.length > 0,
  });

  const tournamentIds = useMemo(() => {
    const ids = new Set(legacyTournaments.map((t) => t.id).filter(Boolean));
    seasons.forEach((s) => s.tournament_id && ids.add(s.tournament_id));
    return [...ids];
  }, [legacyTournaments, seasons]);

  const { data: matches = [], isLoading: loadingMatches, error: matchesError } = useQuery({
    queryKey: ["organizer-home-matches", tournamentIds.join(",")],
    queryFn: async () => (await Promise.all(tournamentIds.map((id) => skor.entities.Match.filter({ tournament_id: id }, "-match_date", 1000)))).flat(),
    enabled: tournamentIds.length > 0,
  });

  const { data: registrations = [], error: registrationsError } = useQuery({
    queryKey: ["organizer-home-registrations", competitionIds.join(","), tournamentIds.join(",")],
    queryFn: async () => {
      const byCompetition = await Promise.all(competitionIds.map((id) => skor.entities.TeamRegistration.filter({ competition_id: id }, "-created_date", 1000)));
      const byTournament = await Promise.all(tournamentIds.map((id) => skor.entities.TeamRegistration.filter({ tournament_id: id }, "-created_date", 1000)));
      const seen = new Set();
      return [...byCompetition.flat(), ...byTournament.flat()].filter((row) => {
        if (!row?.id || seen.has(row.id)) return false;
        seen.add(row.id);
        return true;
      });
    },
    enabled: competitionIds.length > 0 || tournamentIds.length > 0,
  });


  const { data: teams = [], error: teamsError, isLoading: loadingTeams } = useQuery({
    queryKey: ['organizer-people-teams', tournamentIds.join(',')],
    queryFn: () => readTournamentWorkspaceRows(skor.supabase, 'teams', tournamentIds),
    enabled: !!userId && section === 'people' && !!tournamentIds.length,
  });
  const { data: players = [], error: playersError } = useQuery({
    queryKey: ['organizer-people-players', tournamentIds.join(',')],
    queryFn: () => readTournamentWorkspaceRows(skor.supabase, 'tournament_players', tournamentIds),
    enabled: !!userId && section === 'people' && !!tournamentIds.length,
  });
  const queue = organizerQueue(matches, registrations);
  const loading = loadingCompetitions || loadingLegacy || loadingSeasons || loadingMatches;
  const incomplete = [competitionsError, legacyError, seasonsError, matchesError, registrationsError, teamsError, playersError].some(Boolean);
  const competitionForRegistration = row => row.competition_id || seasons.find(s=>s.tournament_id===row.tournament_id)?.competition_id;
  const visibleTeams = teams.filter(t => !search || `${t.name} ${players.filter(p=>p.team_id===t.id).map(p=>p.display_name).join(' ')}`.toLowerCase().includes(search.toLowerCase()));

  if (!user) return <div className="px-4 py-16 text-center"><p className="mb-4">Sign in to open your organizer workspace.</p><Button onClick={()=>skor.auth.redirectToLogin(window.location.href)}>Sign in</Button></div>;

  const competitionCards = <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{competitions.map(c => {
    const current = selectCompetitionSeason(c, seasons.filter(s=>s.competition_id===c.id));
    return <Link key={c.id} to={competitionWorkspaceLink(c.id, 'overview', current?.id)} className="min-w-0 rounded-2xl border border-border bg-card p-5 hover:border-primary/50"><div className="flex items-center justify-between gap-2"><Trophy className="h-5 w-5 text-primary"/><Badge variant="outline">{current?.status || c.status || 'Setup'}</Badge></div><h3 className="mt-5 break-words font-heading text-xl">{c.name}</h3><p className="mt-1 text-sm text-muted-foreground">{current?.name || 'Create the first season'}</p><p className="mt-5 flex items-center gap-2 text-sm text-primary">Open competition <ArrowRight className="h-4 w-4"/></p></Link>;
  })}</div>;

  return <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6">
    <WorkspaceSwitcher/>
    <OrganizerNavigation/>
    <header className="mb-6 flex flex-wrap items-end justify-between gap-4"><div><p className="text-xs font-bold uppercase tracking-widest text-primary">Organizer workspace</p><h1 className="mt-1 font-heading text-4xl">{ORGANIZER_SECTIONS.find(s=>s.id===section)?.label}</h1><p className="mt-2 text-sm text-muted-foreground">{section==='home' ? 'Today, decisions and your next step.' : section==='competitions' ? 'Open a competition to manage its current season.' : section==='matches' ? 'Live and upcoming matches across your competitions.' : section==='people' ? 'Find a team or player, then open their season squad.' : 'Your account and competition permissions.'}</p></div>{section==='competitions'&&<Button asChild><Link to="/create/competition"><Plus className="mr-2 h-4 w-4"/>Create competition</Link></Button>}</header>
    {incomplete&&<p role="alert" className="mb-5 rounded-xl border border-amber-500/40 p-4 text-sm">Some workspace data could not load. Counts may be incomplete. <button className="underline" onClick={()=>window.location.reload()}>Retry</button></p>}
    {loading&&<p role="status" className="mb-4 text-sm text-muted-foreground">Loading your competitions and activity...</p>}
    {section==='home'&&<div className="space-y-6">
      <OrganizerQuickActions matchDayTournament={queue.live[0]?.tournament_id||queue.today[0]?.tournament_id}/>
      <OrganizerSetupChecklist competitions={competitions} matches={matches} tournamentIds={tournamentIds} pickSeason={c=>selectCompetitionSeason(c, seasons.filter(s=>s.competition_id===c.id))}/>
      <div className="grid gap-6 lg:grid-cols-[1.3fr_1fr]">
        <section className="space-y-3"><h2 className="font-heading text-2xl">Happening today</h2>{!!queue.live.length&&<><p className="text-xs font-bold uppercase text-red-400">Live now</p><WorkspaceMatchList matches={queue.live}/></>}<WorkspaceMatchList matches={queue.today.filter(m=>!queue.live.some(l=>l.id===m.id))} empty={loading?'Loading today’s matches...':'No other matches scheduled for today.'}/><Button asChild variant="outline"><Link to="/organizer-hub?section=matches">All matches</Link></Button></section>
        <section className="space-y-3"><h2 className="font-heading text-2xl">Needs attention</h2><div className="space-y-3 rounded-2xl border border-border bg-card p-4">
          {queue.pending.slice(0,5).map(r=>{const compId=competitionForRegistration(r);return compId ? <Link key={r.id} className="flex min-h-14 items-center justify-between gap-3 rounded-xl bg-secondary/40 p-3 text-sm" to={competitionWorkspaceLink(compId,'people',seasons.find(s=>s.tournament_id===r.tournament_id)?.id,r.team_id||r.id)}><span><span className="block font-semibold">{r.team_name||r.club_name||r.display_name||'Team registration'}</span><span className="text-xs text-muted-foreground">Review registration</span></span><ArrowRight className="h-4 w-4 shrink-0 text-primary"/></Link> : <Link key={r.id} to={`/organizer/tournament?id=${encodeURIComponent(r.tournament_id)}`} className="block rounded-xl bg-secondary/40 p-3 text-sm">Review {r.team_name||'team registration'}</Link>;})}
          {!!queue.pending.length&&<p className="text-xs text-muted-foreground">{queue.pending.length} registrations waiting for review</p>}
          {!!queue.needsResult.length&&<><p className="text-sm font-semibold">{queue.needsResult.length} earlier matches need a result</p><WorkspaceMatchList matches={queue.needsResult.slice(0,3)}/></>}
          {!loading&&!incomplete&&!queue.pending.length&&!queue.needsResult.length&&<p className="flex items-center gap-2 text-sm text-muted-foreground"><CheckCircle2 className="h-4 w-4 text-primary"/>Nothing urgent right now.</p>}
        </div></section>
      </div>
      <section className="rounded-2xl border border-primary/25 bg-primary/5 p-5"><h2 className="font-heading text-2xl">What to do next</h2><p className="my-3 text-sm text-muted-foreground">{queue.live.length?'Open a live match to manage its lineup, clock, events and result.':queue.pending.length?'Review pending teams and check their squads.':competitions.length?'Open your competition to prepare the next fixture.':'Create your competition and its first season.'}</p><Button asChild><Link to={queue.live[0] ? `/matches/${encodeURIComponent(queue.live[0].id)}?workspace=organizer` : queue.pending.length ? '/organizer-hub?section=people' : competitions.length ? '/organizer-hub?section=competitions' : '/create/competition'}>{queue.live.length?'Open live match':queue.pending.length?'Review teams':competitions.length?'Open competitions':'Create competition'}<ArrowRight className="ml-2 h-4 w-4"/></Link></Button></section>
      {!!competitions.length&&<section><h2 className="mb-3 font-heading text-2xl">Your competitions</h2>{competitionCards}</section>}
      <OrganizerSingleMatches user={user}/>
    </div>}
    {section==='competitions'&&<div className="space-y-5">{competitionCards}{!loading&&!competitions.length&&<p className="rounded-xl border border-dashed border-border p-6 text-sm text-muted-foreground">No competitions are linked to your organizer account yet.</p>}</div>}
    {section==='matches'&&<div className="space-y-6">{[['Live now',queue.live],['Today',queue.today.filter(m=>!queue.live.some(l=>l.id===m.id))],['Upcoming',queue.upcoming],['Awaiting result',queue.needsResult]].map(([title,rows])=><section key={title}><h2 className="mb-3 font-heading text-2xl">{title}</h2><WorkspaceMatchList matches={rows}/></section>)}<OrganizerSingleMatches user={user} limit={30}/></div>}
    {section==='people'&&<div className="space-y-5"><label className="block text-sm">Find a team or player<input type="search" value={search} onChange={e=>setSearch(e.target.value)} placeholder="Team or player name" className="mt-2 min-h-11 w-full rounded-xl border border-border bg-card px-4"/></label><div className="grid gap-3 sm:grid-cols-2">{visibleTeams.map(t=>{const season=seasons.find(s=>s.tournament_id===t.tournament_id);return <Link key={t.id} to={season ? competitionWorkspaceLink(season.competition_id,'people',season.id,t.id) : `/organizer/tournament?id=${encodeURIComponent(t.tournament_id)}`} className="rounded-xl border border-border bg-card p-4 hover:border-primary/50"><p className="font-semibold">{t.name}</p><p className="mt-1 text-xs text-muted-foreground">{season?.name||'Tournament'} · {players.filter(p=>p.team_id===t.id).length} players</p><p className="mt-3 text-sm text-primary">Open squad</p></Link>;})}</div>{!visibleTeams.length&&<p className="text-sm text-muted-foreground">{loadingTeams?'Loading teams...':'No teams match this search.'}</p>}<section><h2 className="mb-3 font-heading text-xl">Staff and registration approvals</h2><p className="mb-3 text-sm text-muted-foreground">Choose a competition to review registrations or manage staff permissions.</p>{competitionCards}</section></div>}
    {section==='reports'&&(loadingCompetitions?<p role="status" className="text-sm text-muted-foreground">Loading your competitions...</p>:<OrganizerReports competitions={competitions}/>)}
    {section==='settings'&&<section className="space-y-4 rounded-2xl border border-border bg-card p-5"><h2 className="font-heading text-2xl">Organizer account</h2><p className="break-all text-sm text-muted-foreground">{user.email}</p><Button asChild variant="outline"><Link to="/profile"><Settings className="mr-2 h-4 w-4"/>Account preferences</Link></Button><Button asChild variant="outline"><Link to="/account-security">Security and sign-in</Link></Button><p className="text-sm text-muted-foreground">Competition details, registration rules and staff access are managed in each competition’s Settings section.</p><Button asChild variant="outline"><Link to="/organizer-hub?section=competitions">Manage competition settings</Link></Button></section>}
    {(section==='home'||section==='competitions')&&!!legacyTournaments.filter(t=>!seasons.some(s=>s.tournament_id===t.id)&&!competitions.some(c=>c.id===t.competition_id)).length&&<section className="mt-6"><h2 className="mb-3 font-heading text-xl">Other tournaments</h2><div className="grid gap-2 sm:grid-cols-2">{legacyTournaments.filter(t=>!seasons.some(s=>s.tournament_id===t.id)&&!competitions.some(c=>c.id===t.competition_id)).map(t=><Link key={t.id} to={`/organizer/tournament?id=${encodeURIComponent(t.id)}`} className="flex items-center justify-between gap-2 rounded-xl border border-border p-4 text-sm">{t.name}<ArrowRight className="h-4 w-4 shrink-0"/></Link>)}</div></section>}
    <details className="mt-8 rounded-xl border border-border p-4"><summary className="min-h-8 cursor-pointer text-sm font-semibold">More</summary><div className="mt-4 space-y-4"><WaugOrganizerCards/><Button asChild variant="outline"><Link to="/dashboard?choose=1">All my workspaces</Link></Button></div></details>
  </div>;
}
