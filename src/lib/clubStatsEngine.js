/**
 * clubStatsEngine.js
 * Utilities for club stats, history aggregation and data helpers.
 * Used by ClubSite.jsx and AdminClubDataRepair.jsx
 *
 * Call signatures match how ClubSite and AdminClubDataRepair actually call these functions.
 */

// ─── General helpers ──────────────────────────────────────────────────────────

export function slugify(v = "") {
  return String(v).toLowerCase().trim()
    .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
}

export function normalizeClubName(name = "") {
  return String(name)
    .toLowerCase()
    .replace(/\b(fc|sc|cf|afc|united|city|town|rovers|athletic|sports|club|football|f\.c|f\.c\.)\b/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

export function clubMatchHasPublishedResult(match = {}) {
  if (!["completed", "finished", "full time", "full_time", "ended", "ft"].includes(String(match.status || "").toLowerCase())) return false;
  if (match.home_score == null || match.away_score == null || match.home_score === '' || match.away_score === '') return false;
  if (!Number.isFinite(Number(match.home_score)) || !Number.isFinite(Number(match.away_score))) return false;
  return !match.waug_event_id || (match.games_result_status === 'official' && !!match.games_result_published_at);
}

/**
 * Safe entity list — handles both:
 *   safeEntityList(skor.entities.Club, "-created_date", 2000)
 *   safeEntityList(skor.entities.Club.list("-created_date", 2000))
 */
export async function safeEntityList(entityOrPromise, sortOrFallback, limit) {
  try {
    // Called as safeEntityList(entity, sort, limit) — need to call .list()
    if (entityOrPromise && typeof entityOrPromise === "object" && typeof entityOrPromise.list === "function") {
      const sort = typeof sortOrFallback === "string" ? sortOrFallback : "-created_date";
      const lim = typeof limit === "number" ? limit : 1000;
      return await entityOrPromise.list(sort, lim);
    }
    // Called as safeEntityList(promise, fallback)
    if (entityOrPromise && typeof entityOrPromise.then === "function") {
      return await entityOrPromise;
    }
    return Array.isArray(sortOrFallback) ? sortOrFallback : [];
  } catch {
    return Array.isArray(sortOrFallback) ? sortOrFallback : [];
  }
}

/**
 * Safe entity filter — handles both:
 *   safeEntityFilter(skor.entities.TeamPlayer, { club_id }, "jersey_number", 500)
 *   safeEntityFilter(skor.entities.TeamPlayer.filter({...}))
 */
export async function safeEntityFilter(entityOrPromise, filterObj, sort, limit) {
  try {
    if (entityOrPromise && typeof entityOrPromise === "object" && typeof entityOrPromise.filter === "function") {
      return await entityOrPromise.filter(filterObj || {}, sort || "", limit || 1000);
    }
    if (entityOrPromise && typeof entityOrPromise.then === "function") {
      return await entityOrPromise;
    }
    return [];
  } catch {
    return [];
  }
}

// ─── Club registration helpers ────────────────────────────────────────────────

/**
 * Build team registrations for a club.
 * Accepts: { club, teams, teamRegistrations }  OR  (teams, standings, players)
 */
export function buildClubTeamRegistrations(arg1, standings = [], players = []) {
  // Object call: { club, teams, teamRegistrations }
  if (arg1 && typeof arg1 === "object" && !Array.isArray(arg1) && arg1.club) {
    const { club, teams = [], teamRegistrations = [] } = arg1;

    // Find teams linked to this club via club_id or via TeamRegistration records
    const regTeamIds = new Set(
      teamRegistrations.filter(r => r.club_id === club.id).map(r => r.team_id)
    );

    return teams.filter(t =>
      t.club_id === club.id || regTeamIds.has(t.id)
    );
  }

  // Array call: buildClubTeamRegistrations(teams, standings, players)
  const teams = Array.isArray(arg1) ? arg1 : [];
  const standingMap = {};
  standings.forEach(s => { standingMap[s.team_id] = s; });

  const playersByTeam = {};
  players.forEach(p => {
    if (!playersByTeam[p.team_id]) playersByTeam[p.team_id] = [];
    playersByTeam[p.team_id].push(p);
  });

  return teams.map(team => {
    const standing = standingMap[team.id] || {};
    const teamPlayers = playersByTeam[team.id] || [];
    return {
      ...team,
      standing,
      playerCount: teamPlayers.length,
      goals: teamPlayers.reduce((s, p) => s + (Number(p.goals) || 0), 0),
      assists: teamPlayers.reduce((s, p) => s + (Number(p.assists) || 0), 0),
      played: Number(standing.played) || 0,
      won: Number(standing.won) || 0,
      drawn: Number(standing.drawn) || 0,
      lost: Number(standing.lost) || 0,
      points: Number(standing.points) || 0,
      goals_for: Number(standing.goals_for) || 0,
      goals_against: Number(standing.goals_against) || 0,
      goal_difference: Number(standing.goal_difference) || 0,
    };
  });
}

/**
 * Aggregate full club history.
 * Accepts: { club, teams, standings, matches, tournaments, teamRegistrations, seasonClubs, memberships }
 * Returns: { rows, totals, relatedMatches }
 */
export function aggregateClubHistory(arg) {
  // Object call from ClubSite
  if (arg && typeof arg === "object" && !Array.isArray(arg)) {
    const {
      club,
      teams = [],
      standings = [],
      matches = [],
      tournaments = [],
      teamRegistrations = [],
    } = arg;

    // Phase 2: history is ID-backed only. Do not infer participation by similar names.
    const teamById = {};
    teams.forEach(t => { if (t?.id) teamById[t.id] = t; });

    const tournamentMap = {};
    tournaments.forEach(t => { if (t?.id) tournamentMap[t.id] = t; });

    // Standing rows can be stored against either team_id or tournament team + season.
    const standingMap = {};
    standings.forEach(s => {
      if (!s?.team_id) return;
      const key = `${s.team_id}:${s.tournament_id || s.season_id || ""}`;
      standingMap[key] = s;
      if (!standingMap[s.team_id]) standingMap[s.team_id] = s;
    });

    const relevantRegs = teamRegistrations.filter(r => {
      return r.club_id === club?.id || (r.team_id && teamById[r.team_id]);
    });

    const rowSource = [];
    const seen = new Set();

    relevantRegs.forEach(reg => {
      const team = teamById[reg.team_id] || {
        id: reg.team_id || `reg-${reg.id}`,
        name: reg.team_name || reg.display_name || club?.name,
        club_id: reg.club_id || club?.id,
        tournament_id: reg.tournament_id,
        competition_id: reg.competition_id,
        season_id: reg.season_id,
        registration_status: reg.registration_status,
      };
      const tournamentKey = reg.tournament_id || team.tournament_id || "";
      const seasonKey = reg.season_id || team.season_id || "";
      const key = tournamentKey
        ? `${team.id || ""}:tournament:${tournamentKey}`
        : `${team.id || ""}:season:${seasonKey}`;
      if (seen.has(key)) return;
      seen.add(key);
      rowSource.push({ team, reg });
    });

    teams.forEach(team => {
      const tournamentKey = team.tournament_id || "";
      const seasonKey = team.season_id || "";
      const key = tournamentKey
        ? `${team.id || ""}:tournament:${tournamentKey}`
        : `${team.id || ""}:season:${seasonKey}`;
      if (seen.has(key)) return;
      seen.add(key);
      rowSource.push({ team, reg: null });
    });

    const rows = rowSource.map(({ team, reg }) => {
      const standing = standingMap[`${team.id}:${reg?.tournament_id || team.tournament_id || reg?.season_id || team.season_id || ""}`] || standingMap[team.id] || {};
      const tournament = tournamentMap[reg?.tournament_id || team.tournament_id] || {};
      const tournamentId = reg?.tournament_id || team.tournament_id;
      const completedMatches = matches.filter(match =>
        match.tournament_id === tournamentId &&
        clubMatchHasPublishedResult(match) &&
        (match.home_team_id === team.id || match.away_team_id === team.id)
      );
      const matchStats = completedMatches.reduce((stats, match) => {
        const isHome = match.home_team_id === team.id;
        const scored = Number(isHome ? match.home_score : match.away_score) || 0;
        const conceded = Number(isHome ? match.away_score : match.home_score) || 0;
        stats.played += 1;
        stats.gf += scored;
        stats.ga += conceded;
        if (scored > conceded) stats.won += 1;
        else if (scored < conceded) stats.lost += 1;
        else if (match.went_to_pens && Number(match.home_score_pens) !== Number(match.away_score_pens)) {
          const teamPens = Number(isHome ? match.home_score_pens : match.away_score_pens) || 0;
          const opponentPens = Number(isHome ? match.away_score_pens : match.home_score_pens) || 0;
          if (teamPens > opponentPens) stats.won += 1;
          else stats.lost += 1;
        } else stats.drawn += 1;
        return stats;
      }, { played: 0, won: 0, drawn: 0, lost: 0, gf: 0, ga: 0 });

      const standingPlayed = Number(standing.played ?? reg?.matches_played ?? team.matches_played ?? 0) || 0;
      const useMatchStats = matchStats.played > 0 && matchStats.played >= standingPlayed;
      const played = useMatchStats ? matchStats.played : standingPlayed;
      const won = useMatchStats ? matchStats.won : (Number(standing.won ?? reg?.wins ?? team.wins ?? 0) || 0);
      const drawn = useMatchStats ? matchStats.drawn : (Number(standing.drawn ?? reg?.draws ?? team.draws ?? 0) || 0);
      const lost = useMatchStats ? matchStats.lost : (Number(standing.lost ?? reg?.losses ?? team.losses ?? 0) || 0);
      const gf = useMatchStats ? matchStats.gf : (Number(standing.goals_for ?? reg?.goals_scored ?? team.goals_scored ?? 0) || 0);
      const ga = useMatchStats ? matchStats.ga : (Number(standing.goals_against ?? reg?.goals_conceded ?? team.goals_conceded ?? 0) || 0);
      const points = useMatchStats
        ? won * (Number(tournament.victory_points) || 3) + drawn * (Number(tournament.draw_points) || 1) + lost * (Number(tournament.defeat_points) || 0)
        : (Number(standing.points ?? reg?.points ?? team.points ?? 0) || 0);
      const rawDate = tournament.start_date || tournament.created_date || reg?.created_date || team.created_date;
      const normalizeTeamName = (value) => String(value || "")
        .toLowerCase()
        .replace(/&/g, "and")
        .replace(/\b(department|dept|football club|fc|team)\b/g, "")
        .replace(/[^a-z0-9]+/g, " " )
        .trim()
        .replace(/\s+/g, " " );
      const teamNames = new Set([team.name, reg?.team_name, club?.name].map(normalizeTeamName).filter(Boolean));
      const nameMatches = (value) => teamNames.has(normalizeTeamName(value));
      const champion =
        tournament.champion_team_id === team.id ||
        tournament.winner_team_id === team.id ||
        nameMatches(tournament.champion_team_name) ||
        nameMatches(tournament.winner_team_name);
      const runnerUp = !champion && (
        tournament.runner_up_team_id === team.id ||
        nameMatches(tournament.runner_up_team_name)
      );
      const thirdPlace = !champion && !runnerUp && (
        tournament.third_place_team_id === team.id ||
        nameMatches(tournament.third_place_team_name)
      );
      const result = champion ? "Champion" : runnerUp ? "Runner-up" : thirdPlace ? "Third Place" : null;
      return {
        id: reg?.id || team.id,
        team_id: team.id,
        club_id: team.club_id || reg?.club_id || club?.id,
        name: tournament.name || reg?.tournament_name || reg?.competition_name || team.tournament_name || team.name || "Tournament",
        status: tournament.status || reg?.registration_status || team.registration_status || "Registered",
        year: reg?.season_year || team.season_year || (rawDate ? new Date(rawDate).getFullYear() : null),
        played,
        won,
        drawn,
        lost,
        goals_for: gf,
        goals_against: ga,
        goal_difference: Number(standing.goal_difference ?? (gf - ga)) || 0,
        points,
        matches: played,
        position: standing.position || reg?.position || null,
        result,
        is_champion: champion || reg?.is_champion === true,
        is_runner_up: runnerUp,
        is_third_place: thirdPlace,
      };
    }).sort((a, b) => (b.year || 0) - (a.year || 0));

    const totals = rows.reduce((acc, r) => ({
      seasons: acc.seasons + 1,
      matches: acc.matches + r.played,
      wins: acc.wins + r.won,
      draws: acc.draws + r.drawn,
      losses: acc.losses + r.lost,
      goals_for: acc.goals_for + r.goals_for,
      goals_against: acc.goals_against + r.goals_against,
      points: acc.points + r.points,
      trophies: acc.trophies + (r.is_champion ? 1 : 0),
    }), { seasons: 0, matches: 0, wins: 0, draws: 0, losses: 0, goals_for: 0, goals_against: 0, points: 0, trophies: 0 });

    const teamIds = new Set(rows.map(r => r.team_id).filter(Boolean));
    teams.forEach(t => t?.id && teamIds.add(t.id));
    relevantRegs.forEach(r => r?.team_id && teamIds.add(r.team_id));

    const relatedMatches = matches.filter(m => {
      return teamIds.has(m.home_team_id) || teamIds.has(m.away_team_id);
    });

    return { rows, totals, relatedMatches };
  }

  // Fallback — array call
  return { rows: [], totals: {}, relatedMatches: [] };
}

// ─── Additional exports ───────────────────────────────────────────────────────

export function computeClubCareerTotals(history = []) {
  const rows = Array.isArray(history) ? history : (history.rows || []);
  return rows.reduce((t, s) => ({
    seasons: t.seasons + 1,
    played: t.played + (s.played || 0),
    won: t.won + (s.won || 0),
    drawn: t.drawn + (s.drawn || 0),
    lost: t.lost + (s.lost || 0),
    goals_for: t.goals_for + (s.goals_for || 0),
    goals_against: t.goals_against + (s.goals_against || 0),
    points: t.points + (s.points || 0),
    trophies: t.trophies + (s.is_champion ? 1 : 0),
  }), { seasons: 0, played: 0, won: 0, drawn: 0, lost: 0, goals_for: 0, goals_against: 0, points: 0, trophies: 0 });
}

export function getClubTopScorers(players = [], limit = 10) {
  return [...players]
    .filter(p => (Number(p.goals) || 0) > 0)
    .sort((a, b) => (Number(b.goals) || 0) - (Number(a.goals) || 0))
    .slice(0, limit);
}

export function getClubWinRate(totals = {}) {
  const played = totals.played || totals.matches || 0;
  if (!played) return 0;
  return Math.round(((totals.won || totals.wins || 0) / played) * 100);
}

export default {
  slugify, normalizeClubName,
  safeEntityList, safeEntityFilter,
  buildClubTeamRegistrations, aggregateClubHistory,
  computeClubCareerTotals, getClubTopScorers, getClubWinRate,
};
