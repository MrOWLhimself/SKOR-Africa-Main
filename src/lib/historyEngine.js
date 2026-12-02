import { skor } from "@/api/skorClient";

export const safe = async (promise, fallback = []) => {
  try { return await promise; } catch { return fallback; }
};

export const asNumber = (value, fallback = 0) => {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
};

const nowIso = () => new Date().toISOString();

const normalize = (value = "") => String(value || "").trim().toLowerCase();

const upsertOne = async (entity, filters, payload) => {
  if (!entity) return null;
  const existing = await safe(entity.filter(filters, "", 1), []);
  if (existing[0]?.id) {
    await entity.update(existing[0].id, payload);
    return { ...existing[0], ...payload };
  }
  return entity.create(payload);
};

const sortStandings = (standings = []) => [...standings].sort((a, b) => {
  const points = asNumber(b.points) - asNumber(a.points);
  if (points) return points;
  const gd = asNumber(b.goal_difference, asNumber(b.goals_for) - asNumber(b.goals_against)) - asNumber(a.goal_difference, asNumber(a.goals_for) - asNumber(a.goals_against));
  if (gd) return gd;
  const gf = asNumber(b.goals_for) - asNumber(a.goals_for);
  if (gf) return gf;
  return normalize(a.team_name).localeCompare(normalize(b.team_name));
});

const teamName = (team) => team?.name || team?.team_name || team?.display_name || "";

const findTeamForStanding = (standing, teams = []) => {
  if (!standing) return null;
  return teams.find((t) => t.id === standing.team_id) || teams.find((t) => normalize(teamName(t)) === normalize(standing.team_name)) || null;
};

const countEvents = (events = [], types = []) => events.filter((e) => types.includes(e.event_type) && String(e.status || "approved") !== "rejected").length;

const playerLabel = (player) => player?.display_name || player?.player_name || player?.name || "";

const computeTopScorer = ({ tournamentPlayers = [], events = [], championForm = {}, season = {} }) => {
  const manualName = championForm.top_scorer_name || season.top_scorer_name;
  if (manualName) {
    return {
      player_name: manualName,
      value: asNumber(championForm.top_scorer_goals || season.top_scorer_goals),
      profile_id: championForm.top_scorer_profile_id || season.top_scorer_profile_id || "",
      team_name: championForm.top_scorer_team || season.top_scorer_team || "",
    };
  }

  const byTournamentPlayer = [...tournamentPlayers].sort((a, b) => asNumber(b.goals) - asNumber(a.goals))[0];
  if (byTournamentPlayer && asNumber(byTournamentPlayer.goals) > 0) {
    return {
      player_name: playerLabel(byTournamentPlayer),
      value: asNumber(byTournamentPlayer.goals),
      profile_id: byTournamentPlayer.profile_id || "",
      player_id: byTournamentPlayer.player_id || "",
      team_id: byTournamentPlayer.team_id || "",
      team_name: byTournamentPlayer.team_name || "",
    };
  }

  const goalMap = new Map();
  events.filter((e) => ["goal", "penalty_goal"].includes(e.event_type) && String(e.status || "approved") !== "rejected").forEach((e) => {
    const key = e.profile_id || e.tournament_player_id || normalize(e.player_name);
    if (!key) return;
    const current = goalMap.get(key) || { value: 0, player_name: e.player_name, profile_id: e.profile_id, player_id: e.player_id, team_id: e.team_id, team_name: e.team_name };
    current.value += 1;
    goalMap.set(key, current);
  });
  return [...goalMap.values()].sort((a, b) => b.value - a.value)[0] || null;
};

const computeBestGoalkeeper = ({ tournamentPlayers = [], championForm = {}, season = {} }) => {
  const manual = championForm.best_goalkeeper_name || season.best_goalkeeper_name;
  if (manual) return { player_name: manual, profile_id: championForm.best_goalkeeper_profile_id || season.best_goalkeeper_profile_id || "", team_name: championForm.best_goalkeeper_team || season.best_goalkeeper_team || "" };
  const keeper = tournamentPlayers
    .filter((p) => /goal/i.test(String(p.position || "")))
    .sort((a, b) => asNumber(b.clean_sheets) - asNumber(a.clean_sheets))[0];
  if (!keeper || asNumber(keeper.clean_sheets) <= 0) return null;
  return { player_name: playerLabel(keeper), profile_id: keeper.profile_id || "", player_id: keeper.player_id || "", team_id: keeper.team_id || "", team_name: keeper.team_name || "", value: asNumber(keeper.clean_sheets) };
};

const buildSeasonSnapshot = ({ rankedStandings, teams, matches, topScorer, champion, runnerUp, thirdPlace }) => JSON.stringify({
  standings: rankedStandings.slice(0, 40).map((s, index) => ({
    position: index + 1,
    team_id: s.team_id,
    team_name: s.team_name,
    club_id: s.club_id || findTeamForStanding(s, teams)?.club_id || "",
    played: asNumber(s.played),
    won: asNumber(s.won),
    drawn: asNumber(s.drawn),
    lost: asNumber(s.lost),
    goals_for: asNumber(s.goals_for),
    goals_against: asNumber(s.goals_against),
    goal_difference: asNumber(s.goal_difference, asNumber(s.goals_for) - asNumber(s.goals_against)),
    points: asNumber(s.points),
  })),
  matches: matches.slice(0, 300).map((m) => ({
    id: m.id,
    home_team_name: m.home_team_name,
    away_team_name: m.away_team_name,
    home_score: asNumber(m.home_score),
    away_score: asNumber(m.away_score),
    status: m.status,
    match_date: m.match_date,
    venue: m.venue,
  })),
  awards: { champion, runnerUp, thirdPlace, topScorer },
});

export async function loadSeasonHistoryData({ season, competition }) {
  const tournamentId = season?.tournament_id;
  const [teams, standings, matches, tournamentPlayers, teamRegistrations] = await Promise.all([
    tournamentId ? safe(skor.entities.Team.filter({ tournament_id: tournamentId }, "", 500), []) : [],
    tournamentId ? safe(skor.entities.Standing.filter({ tournament_id: tournamentId }, "", 500), []) : [],
    tournamentId ? safe(skor.entities.Match.filter({ tournament_id: tournamentId }, "match_date", 500), []) : safe(skor.entities.Match.filter({ season_id: season?.id }, "match_date", 500), []),
    tournamentId ? safe(skor.entities.TournamentPlayer.filter({ tournament_id: tournamentId }, "", 1000), []) : safe(skor.entities.TournamentPlayer.filter({ season_id: season?.id }, "", 1000), []),
    safe(skor.entities.TeamRegistration.filter({ season_id: season?.id }, "", 500), []),
  ]);
  const matchIds = matches.map((m) => m.id).filter(Boolean);
  const eventGroups = await Promise.all(matchIds.slice(0, 300).map((id) => safe(skor.entities.MatchEvent.filter({ match_id: id }, "", 300), [])));
  const events = eventGroups.flat();
  return { season, competition, teams, standings, matches, tournamentPlayers, teamRegistrations, events };
}

export async function syncTeamRegistrationHistory({ season, competition, teams = [], rankedStandings = [] }) {
  const registrations = await safe(skor.entities.TeamRegistration.filter({ season_id: season.id }, "", 500), []);
  const regByTeam = new Map(registrations.filter((r) => r.team_id).map((r) => [r.team_id, r]));
  const regByClub = new Map(registrations.filter((r) => r.club_id).map((r) => [r.club_id, r]));

  for (const [index, standing] of rankedStandings.entries()) {
    const team = findTeamForStanding(standing, teams);
    if (!team) continue;
    const existing = regByTeam.get(team.id) || regByClub.get(team.club_id);
    const payload = {
      club_id: team.club_id || existing?.club_id || null,
      team_id: team.id,
      tournament_id: season.tournament_id || team.tournament_id || null,
      season_id: season.id,
      competition_id: competition.id,
      display_name: teamName(team) || standing.team_name,
      team_name: teamName(team) || standing.team_name,
      club_name: teamName(team) || standing.team_name,
      tournament_name: season.name || "",
      competition_name: competition.name || "",
      season_year: asNumber(season.year || season.season_year || new Date().getFullYear()),
      position: index + 1,
      is_champion: index === 0,
      is_runner_up: index === 1,
      matches_played: asNumber(standing.played),
      wins: asNumber(standing.won),
      draws: asNumber(standing.drawn),
      losses: asNumber(standing.lost),
      goals_scored: asNumber(standing.goals_for),
      goals_conceded: asNumber(standing.goals_against),
      points: asNumber(standing.points),
      registration_status: existing?.registration_status || "Confirmed",
      payment_status: existing?.payment_status || "paid",
    };
    if (existing?.id) await skor.entities.TeamRegistration.update(existing.id, payload);
    else await skor.entities.TeamRegistration.create(payload);
  }
}

export async function syncClubAllTimeStats(clubId) {
  if (!clubId) return null;
  const [registrations, hof, clubRows] = await Promise.all([
    safe(skor.entities.TeamRegistration.filter({ club_id: clubId }, "", 1000), []),
    safe(skor.entities.CompetitionHallOfFame.filter({ club_id: clubId }, "", 1000), []),
    safe(skor.entities.Club.filter({ id: clubId }, "", 1), []),
  ]);
  const currentClub = clubRows?.[0] || {};
  const confirmed = registrations.filter((r) => r.season_id || r.tournament_id);
  const payload = {
    total_seasons: new Set(confirmed.map((r) => r.season_id || r.tournament_id).filter(Boolean)).size,
    total_matches: confirmed.reduce((s, r) => s + asNumber(r.matches_played), 0),
    total_wins: confirmed.reduce((s, r) => s + asNumber(r.wins), 0),
    total_draws: confirmed.reduce((s, r) => s + asNumber(r.draws), 0),
    total_losses: confirmed.reduce((s, r) => s + asNumber(r.losses), 0),
    total_goals_scored: confirmed.reduce((s, r) => s + asNumber(r.goals_scored), 0),
    total_goals_conceded: confirmed.reduce((s, r) => s + asNumber(r.goals_conceded), 0),
    total_trophies: Math.max(
      asNumber(currentClub.total_trophies),
      hof.filter((r) => ["season_champion", "champion"].includes(r.record_type)).length
    ),
    all_time_points: confirmed.reduce((s, r) => s + asNumber(r.points), 0),
    last_history_sync_at: nowIso(),
  };
  await skor.entities.Club.update(clubId, payload);
  return payload;
}

export async function syncCompetitionAllTimeStats(competitionId) {
  if (!competitionId) return null;
  const [history, registrations, matches] = await Promise.all([
    safe(skor.entities.HistoricalSeason.filter({ competition_id: competitionId }, "", 1000), []),
    safe(skor.entities.TeamRegistration.filter({ competition_id: competitionId }, "", 5000), []),
    safe(skor.entities.Match.filter({ competition_id: competitionId }, "", 5000), []),
  ]);
  const payload = {
    total_seasons: history.length || new Set(registrations.map((r) => r.season_id).filter(Boolean)).size,
    total_teams: new Set(registrations.map((r) => r.club_id || r.team_id).filter(Boolean)).size,
    total_matches: matches.filter((m) => ["Completed", "completed"].includes(m.status)).length || history.reduce((s, h) => s + asNumber(h.matches_played), 0),
    total_goals: history.reduce((s, h) => s + asNumber(h.total_goals), 0),
    last_history_sync_at: nowIso(),
  };
  await skor.entities.Competition.update(competitionId, payload);
  return payload;
}

async function syncPlayerSeasonCareers({ season, competition, tournamentPlayers = [], events = [], teamById = new Map() }) {
  const statByKey = new Map();
  for (const player of tournamentPlayers) {
    const key = player.profile_id || player.player_id || player.id;
    if (!key) continue;
    const team = teamById.get(player.team_id) || {};
    statByKey.set(key, {
      player_id: player.profile_id || player.player_id || key,
      profile_id: player.profile_id || "",
      club_id: team.club_id || player.club_id || "",
      team_id: player.team_id || "",
      competition_id: competition.id,
      season_id: season.id,
      tournament_id: season.tournament_id || player.tournament_id || "",
      club_name: teamName(team) || player.team_name || "",
      team_name: teamName(team) || player.team_name || "",
      competition_name: competition.name || "",
      season: season.name || String(season.year || ""),
      season_name: season.name || "",
      season_year: asNumber(season.year || season.season_year || new Date().getFullYear()),
      year_start: asNumber(season.year || new Date().getFullYear()),
      year_end: asNumber(season.year || new Date().getFullYear()),
      appearances: asNumber(player.appearances),
      goals: asNumber(player.goals),
      assists: asNumber(player.assists),
      yellow_cards: asNumber(player.yellow_cards),
      red_cards: asNumber(player.red_cards),
      clean_sheets: asNumber(player.clean_sheets),
      motm_awards: asNumber(player.motm_awards),
      is_current: false,
      source: "history_engine",
    });
  }
  for (const event of events) {
    const key = event.profile_id || event.player_id || normalize(event.player_name);
    if (!key) continue;
    const existing = statByKey.get(key) || {
      player_id: event.profile_id || event.player_id || key,
      profile_id: event.profile_id || "",
      team_id: event.team_id || "",
      competition_id: competition.id,
      season_id: season.id,
      tournament_id: season.tournament_id || event.tournament_id || "",
      competition_name: competition.name || "",
      season: season.name || String(season.year || ""),
      season_name: season.name || "",
      season_year: asNumber(season.year || season.season_year || new Date().getFullYear()),
      year_start: asNumber(season.year || new Date().getFullYear()),
      year_end: asNumber(season.year || new Date().getFullYear()),
      appearances: 0, goals: 0, assists: 0, yellow_cards: 0, red_cards: 0, clean_sheets: 0, motm_awards: 0, is_current: false, source: "history_engine",
    };
    if (["goal", "penalty_goal"].includes(event.event_type)) existing.goals += 1;
    if (event.event_type === "assist") existing.assists += 1;
    if (event.event_type === "yellow_card") existing.yellow_cards += 1;
    if (event.event_type === "red_card") existing.red_cards += 1;
    if (event.event_type === "mvp") existing.motm_awards += 1;
    statByKey.set(key, existing);
  }
  for (const career of statByKey.values()) {
    if (!career.player_id) continue;
    await upsertOne(skor.entities.PlayerCareer, { player_id: career.player_id, season_id: season.id }, career);
  }
}

export async function archiveSeasonToHistory({ season, competition, championForm = {}, teams = [], standings = [], matches = [], tournamentPlayers = [], events = [], user = null }) {
  if (!season?.id || !competition?.id) throw new Error("Missing season or competition.");
  const loaded = (!teams.length || !matches.length || !tournamentPlayers.length || !events.length)
    ? await loadSeasonHistoryData({ season, competition })
    : { teams, standings, matches, tournamentPlayers, events };

  const allTeams = teams.length ? teams : loaded.teams;
  const allStandings = standings.length ? standings : loaded.standings;
  const allMatches = matches.length ? matches : loaded.matches;
  const allTournamentPlayers = tournamentPlayers.length ? tournamentPlayers : loaded.tournamentPlayers;
  const allEvents = events.length ? events : loaded.events;

  const rankedStandings = sortStandings(allStandings);
  const championStanding = rankedStandings[0] || null;
  const runnerUpStanding = rankedStandings[1] || null;
  const thirdStanding = rankedStandings[2] || null;
  const championTeam = findTeamForStanding(championStanding, allTeams) || allTeams.find((t) => t.name === championForm.champion_team_name || t.id === season.champion_team_id) || null;
  const runnerUpTeam = findTeamForStanding(runnerUpStanding, allTeams) || allTeams.find((t) => t.name === championForm.runner_up_team) || null;
  const thirdTeam = findTeamForStanding(thirdStanding, allTeams) || null;
  const topScorer = computeTopScorer({ tournamentPlayers: allTournamentPlayers, events: allEvents, championForm, season });
  const bestGoalkeeper = computeBestGoalkeeper({ tournamentPlayers: allTournamentPlayers, championForm, season });
  const seasonYear = asNumber(season.year || season.season_year || new Date().getFullYear());
  const totalGoals = allMatches.reduce((s, m) => s + asNumber(m.home_score) + asNumber(m.away_score), 0) || countEvents(allEvents, ["goal", "penalty_goal", "own_goal"]);
  const completedMatches = allMatches.filter((m) => ["Completed", "completed", "Full Time"].includes(String(m.status || ""))).length || Math.ceil(rankedStandings.reduce((s, r) => s + asNumber(r.played), 0) / 2);
  const teamById = new Map(allTeams.map((t) => [t.id, t]));

  await syncTeamRegistrationHistory({ season, competition, teams: allTeams, rankedStandings });

  const historyPayload = {
    competition_id: competition.id,
    season_id: season.id,
    tournament_id: season.tournament_id || "",
    season_year: seasonYear,
    year: seasonYear,
    season_label: season.name,
    season_name: season.name,
    competition_name: competition.name,
    archive_status: "archived",
    was_held: true,
    champion_team_id: championTeam?.id || season.champion_team_id || "",
    champion_team: championForm.champion_team_name || teamName(championTeam) || championStanding?.team_name || season.champion_team_name || "",
    champion_name: championForm.champion_team_name || teamName(championTeam) || championStanding?.team_name || season.champion_team_name || "",
    champion_club_id: championTeam?.club_id || "",
    runner_up_team_id: runnerUpTeam?.id || "",
    runner_up_team: championForm.runner_up_team || teamName(runnerUpTeam) || runnerUpStanding?.team_name || "",
    runner_up_name: championForm.runner_up_team || teamName(runnerUpTeam) || runnerUpStanding?.team_name || "",
    runner_up_club_id: runnerUpTeam?.club_id || "",
    third_place_team_id: thirdTeam?.id || "",
    third_place_team: teamName(thirdTeam) || thirdStanding?.team_name || "",
    third_place_club_id: thirdTeam?.club_id || "",
    top_scorer_name: topScorer?.player_name || "",
    top_scorer_goals: asNumber(topScorer?.value),
    top_scorer_team: topScorer?.team_name || "",
    top_scorer_profile_id: topScorer?.profile_id || "",
    best_goalkeeper_name: bestGoalkeeper?.player_name || "",
    best_goalkeeper_profile_id: bestGoalkeeper?.profile_id || "",
    best_goalkeeper_team: bestGoalkeeper?.team_name || "",
    num_teams: allTeams.length,
    teams_count: allTeams.length,
    matches_played: completedMatches,
    total_goals: totalGoals,
    total_assists: countEvents(allEvents, ["assist"]),
    yellow_cards: countEvents(allEvents, ["yellow_card"]),
    red_cards: countEvents(allEvents, ["red_card"]),
    summary: `${competition.name} — ${season.name} archived with ${allTeams.length} teams, ${completedMatches} completed matches and ${totalGoals} goals.`,
    legacy_snapshot_json: buildSeasonSnapshot({ rankedStandings, teams: allTeams, matches: allMatches, topScorer, champion: championTeam, runnerUp: runnerUpTeam, thirdPlace: thirdTeam }),
    archived_at: nowIso(),
    archived_by: user?.email || "system",
    status: "archived",
  };

  const historicalSeason = await upsertOne(skor.entities.HistoricalSeason, { competition_id: competition.id, season_id: season.id }, historyPayload);

  await skor.entities.Season.update(season.id, {
    status: "Ended",
    champion_team_id: historyPayload.champion_team_id || null,
    champion_team_name: historyPayload.champion_name,
    top_scorer_name: historyPayload.top_scorer_name,
    top_scorer_goals: historyPayload.top_scorer_goals,
  });

  const hofRecords = [
    { record_type: "season_champion", team: championTeam, standing: championStanding, title: `${season.name} Champion`, value: 1, name: historyPayload.champion_name },
    { record_type: "runner_up", team: runnerUpTeam, standing: runnerUpStanding, title: `${season.name} Runner-up`, value: 2, name: historyPayload.runner_up_name },
    { record_type: "third_place", team: thirdTeam, standing: thirdStanding, title: `${season.name} Third Place`, value: 3, name: historyPayload.third_place_team },
  ].filter((r) => r.name);

  for (const record of hofRecords) {
    await upsertOne(skor.entities.CompetitionHallOfFame, { competition_id: competition.id, season_id: season.id, record_type: record.record_type }, {
      competition_id: competition.id,
      competition_name: competition.name,
      season_id: season.id,
      tournament_id: season.tournament_id || "",
      historical_season_id: historicalSeason?.id || "",
      season_year: seasonYear,
      season_name: season.name,
      record_type: record.record_type,
      title: record.title,
      club_id: record.team?.club_id || "",
      team_id: record.team?.id || record.standing?.team_id || "",
      club_name: record.name,
      team_name: record.name,
      value: record.value,
      notes: `${record.name} — ${competition.name} ${season.name}`,
      source: "history_engine",
      verified: true,
    });
  }

  if (topScorer?.player_name) {
    await upsertOne(skor.entities.CompetitionHallOfFame, { competition_id: competition.id, season_id: season.id, record_type: "top_scorer" }, {
      competition_id: competition.id,
      competition_name: competition.name,
      season_id: season.id,
      tournament_id: season.tournament_id || "",
      historical_season_id: historicalSeason?.id || "",
      season_year: seasonYear,
      season_name: season.name,
      record_type: "top_scorer",
      title: `${season.name} Top Scorer`,
      player_id: topScorer.player_id || "",
      profile_id: topScorer.profile_id || "",
      player_name: topScorer.player_name,
      team_id: topScorer.team_id || "",
      team_name: topScorer.team_name || "",
      value: asNumber(topScorer.value),
      notes: `${topScorer.player_name} — ${asNumber(topScorer.value)} goals`,
      source: "history_engine",
      verified: true,
    });
  }

  if (bestGoalkeeper?.player_name) {
    await upsertOne(skor.entities.CompetitionHallOfFame, { competition_id: competition.id, season_id: season.id, record_type: "best_goalkeeper" }, {
      competition_id: competition.id,
      competition_name: competition.name,
      season_id: season.id,
      tournament_id: season.tournament_id || "",
      historical_season_id: historicalSeason?.id || "",
      season_year: seasonYear,
      season_name: season.name,
      record_type: "best_goalkeeper",
      title: `${season.name} Best Goalkeeper`,
      player_id: bestGoalkeeper.player_id || "",
      profile_id: bestGoalkeeper.profile_id || "",
      player_name: bestGoalkeeper.player_name,
      team_id: bestGoalkeeper.team_id || "",
      team_name: bestGoalkeeper.team_name || "",
      value: asNumber(bestGoalkeeper.value),
      notes: `${bestGoalkeeper.player_name} — ${asNumber(bestGoalkeeper.value)} clean sheets`,
      source: "history_engine",
      verified: true,
    });
  }

  await syncPlayerSeasonCareers({ season, competition, tournamentPlayers: allTournamentPlayers, events: allEvents, teamById });

  const clubIds = [...new Set(allTeams.map((t) => t.club_id).filter(Boolean))];
  await Promise.all(clubIds.map((clubId) => syncClubAllTimeStats(clubId).catch(() => null)));
  await syncCompetitionAllTimeStats(competition.id).catch(() => null);

  return historicalSeason;
}

export async function rebuildCompetitionHistory(competitionId, user = null) {
  if (!competitionId) throw new Error("Missing competition ID.");
  const competition = (await safe(skor.entities.Competition.filter({ id: competitionId }, "", 1), []))[0];
  if (!competition) throw new Error("Competition not found.");
  const seasons = await safe(skor.entities.Season.filter({ competition_id: competitionId }, "", 100), []);
  let archived = 0;
  for (const season of seasons) {
    if (["Ended", "Completed", "ended", "completed"].includes(String(season.status || ""))) {
      await archiveSeasonToHistory({ season, competition, user }).catch(() => null);
      archived += 1;
    }
  }
  await syncCompetitionAllTimeStats(competitionId).catch(() => null);
  return { archived, total: seasons.length };
}
