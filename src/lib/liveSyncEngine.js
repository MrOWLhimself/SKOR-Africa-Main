import { skor } from '@/api/skorClient';
import { awardFanAction } from '@/lib/fanCommercialV50';

const n = (value, fallback = 0) => {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
};

const safe = async (work, fallback = null) => {
  try { return await work; } catch (error) { console.warn('[liveSyncEngine]', error?.message || error); return fallback; }
};

const lower = (value) => String(value || '').toLowerCase();

export function isGoalEvent(type) {
  const t = lower(type);
  return ['goal','penalty_goal','own_goal'].includes(t);
}

export function isAssistEvent(type) {
  const t = lower(type);
  return t === 'assist' || t.includes('assist');
}

function pointsForPrediction(prediction, match) {
  const psHome = n(prediction.predicted_home_score ?? prediction.home_score);
  const psAway = n(prediction.predicted_away_score ?? prediction.away_score);
  const mHome = n(match.home_score);
  const mAway = n(match.away_score);
  if (psHome === mHome && psAway === mAway) return 5;
  const predResult = Math.sign(psHome - psAway);
  const actualResult = Math.sign(mHome - mAway);
  return predResult === actualResult ? 2 : 0;
}

async function upsertEntity(entity, filters, payload) {
  if (!entity?.filter || !entity?.create) return null;
  const existing = await safe(entity.filter(filters), []);
  const row = Array.isArray(existing) ? existing[0] : null;
  if (row?.id && entity.update) {
    return safe(entity.update(row.id, { ...row, ...payload }), row);
  }
  return safe(entity.create({ ...filters, ...payload }), null);
}

function safeString(value, fallback = "") {
  if (value === null || value === undefined || value === "") return fallback;
  return String(value);
}

function resolveSeasonId({ event, current }) {
  return safeString(
    event?.season_id ||
    event?.competition_id ||
    event?.tournament_id ||
    current?.season_id,
    "default-season"
  );
}

async function updatePlayerStatsFromEvent(event) {
  try {
    const profileId = safeString(event.profile_id);
    const playerId = safeString(event.player_id);
    const matchId = safeString(event.match_id);
    const identityKey = profileId || playerId || safeString(event.player_name) || safeString(event.scorer_name);

    if (!identityKey || !matchId) {
      console.warn('[liveSyncEngine] updatePlayerStatsFromEvent: missing player identity or match_id, skipping');
      return null;
    }
    if (!skor.entities.PlayerStats) return null;

    const filters = profileId
      ? { profile_id: profileId }
      : playerId
        ? { player_id: playerId }
        : { player_name: event.player_name || event.scorer_name };

    const existing = await safe(skor.entities.PlayerStats.filter(filters), []);
    const current = Array.isArray(existing) ? existing[0] : null;
    const type = lower(event.event_type || event.type);

    const tournamentId = safeString(event.tournament_id) || safeString(current?.tournament_id);
    const competitionId = safeString(event.competition_id) || safeString(current?.competition_id);
    const seasonId = resolveSeasonId({ event, current });

    const payload = {
      player_id: safeString(playerId || safeString(current?.player_id)),
      profile_id: safeString(profileId || safeString(current?.profile_id)) || undefined,
      player_name: event.player_name || event.scorer_name || current?.player_name || current?.full_name || 'Unknown Player',
      full_name: event.player_name || event.scorer_name || current?.full_name || current?.player_name || 'Unknown Player',
      team_id: safeString(event.team_id) || safeString(current?.team_id) || undefined,
      team_name: event.team_name || current?.team_name || undefined,
      match_id: matchId,
      competition_id: competitionId || tournamentId || undefined,
      tournament_id: tournamentId || competitionId || undefined,
      season_id: safeString(seasonId, "default-season"),
      appearances: Math.max(1, n(current?.appearances, 0)),
      goals: n(current?.goals, 0) + (isGoalEvent(type) && type !== 'own_goal' ? 1 : 0),
      assists: n(current?.assists, 0) + (isAssistEvent(type) ? 1 : 0),
      yellow_cards: n(current?.yellow_cards, 0) + (type.includes('yellow') || type === 'second_yellow_red' ? 1 : 0),
      red_cards: n(current?.red_cards, 0) + (type.includes('red') || type === 'second_yellow_red' ? 1 : 0),
      mvp_awards: n(current?.mvp_awards, 0) + (type.includes('mvp') || type.includes('motm') ? 1 : 0),
      live_updated_at: new Date().toISOString(),
    };

    Object.keys(payload).forEach((key) => {
      if (payload[key] === undefined || payload[key] === null) {
        delete payload[key];
      }
    });
    payload.season_id = safeString(payload.season_id, "default-season");

    if (current?.id && skor.entities.PlayerStats.update) {
      return safe(skor.entities.PlayerStats.update(current.id, payload), current);
    }
    return safe(skor.entities.PlayerStats.create(payload), null);
  } catch (err) {
    console.warn('[liveSyncEngine] updatePlayerStatsFromEvent skipped:', err?.message || err);
    return null;
  }
}


async function updateFanPredictions(match) {
  if (!skor.entities.FanPrediction?.filter || !['completed', 'complete', 'finished', 'full time'].includes(String(match.status || '').toLowerCase())) return [];
  const predictions = await safe(skor.entities.FanPrediction.filter({ match_id: match.id }), []);
  const updates = [];
  for (const prediction of predictions || []) {
    if (prediction.is_settled) continue;
    const points = pointsForPrediction(prediction, match);
    const actualOutcome = n(match.home_score) > n(match.away_score) ? 'home' : n(match.away_score) > n(match.home_score) ? 'away' : 'draw';
    const updated = await safe(skor.entities.FanPrediction.update(prediction.id, {
      is_settled: true,
      actual_outcome: actualOutcome,
      points_awarded: points,
    }), prediction);
    updates.push(updated);

    if (points > 0 && skor.entities.FanProfile?.filter) {
      const fp = await safe(skor.entities.FanProfile.filter({ user_id: prediction.user_id }), []);
      const profile = Array.isArray(fp) ? fp[0] : null;
      if (profile?.id && skor.entities.FanProfile.update) {
        await safe(skor.entities.FanProfile.update(profile.id, {
          points: n(profile.points) + points,
          predictions_won: n(profile.predictions_won) + 1,
          supporter_level: n(profile.points) + points >= 100 ? 'Legend' : n(profile.points) + points >= 40 ? 'Ultra' : 'Fan',
        }), null);
      }
    }
  }
  return updates;
}

export async function recordLiveMatchEvent(eventPayload = {}, context = {}) {
  const mutationId = eventPayload.mutation_id || eventPayload.idempotency_key || crypto.randomUUID();
  const payload = {
    ...eventPayload,
    mutation_id: mutationId,
    idempotency_key: mutationId,
    status: eventPayload.status || 'approved',
    created_at: eventPayload.created_at || new Date().toISOString(),
  };

  try {
    const { data, error } = await skor.supabase.rpc('core_record_match_event_v1', {
      p_match_id: payload.match_id,
      p_team_id: payload.team_id || null,
      p_tournament_player_id: payload.tournament_player_id || payload.player_id || null,
      p_player_name: payload.player_name || null,
      p_related_tournament_player_id: payload.related_tournament_player_id || payload.related_player_id || null,
      p_related_player_name: payload.related_player_name || null,
      p_event_type: payload.event_type,
      p_minute: Number(payload.minute || 0),
      p_second: Number(payload.event_second || 0),
      p_metadata: { ...(payload.metadata || {}), client_source: 'SIMPLE_MATCH_CENTRE' },
      p_mutation_id: mutationId,
    });
    if (error) throw error;
    const event = data?.event || data;
    // Sponsor numbers are measured on screen (sponsorTracking.js), not generated from match events.
    return event;
  } catch (error) {
    if (typeof window === 'undefined' || navigator.onLine) throw error;
    const key = 'skor-match-event-outbox-v2';
    const queue = JSON.parse(localStorage.getItem(key) || '[]');
    if (!queue.some(item => item.mutation_id === mutationId || item.idempotency_key === mutationId)) queue.push(payload);
    localStorage.setItem(key, JSON.stringify(queue));
    return { ...payload, _queued: true };
  }
}

export async function flushMatchEventOutbox() {
  if (typeof window === 'undefined' || !navigator.onLine) return { sent: 0, remaining: 0 };
  const key = 'skor-match-event-outbox-v2';
  const queue = JSON.parse(localStorage.getItem(key) || '[]');
  const remaining = [];
  let sent = 0;
  for (const payload of queue) {
    try {
      const { error } = await skor.supabase.rpc('core_record_match_event_v1', {
        p_match_id: payload.match_id,
        p_team_id: payload.team_id || null,
        p_tournament_player_id: payload.tournament_player_id || payload.player_id || null,
        p_player_name: payload.player_name || null,
        p_related_tournament_player_id: payload.related_tournament_player_id || payload.related_player_id || null,
        p_related_player_name: payload.related_player_name || null,
        p_event_type: payload.event_type,
        p_minute: Number(payload.minute || 0),
        p_second: Number(payload.event_second || 0),
        p_metadata: { ...(payload.metadata || {}), client_source: 'SIMPLE_MATCH_CENTRE_OFFLINE_SYNC' },
        p_mutation_id: payload.mutation_id || payload.idempotency_key,
      });
      if (error) throw error;
      sent += 1;
    } catch {
      remaining.push(payload);
    }
  }
  localStorage.setItem(key, JSON.stringify(remaining));
  return { sent, remaining: remaining.length };
}

export async function syncCompletedMatch(match = {}) {
  await updateFanPredictions(match);
  return match;
}

export async function trackFanAction({ user, target_type, target_id, reaction_type = 'like', points = 1, extra = {} }) {
  if (!user || !target_id || !skor.entities.FanReaction?.create) return null;
  const reaction = await safe(skor.entities.FanReaction.create({
    user_id: user.id || user.email || 'guest',
    user_name: user.full_name || user.email || 'Skor Fan',
    target_type,
    target_id,
    reaction_type,
    points_awarded: points,
    ...extra,
  }), null);

  if (user?.id) {
    await safe(awardFanAction({ target_type, target_id, reaction_type, points, club_id: extra?.club_id || (target_type === 'club' ? target_id : null), tournament_id: extra?.tournament_id || null }), null);
  }

  if (skor.entities.FanProfile?.filter) {
    const rows = await safe(skor.entities.FanProfile.filter({ user_id: user.id || user.email }), []);
    const profile = Array.isArray(rows) ? rows[0] : null;
    const payload = {
      user_id: user.id || user.email,
      display_name: user.full_name || user.email || 'Skor Fan',
      points: n(profile?.points) + points,
      comments_count: n(profile?.comments_count) + (target_type === 'comment' ? 1 : 0),
      supporter_level: n(profile?.points) + points >= 100 ? 'Legend' : n(profile?.points) + points >= 40 ? 'Ultra' : 'Fan',
    };
    if (profile?.id && skor.entities.FanProfile.update) await safe(skor.entities.FanProfile.update(profile.id, payload), null);
    else if (skor.entities.FanProfile.create) await safe(skor.entities.FanProfile.create(payload), null);
  }

  return reaction;
}

export async function followClub({ user, club }) {
  if (!user || !club?.id || !skor.entities.ClubFollower) return null;
  const userId = user.id || user.email;
  const existing = await safe(skor.entities.ClubFollower.filter({ user_id: userId, club_id: club.id }), []);
  const already = Array.isArray(existing) ? existing[0] : null;
  if (already?.id) return already;
  const follower = await safe(skor.entities.ClubFollower.create({
    user_id: userId,
    user_name: user.full_name || user.email || 'Skor Fan',
    club_id: club.id,
    club_name: club.name,
    follower_type: 'supporter',
    points: 5,
  }), null);
  await trackFanAction({ user, target_type: 'club', target_id: club.id, reaction_type: 'follow', points: 5 });
  return follower;
}

export async function followPlayer({ user, player }) {
  if (!user || !player?.id || !skor.entities.PlayerFollower) return null;
  const userId = user.id || user.email;
  const existing = await safe(skor.entities.PlayerFollower.filter({ user_id: userId, player_id: player.id }), []);
  const already = Array.isArray(existing) ? existing[0] : null;
  if (already?.id) return already;
  const follower = await safe(skor.entities.PlayerFollower.create({
    user_id: userId,
    user_name: user.full_name || user.email || 'Skor Fan',
    player_id: player.id,
    player_name: player.full_name || player.name || player.player_name,
    points: 5,
  }), null);
  await trackFanAction({ user, target_type: 'player', target_id: player.id, reaction_type: 'follow', points: 5 });
  return follower;
}
