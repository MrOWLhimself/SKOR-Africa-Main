/* global Deno */
import { createClientFromRequest } from 'npm:@skor/sdk@0.8.25';

/**
 * Migration: Legacy Tournament -> Competition + Season architecture.
 *
 * This function is intentionally idempotent:
 * - Re-running it will reuse existing Competition, Season, Club, SeasonClub,
 *   SeasonPlayer, CareerStats and PlayerClubRecord rows where possible.
 * - It uses SeasonClub as the canonical season registration table.
 * - It still writes ClubSeasonMembership as a legacy bridge only when available,
 *   so older pages that still read that entity do not break.
 */

const SEASON_STATUS_MAP = {
  draft: 'Draft',
  Draft: 'Draft',
  registration_open: 'Open',
  open: 'Open',
  Open: 'Open',
  ongoing: 'Live',
  live: 'Live',
  Live: 'Live',
  completed: 'Ended',
  Completed: 'Ended',
  ended: 'Ended',
  Ended: 'Ended',
};

const TEAM_STATUS_MAP = {
  Pending: 'pending',
  pending: 'pending',
  Paid: 'approved',
  paid: 'approved',
  Partial: 'approved',
  partial: 'approved',
  Confirmed: 'approved',
  confirmed: 'approved',
  Approved: 'approved',
  approved: 'approved',
  Rejected: 'rejected',
  rejected: 'rejected',
};

const PAYMENT_STATUS_MAP = {
  Pending: 'pending',
  pending: 'pending',
  Partial: 'partial',
  partial: 'partial',
  Paid: 'paid',
  paid: 'paid',
  Confirmed: 'paid',
  confirmed: 'paid',
  Approved: 'paid',
  approved: 'paid',
};

const POSITION_MAP = {
  Goalkeeper: 'Goalkeeper',
  Defender: 'Defender',
  Midfielder: 'Midfielder',
  Forward: 'Forward',
  Guard: 'Other',
  Center: 'Other',
  Other: 'Other',
};

function slugify(value = '') {
  return String(value)
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function yearFromTournament(tournament) {
  const d = tournament.start_date || tournament.created_date || tournament.created_at;
  const y = d ? new Date(d).getFullYear() : new Date().getFullYear();
  return Number.isFinite(y) ? y : new Date().getFullYear();
}

function statusToSeasonStatus(status) {
  return SEASON_STATUS_MAP[status] || 'Draft';
}

function teamStatusToRegistration(status) {
  return TEAM_STATUS_MAP[status] || 'pending';
}

function teamStatusToPayment(status, amountDue = 0, amountPaid = 0) {
  const mapped = PAYMENT_STATUS_MAP[status];
  if (mapped) return mapped;
  if (amountDue > 0 && amountPaid >= amountDue) return 'paid';
  if (amountPaid > 0) return 'partial';
  return 'pending';
}

function safePosition(position) {
  return POSITION_MAP[position] || 'Other';
}

function toKobo(value) {
  const n = Number(value || 0);
  if (!Number.isFinite(n) || n <= 0) return 0;
  // Legacy amount_due/amount_paid were usually naira. New SeasonClub expects kobo.
  // If it already looks like kobo, keep it.
  return n >= 100000 ? Math.round(n) : Math.round(n * 100);
}

function addNums(...values) {
  return values.reduce((sum, v) => sum + (Number(v || 0) || 0), 0);
}

async function first(entity, filter) {
  const rows = await entity.filter(filter);
  return rows?.[0] || null;
}

async function createOrUpdate(entity, existing, payload) {
  if (existing?.id) return entity.update(existing.id, payload);
  return entity.create(payload);
}

async function tryCreate(entity, payload) {
  try {
    return await entity.create(payload);
  } catch (_) {
    return null;
  }
}

async function tryUpdate(entity, id, payload) {
  if (!id) return null;
  try {
    return await entity.update(id, payload);
  } catch (_) {
    return null;
  }
}

async function refreshClubTotals(entities, clubId) {
  const rows = await entities.SeasonClub.filter({ club_id: clubId }).catch(() => []);
  await tryUpdate(entities.Club, clubId, {
    total_seasons: rows.length,
    total_matches: rows.reduce((a, r) => a + addNums(r.matches_played), 0),
    total_wins: rows.reduce((a, r) => a + addNums(r.wins), 0),
    total_draws: rows.reduce((a, r) => a + addNums(r.draws), 0),
    total_losses: rows.reduce((a, r) => a + addNums(r.losses), 0),
    total_goals_scored: rows.reduce((a, r) => a + addNums(r.goals_scored), 0),
    total_goals_conceded: rows.reduce((a, r) => a + addNums(r.goals_conceded), 0),
  });
}

async function refreshPlayerCareerTotals(entities, permanentPlayerId, profileId) {
  const rows = await entities.CareerStats.filter({ player_id: permanentPlayerId }).catch(() => []);
  const totals = {
    career_goals: rows.reduce((a, r) => a + addNums(r.goals), 0),
    career_assists: rows.reduce((a, r) => a + addNums(r.assists), 0),
    career_matches: rows.reduce((a, r) => a + addNums(r.appearances), 0),
    career_appearances: rows.reduce((a, r) => a + addNums(r.appearances), 0),
    career_yellow_cards: rows.reduce((a, r) => a + addNums(r.yellow_cards), 0),
    career_red_cards: rows.reduce((a, r) => a + addNums(r.red_cards), 0),
  };
  await tryUpdate(entities.Player, permanentPlayerId, totals);
  if (profileId) await tryUpdate(entities.PlayerProfile, profileId, totals);
}

async function refreshPlayerClubRecord(entities, profileId, clubId, competitionId) {
  const rows = await entities.CareerStats.filter({
    player_id: profileId,
    competition_id: competitionId,
    club_id: clubId,
  }).catch(() => []);
  // If CareerStats uses permanent Player id but PlayerClubRecord uses profile_id, this may be empty.
  // The migration also creates/updates the row directly, so this is only a secondary normalizer.
  if (!rows.length) return;
  const seasons = [...new Set(rows.map(r => r.season_id).filter(Boolean))];
  const years = rows.map(r => Number(r.season_year || 0)).filter(Boolean);
  const existing = await first(entities.PlayerClubRecord, { profile_id: profileId, club_id: clubId, competition_id: competitionId }).catch(() => null);
  await createOrUpdate(entities.PlayerClubRecord, existing, {
    profile_id: profileId,
    club_id: clubId,
    competition_id: competitionId,
    seasons_played: seasons.length,
    total_matches: rows.reduce((a, r) => a + addNums(r.appearances), 0),
    total_goals: rows.reduce((a, r) => a + addNums(r.goals), 0),
    total_assists: rows.reduce((a, r) => a + addNums(r.assists), 0),
    total_yellow_cards: rows.reduce((a, r) => a + addNums(r.yellow_cards), 0),
    total_red_cards: rows.reduce((a, r) => a + addNums(r.red_cards), 0),
    first_season: existing?.first_season || (years.length ? Math.min(...years) : undefined),
    last_season: years.length ? Math.max(...years) : existing?.last_season,
  });
}

function playerIdentityFilter(playerLike) {
  if (playerLike.player_id) return { id: playerLike.player_id };
  if (playerLike.profile_id) return { profile_id: playerLike.profile_id };
  if (playerLike.player_email) return { player_email: playerLike.player_email };
  return null;
}

async function findOrCreatePermanentPlayer(entities, playerLike, team) {
  let player = null;
  const identity = playerIdentityFilter(playerLike);

  if (identity) {
    player = await first(entities.Player, identity).catch(() => null);
  }

  // Fallback: same display name + old team reference.
  if (!player && playerLike.display_name) {
    const matches = await entities.Player.filter({ display_name: playerLike.display_name }).catch(() => []);
    player = matches.find(p =>
      (playerLike.player_email && p.player_email === playerLike.player_email) ||
      (team?.id && (p.legacy_team_id === team.id || p.team_history?.some?.(h => h.team_id === team.id)))
    ) || matches[0] || null;
  }

  const playerPayload = {
    display_name: playerLike.display_name || playerLike.name || 'Unnamed Player',
    name: playerLike.name || playerLike.display_name || 'Unnamed Player',
    photo_url: playerLike.photo_url || playerLike.photo || null,
    photo: playerLike.photo || playerLike.photo_url || null,
    position: safePosition(playerLike.position),
    player_email: playerLike.player_email || null,
    player_phone: playerLike.player_phone || null,
    profile_id: playerLike.profile_id || player?.profile_id || null,
    legacy_team_id: team?.id || player?.legacy_team_id || null,
    legacy_tournament_id: playerLike.tournament_id || player?.legacy_tournament_id || null,
  };

  if (player) {
    return entities.Player.update(player.id, {
      ...playerPayload,
      team_history: player.team_history || [],
    });
  }

  return entities.Player.create({
    ...playerPayload,
    team_history: [],
    career_goals: 0,
    career_assists: 0,
    career_matches: 0,
    career_appearances: 0,
    career_yellow_cards: 0,
    career_red_cards: 0,
    career_own_goals: 0,
  });
}

async function migratePlayersForTeam({ entities, tournament, competition, season, team, club }) {
  const tournamentPlayers = await entities.TournamentPlayer.filter({
    tournament_id: tournament.id,
    team_id: team.id,
  }).catch(() => []);

  const teamPlayers = await entities.TeamPlayer.filter({ team_id: team.id }).catch(() => []);

  const mergedMap = new Map();
  for (const p of [...teamPlayers, ...tournamentPlayers]) {
    const key = p.player_id || p.profile_id || p.player_email || `${p.display_name || p.name}-${p.jersey_number || ''}`;
    const existing = mergedMap.get(key) || {};
    mergedMap.set(key, { ...existing, ...p });
  }

  let migrated = 0;

  for (const playerLike of mergedMap.values()) {
    const permanentPlayer = await findOrCreatePermanentPlayer(entities, playerLike, team);
    const canonicalProfileId = playerLike.profile_id || permanentPlayer.profile_id || permanentPlayer.id;

    const stats = {
      appearances: addNums(playerLike.appearances, playerLike.matches_played, playerLike.goals || playerLike.assists ? 1 : 0),
      goals: addNums(playerLike.goals),
      assists: addNums(playerLike.assists),
      yellow_cards: addNums(playerLike.yellow_cards),
      red_cards: addNums(playerLike.red_cards),
      own_goals: addNums(playerLike.own_goals),
      clean_sheets: addNums(playerLike.clean_sheets),
    };

    const existingSeasonPlayer = canonicalProfileId
      ? await first(entities.SeasonPlayer, { season_id: season.id, club_id: club.id, profile_id: canonicalProfileId }).catch(() => null)
      : null;

    await createOrUpdate(entities.SeasonPlayer, existingSeasonPlayer, {
      season_id: season.id,
      club_id: club.id,
      profile_id: canonicalProfileId,
      display_name: playerLike.display_name || playerLike.name || permanentPlayer.display_name,
      position: safePosition(playerLike.position || permanentPlayer.position),
      jersey_number: Number(playerLike.jersey_number || 0) || undefined,
      photo_url: playerLike.photo_url || playerLike.photo || permanentPlayer.photo_url || null,
      registered_via: playerLike.registered_via || 'manual',
      matches_played: stats.appearances,
      minutes_played: addNums(playerLike.minutes_played),
      goals: stats.goals,
      assists: stats.assists,
      yellow_cards: stats.yellow_cards,
      red_cards: stats.red_cards,
      clean_sheets: stats.clean_sheets,
    });

    const existingCareerStats = await first(entities.CareerStats, {
      player_id: permanentPlayer.id,
      competition_id: competition.id,
      season_id: season.id,
      club_id: club.id,
    }).catch(() => null);

    await createOrUpdate(entities.CareerStats, existingCareerStats, {
      player_id: permanentPlayer.id,
      competition_id: competition.id,
      season_id: season.id,
      club_id: club.id,
      appearances: stats.appearances,
      goals: stats.goals,
      assists: stats.assists,
      yellow_cards: stats.yellow_cards,
      red_cards: stats.red_cards,
      motm_awards: addNums(playerLike.motm_awards),
      average_rating: Number(playerLike.average_rating || 0) || 0,
    });

    const historyEntry = {
      competition_id: competition.id,
      competition_name: competition.name,
      season_id: season.id,
      season_year: season.year,
      club_id: club.id,
      club_name: club.name,
      team_id: team.id,
      appearances: stats.appearances,
      goals: stats.goals,
      assists: stats.assists,
    };

    const existingHistory = Array.isArray(permanentPlayer.team_history) ? permanentPlayer.team_history : [];
    const filteredHistory = existingHistory.filter(h => !(h.season_id === season.id && h.club_id === club.id));

    await tryUpdate(entities.Player, permanentPlayer.id, {
      team_history: [...filteredHistory, historyEntry],
    });

    if (playerLike.profile_id) {
      await tryUpdate(entities.PlayerProfile, playerLike.profile_id, { current_team: club.name });
    }

    await refreshPlayerCareerTotals(entities, permanentPlayer.id, playerLike.profile_id || permanentPlayer.profile_id || null);

    const existingClubRecord = await first(entities.PlayerClubRecord, {
      profile_id: canonicalProfileId,
      club_id: club.id,
      competition_id: competition.id,
    }).catch(() => null);

    await createOrUpdate(entities.PlayerClubRecord, existingClubRecord, {
      profile_id: canonicalProfileId,
      club_id: club.id,
      competition_id: competition.id,
      seasons_played: Math.max(1, addNums(existingClubRecord?.seasons_played, existingClubRecord ? 0 : 1)),
      total_matches: addNums(existingClubRecord?.total_matches, stats.appearances),
      total_goals: addNums(existingClubRecord?.total_goals, stats.goals),
      total_assists: addNums(existingClubRecord?.total_assists, stats.assists),
      total_yellow_cards: addNums(existingClubRecord?.total_yellow_cards, stats.yellow_cards),
      total_red_cards: addNums(existingClubRecord?.total_red_cards, stats.red_cards),
      first_season: existingClubRecord?.first_season || season.year,
      last_season: season.year,
    });

    migrated++;
  }

  return migrated;
}

async function writeHallOfFame({ entities, competition, season, standings, clubByTeamId }) {
  const sorted = [...standings].sort((a, b) =>
    addNums(b.points) - addNums(a.points) ||
    addNums(b.goal_difference) - addNums(a.goal_difference) ||
    addNums(b.goals_for) - addNums(a.goals_for)
  );

  const championStanding = sorted[0] || null;
  const runnerUpStanding = sorted[1] || null;

  if (championStanding) {
    const championClub = clubByTeamId.get(championStanding.team_id);
    const existing = await first(entities.CompetitionHallOfFame, {
      competition_id: competition.id,
      season_id: season.id,
      record_type: 'season_champion',
    }).catch(() => null);

    await createOrUpdate(entities.CompetitionHallOfFame, existing, {
      competition_id: competition.id,
      season_id: season.id,
      record_type: 'season_champion',
      club_id: championClub?.id || championStanding.team_id,
      value: 1,
      notes: `${championStanding.team_name} — ${season.name}`,
    });

    await tryUpdate(entities.Season, season.id, {
      champion_team_id: championClub?.id || championStanding.team_id,
      champion_team_name: championStanding.team_name,
    });
  }

  if (runnerUpStanding) {
    const runnerClub = clubByTeamId.get(runnerUpStanding.team_id);
    const existing = await first(entities.CompetitionHallOfFame, {
      competition_id: competition.id,
      season_id: season.id,
      record_type: 'runner_up',
    }).catch(() => null);

    await createOrUpdate(entities.CompetitionHallOfFame, existing, {
      competition_id: competition.id,
      season_id: season.id,
      record_type: 'runner_up',
      club_id: runnerClub?.id || runnerUpStanding.team_id,
      value: 1,
      notes: `${runnerUpStanding.team_name} — ${season.name}`,
    });
  }
}

Deno.serve(async (req) => {
  try {
    const skor = createClientFromRequest(req);
    const user = await skor.auth.me();

    if (!user || !['admin', 'super_admin', 'superadmin'].includes(String(user.role || '').toLowerCase())) {
      return Response.json({ error: 'Admin access required' }, { status: 403 });
    }

    const { tournament_id, competition_name, season_name, season_year } = await req.json();

    if (!tournament_id) {
      return Response.json({ error: 'tournament_id is required' }, { status: 400 });
    }

    const entities = skor.asServiceRole.entities;

    const tournament = await first(entities.Tournament, { id: tournament_id });
    if (!tournament) {
      return Response.json({ error: 'Tournament not found' }, { status: 404 });
    }

    const year = Number(season_year || yearFromTournament(tournament));
    const competitionName = competition_name || tournament.competition_name || tournament.name;
    const competitionSlug = slugify(tournament.competition_slug || competitionName || tournament.slug || tournament.id);

    let competition = tournament.competition_id
      ? await first(entities.Competition, { id: tournament.competition_id })
      : await first(entities.Competition, { slug: competitionSlug });
    if (tournament.competition_id && !competition) throw new Error('Linked competition was not found. Repair its ID before migrating.');
    if (!competition) {
      competition = await first(entities.Competition, { name: competitionName, sport: tournament.sport }).catch(() => null);
    }

    if (!competition) {
      competition = await entities.Competition.create({
        name: competitionName,
        slug: competitionSlug,
        description: tournament.description || '',
        sport: tournament.sport || 'Football',
        logo_url: tournament.logo_url || tournament.banner_url || null,
        banner_url: tournament.banner_url || null,
        accent_color: tournament.accent_color || '#BFFE00',
        is_public: tournament.is_public !== false,
        founded_year: year,
        total_seasons: 0,
      });
    } else {
      competition = await entities.Competition.update(competition.id, {
        description: competition.description || tournament.description || '',
        logo_url: competition.logo_url || tournament.logo_url || tournament.banner_url || null,
        banner_url: competition.banner_url || tournament.banner_url || null,
        founded_year: competition.founded_year || year,
      });
    }

    let season = tournament.season_id
      ? await first(entities.Season, { id: tournament.season_id })
      : await first(entities.Season, { tournament_id: tournament.id });
    if (tournament.season_id && !season) throw new Error('Linked season was not found. Repair its ID before migrating.');
    if (season && (season.competition_id !== competition.id || (season.tournament_id && season.tournament_id !== tournament.id))) {
      throw new Error('Season belongs to another competition or tournament. Refusing to overwrite its links.');
    }
    // A competition can have several editions in the same year. Never match by year alone.

    const seasonPayload = {
      competition_id: competition.id,
      tournament_id: tournament.id,
      year,
      name: season_name || `Season ${year}`,
      status: statusToSeasonStatus(tournament.status),
      tournament_type: tournament.tournament_type,
      start_date: tournament.start_date,
      end_date: tournament.end_date,
      registration_fee: Number(tournament.registration_fee || 0) || 0,
      allow_part_payment: tournament.allow_part_payment || false,
      minimum_deposit_percent: Number(tournament.minimum_deposit_percent || 100) || 100,
      max_teams: Number(tournament.max_teams || 16) || 16,
      victory_points: Number(tournament.victory_points || 3) || 3,
      draw_points: Number(tournament.draw_points || 1) || 1,
      defeat_points: Number(tournament.defeat_points || 0) || 0,
    };

    season = await createOrUpdate(entities.Season, season, seasonPayload);

    const teams = await entities.Team.filter({ tournament_id: tournament.id }).catch(() => []);
    const standings = await entities.Standing.filter({ tournament_id: tournament.id }).catch(() => []);
    const standingByTeamId = new Map(standings.map(s => [s.team_id, s]));
    const clubByTeamId = new Map();

    let clubsMigrated = 0;
    let playersMigrated = 0;

    for (const team of teams) {
      let club = await first(entities.Club, { name: team.name }).catch(() => null);
      if (!club) {
        club = await entities.Club.create({
          name: team.name,
          logo_url: team.logo_url || null,
          city: team.city || team.location_city || null,
          state: team.state || team.location_state || null,
          description: team.description || '',
          is_public: true,
          total_seasons: 0,
          total_matches: 0,
          total_wins: 0,
          total_draws: 0,
          total_losses: 0,
          total_goals_scored: 0,
          total_goals_conceded: 0,
          total_trophies: 0,
        });
      } else {
        club = await entities.Club.update(club.id, {
          logo_url: club.logo_url || team.logo_url || null,
          city: club.city || team.city || team.location_city || null,
          state: club.state || team.state || team.location_state || null,
        });
      }

      clubByTeamId.set(team.id, club);
      const standing = standingByTeamId.get(team.id) || {};
      const amountDueKobo = toKobo(team.amount_due_kobo ?? team.amount_due);
      const amountPaidKobo = toKobo(team.amount_paid_kobo ?? team.amount_paid);

      let seasonClub = await first(entities.SeasonClub, {
        season_id: season.id,
        club_id: club.id,
      }).catch(() => null);

      seasonClub = await createOrUpdate(entities.SeasonClub, seasonClub, {
        club_id: club.id,
        season_id: season.id,
        competition_id: competition.id,
        season_manager_id: team.manager_user_id || null,
        season_manager_email: team.manager_email || team.payer_email || null,
        season_coach_name: team.captain_name || null,
        registration_status: teamStatusToRegistration(team.registration_status),
        player_registration_open: team.player_registration_lock === 'open',
        player_registration_closes_at: team.player_reg_reopen_until || null,
        payment_status: teamStatusToPayment(team.registration_status || team.payment_status, amountDueKobo, amountPaidKobo),
        amount_due_kobo: amountDueKobo,
        amount_paid_kobo: amountPaidKobo,
        matches_played: Number(standing.played || 0) || 0,
        wins: Number(standing.won || 0) || 0,
        draws: Number(standing.drawn || 0) || 0,
        losses: Number(standing.lost || 0) || 0,
        goals_scored: Number(standing.goals_for || 0) || 0,
        goals_conceded: Number(standing.goals_against || 0) || 0,
        points: Number(standing.points || 0) || 0,
      });

      // Legacy bridge: keep old pages that still read ClubSeasonMembership alive.
      const membership = await first(entities.ClubSeasonMembership, {
        season_id: season.id,
        club_id: club.id,
      }).catch(() => null);
      if (!membership) {
        await tryCreate(entities.ClubSeasonMembership, {
          club_id: club.id,
          season_id: season.id,
          competition_id: competition.id,
          status: team.registration_status || 'Pending',
          amount_due: Number(team.amount_due || 0) || 0,
          amount_paid: Number(team.amount_paid || 0) || 0,
          paystack_reference: team.paystack_reference || null,
          captain_name: team.captain_name || null,
          captain_whatsapp: team.captain_whatsapp || null,
          payer_email: team.payer_email || null,
        });
      }

      await refreshClubTotals(entities, club.id);

      playersMigrated += await migratePlayersForTeam({
        entities,
        tournament,
        competition,
        season,
        team,
        club,
      });

      clubsMigrated++;
    }

    await writeHallOfFame({ entities, competition, season, standings, clubByTeamId }).catch(() => null);

    const seasonsForCompetition = await entities.Season.filter({ competition_id: competition.id }).catch(() => []);
    await entities.Competition.update(competition.id, {
      current_season_id: competition.current_season_id || season.id,
      total_seasons: seasonsForCompetition.length || 1,
    });

    await entities.Tournament.update(tournament.id, {
      is_migrated: true,
      competition_id: competition.id,
      season_id: season.id,
      legacy_migration_completed_at: new Date().toISOString(),
    });

    return Response.json({
      success: true,
      message: 'Tournament migrated into Competition + Season architecture',
      competition_id: competition.id,
      season_id: season.id,
      clubs_migrated: clubsMigrated,
      players_migrated: playersMigrated,
      standings_migrated: standings.length,
    });
  } catch (error) {
    return Response.json({ error: error.message, stack: error.stack }, { status: 500 });
  }
});
