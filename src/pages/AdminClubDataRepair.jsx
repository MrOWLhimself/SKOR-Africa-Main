import React, { useState } from "react";
import { skor } from "@/api/skorClient";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";
import { Database, Link2, ShieldCheck, Trophy } from "lucide-react";
import {
  aggregateClubHistory,
  buildClubTeamRegistrations,
  normalizeClubName,
  safeEntityList,
  slugify,
} from "@/lib/clubStatsEngine";

async function createOrReuseClub(team, clubs) {
  const key = normalizeClubName(team.name);
  let club = clubs.find((c) => c.id === team.club_id || normalizeClubName(c.name) === key);
  if (!club) {
    club = await skor.entities.Club.create({
      name: team.name,
      slug: slugify(team.name),
      logo_url: team.logo_url || "",
      badge_url: team.logo_url || "",
      home_city: team.city || team.location || "",
      home_state: team.state || "",
      institution_type: "open",
      owner_user_id: team.manager_user_id || "",
      owner_email: team.manager_email || team.payer_email || "",
      claim_status: team.manager_user_id || team.manager_email ? "claimed" : "unclaimed",
      founded_on_skor: new Date().toISOString(),
    });
    clubs.push(club);
  }
  return club;
}

export default function AdminClubDataRepair() {
  const [running, setRunning] = useState(false);
  const [report, setReport] = useState(null);

  const runRepair = async () => {
    setRunning(true);
    const next = { clubsCreated: 0, teamsLinked: 0, registrationsCreated: 0, hallOfFameLinked: 0, clubsUpdated: 0, errors: 0 };

    try {
      const [clubs, teams, existingRegistrations, standings, matches, tournaments, hallOfFame] = await Promise.all([
        safeEntityList(skor.entities.Club, "-created_date", 5000),
        safeEntityList(skor.entities.Team, "-created_date", 10000),
        safeEntityList(skor.entities.TeamRegistration, "-created_date", 10000),
        safeEntityList(skor.entities.Standing, "-created_date", 10000),
        safeEntityList(skor.entities.Match, "-created_date", 10000),
        safeEntityList(skor.entities.Tournament, "-created_date", 5000),
        safeEntityList(skor.entities.CompetitionHallOfFame, "-created_date", 10000),
      ]);
      const seasonClubs = [];
      const memberships = [];

      const regsByTeam = new Map(existingRegistrations.map((r) => [r.team_id, r]));

      for (const team of teams) {
        if (!team?.name || !team.tournament_id) continue;
        const beforeClubCount = clubs.length;
        const club = await createOrReuseClub(team, clubs);
        if (clubs.length > beforeClubCount) next.clubsCreated += 1;

        if (club?.id && team.club_id !== club.id) {
          await skor.entities.Team.update(team.id, { ...team, club_id: club.id });
          team.club_id = club.id;
          next.teamsLinked += 1;
        }

        if (club?.id && !regsByTeam.has(team.id)) {
          const created = await skor.entities.TeamRegistration.create({
            club_id: club.id,
            team_id: team.id,
            team_name: team.name,
            tournament_id: team.tournament_id || "",
            competition_id: team.competition_id || "",
            season_id: team.season_id || "",
            manager_user_id: team.manager_user_id || "",
            manager_email: team.manager_email || team.payer_email || "",
            registration_status: team.registration_status || "Confirmed",
            amount_due: team.amount_due || 0,
            amount_paid: team.amount_paid || 0,
          });
          regsByTeam.set(team.id, created);
          next.registrationsCreated += 1;
        }
      }

      const refreshedRegistrations = await safeEntityList(skor.entities.TeamRegistration, "-created_date", 10000);
      const refreshedTeams = await safeEntityList(skor.entities.Team, "-created_date", 10000);
      const refreshedClubs = await safeEntityList(skor.entities.Club, "-created_date", 5000);

      // Backfill club identity onto legacy club honours. Older Hall of Fame rows
      // were often saved with team_id but no club_id, so permanent club pages
      // could not see championships such as the COSMAS Dean's Cup.
      const teamById = new Map(refreshedTeams.map((team) => [team.id, team]));
      const tournamentById = new Map(tournaments.map((tournament) => [tournament.id, tournament]));
      const clubHonourTypes = new Set(["season_champion", "champion", "runner_up", "third_place", "fair_play"]);

      for (const honour of hallOfFame) {
        if (!clubHonourTypes.has(honour?.record_type) || honour?.club_id || !honour?.team_id) continue;
        const team = teamById.get(honour.team_id);
        if (!team?.club_id) continue;
        const tournament = tournamentById.get(team.tournament_id);
        const rawDate = tournament?.start_date || tournament?.end_date;
        const seasonYear = honour.season_year || (rawDate ? new Date(rawDate).getFullYear() : undefined);
        await skor.entities.CompetitionHallOfFame.update(honour.id, {
          ...honour,
          club_id: team.club_id,
          tournament_id: honour.tournament_id || team.tournament_id || "",
          season_year: seasonYear || honour.season_year,
          club_name: honour.club_name || team.name || "",
          team_name: honour.team_name || team.name || "",
        });
        next.hallOfFameLinked += 1;
      }

      for (const club of refreshedClubs) {
        const linkedTeams = buildClubTeamRegistrations({ club, teams: refreshedTeams, teamRegistrations: refreshedRegistrations });
        const history = aggregateClubHistory({ club, teams: linkedTeams, standings, matches, tournaments, teamRegistrations: refreshedRegistrations });
        await skor.entities.Club.update(club.id, {
          ...club,
          total_seasons: history.totals.seasons,
          total_matches: history.totals.matches,
          total_wins: history.totals.wins,
          total_draws: history.totals.draws,
          total_losses: history.totals.losses,
          total_goals_scored: history.totals.goals_for,
          total_goals_conceded: history.totals.goals_against,
        });
        next.clubsUpdated += 1;
      }

      setReport(next);
      toast.success("Club history repair completed.");
    } catch (error) {
      console.error(error);
      next.errors += 1;
      setReport(next);
      toast.error(error?.message || "Club repair failed.");
    } finally {
      setRunning(false);
    }
  };

  return (
    <div className="max-w-5xl mx-auto p-6 space-y-6">
      <div>
        <Badge className="mb-3">Admin Repair</Badge>
        <h1 className="text-3xl font-black">Club History Repair</h1>
        <p className="text-muted-foreground mt-2">Link old tournament teams to permanent clubs, create TeamRegistration records, and sync club totals from standings/matches.</p>
      </div>
      <Card>
        <CardHeader><CardTitle>Run Club → TeamRegistration Backfill</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <Button onClick={runRepair} disabled={running} className="gap-2"><Database className="w-4 h-4" />{running ? "Repairing..." : "Run Club Repair"}</Button>
          <div className="grid md:grid-cols-6 gap-4">
            <Metric icon={ShieldCheck} label="Clubs Created" value={report?.clubsCreated} />
            <Metric icon={Link2} label="Teams Linked" value={report?.teamsLinked} />
            <Metric icon={Trophy} label="Registrations" value={report?.registrationsCreated} />
            <Metric icon={Link2} label="Honours Linked" value={report?.hallOfFameLinked} />
            <Metric icon={ShieldCheck} label="Clubs Updated" value={report?.clubsUpdated} />
            <Metric icon={Database} label="Errors" value={report?.errors} />
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

function Metric({ icon: Icon, label, value }) {
  return <div className="rounded-xl border bg-card p-4"><Icon className="w-4 h-4 text-primary mb-2" /><p className="text-2xl font-black">{value || 0}</p><p className="text-xs text-muted-foreground uppercase tracking-widest">{label}</p></div>;
}