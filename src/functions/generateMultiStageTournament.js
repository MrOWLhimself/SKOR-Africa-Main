/* global Deno */
import { createClientFromRequest } from 'npm:@skor/sdk@0.8.25';

Deno.serve(async (req) => {
  try {
    const skor = createClientFromRequest(req);
    const user = await skor.auth.me();

    if (!user) {
      return Response.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const payload = await req.json();
    const { tournament_id, stage, num_groups, teams_advance_per_group } = payload;

    const tournaments = await skor.asServiceRole.entities.Tournament.filter({ id: tournament_id });
    const tournament = tournaments[0];

    if (!tournament || tournament.created_by !== user.email) {
      return Response.json({ error: 'Not authorized' }, { status: 403 });
    }

    const teams = await skor.asServiceRole.entities.Team.filter({ tournament_id });
    const standings = await skor.asServiceRole.entities.Standing.filter({ tournament_id });
    const fixtures = [];

    if (stage === 'group') {
      // Group stage: divide teams into groups and create round-robin within each group
      const teamsPerGroup = Math.ceil(teams.length / num_groups);
      let groupNumber = 1;

      for (let g = 0; g < num_groups; g++) {
        const groupTeams = teams.slice(g * teamsPerGroup, (g + 1) * teamsPerGroup);
        let matchday = 1;

        for (let i = 0; i < groupTeams.length; i++) {
          for (let j = i + 1; j < groupTeams.length; j++) {
            fixtures.push({
              tournament_id,
              home_team_id: groupTeams[i].id,
              away_team_id: groupTeams[j].id,
              home_team_name: groupTeams[i].name,
              away_team_name: groupTeams[j].name,
              stage: 'group',
              group_number: groupNumber,
              round_number: matchday,
              round_name: `Group ${String.fromCharCode(64 + groupNumber)} - Matchday ${matchday}`,
              status: 'Scheduled',
            });
            matchday++;
          }
        }
        groupNumber++;
      }
    } else if (stage === 'knockout') {
      // Knockout: get top teams from each group
      const groups = {};
      standings.forEach(s => {
        if (!groups[s.group_number]) groups[s.group_number] = [];
        groups[s.group_number].push(s);
      });

      const advancedTeams = [];
      Object.values(groups).forEach(group => {
        const sorted = group.sort((a, b) => (b.points || 0) - (a.points || 0));
        advancedTeams.push(...sorted.slice(0, teams_advance_per_group || 2));
      });

      // Knockout bracket: pair top seeds with low seeds
      for (let i = 0; i < advancedTeams.length / 2; i++) {
        const homeStanding = advancedTeams[i];
        const awayStanding = advancedTeams[advancedTeams.length - 1 - i];

        const homeTeam = teams.find(t => t.id === homeStanding.team_id);
        const awayTeam = teams.find(t => t.id === awayStanding.team_id);

        if (homeTeam && awayTeam) {
          fixtures.push({
            tournament_id,
            home_team_id: homeTeam.id,
            away_team_id: awayTeam.id,
            home_team_name: homeTeam.name,
            away_team_name: awayTeam.name,
            stage: 'knockout',
            round_name: 'Knockout Round 1',
            status: 'Scheduled',
          });
        }
      }
    } else if (stage === 'semi') {
      // Semi-finals: get winners from knockout round
      const knockoutMatches = await skor.asServiceRole.entities.Match.filter({
        tournament_id,
        stage: 'knockout',
        status: 'Completed',
      });

      const semiTeams = [];
      knockoutMatches.slice(0, 4).forEach(match => {
        const winner = match.home_team_score > match.away_team_score
          ? { id: match.home_team_id, name: match.home_team_name }
          : { id: match.away_team_id, name: match.away_team_name };
        semiTeams.push(winner);
      });

      // Create semi-final matches: 1st vs 2nd, 3rd vs 4th
      if (semiTeams.length >= 4) {
        fixtures.push(
          {
            tournament_id,
            home_team_id: semiTeams[0].id,
            away_team_id: semiTeams[1].id,
            home_team_name: semiTeams[0].name,
            away_team_name: semiTeams[1].name,
            stage: 'semi',
            round_name: 'Semi-Final 1',
            status: 'Scheduled',
          },
          {
            tournament_id,
            home_team_id: semiTeams[2].id,
            away_team_id: semiTeams[3].id,
            home_team_name: semiTeams[2].name,
            away_team_name: semiTeams[3].name,
            stage: 'semi',
            round_name: 'Semi-Final 2',
            status: 'Scheduled',
          }
        );
      }
    } else if (stage === 'final') {
      // Final: get winners from semi-finals
      const semiMatches = await skor.asServiceRole.entities.Match.filter({
        tournament_id,
        stage: 'semi',
        status: 'Completed',
      });

      const finalTeams = semiMatches.map(match =>
        match.home_team_score > match.away_team_score
          ? { id: match.home_team_id, name: match.home_team_name }
          : { id: match.away_team_id, name: match.away_team_name }
      );

      if (finalTeams.length >= 2) {
        fixtures.push({
          tournament_id,
          home_team_id: finalTeams[0].id,
          away_team_id: finalTeams[1].id,
          home_team_name: finalTeams[0].name,
          away_team_name: finalTeams[1].name,
          stage: 'final',
          round_name: 'Final',
          status: 'Scheduled',
        });
      }
    }

    if (fixtures.length > 0) {
      await skor.asServiceRole.entities.Match.bulkCreate(fixtures);
    }

    return Response.json({ success: true, fixtures_count: fixtures.length });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});