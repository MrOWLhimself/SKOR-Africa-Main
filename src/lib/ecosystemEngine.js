// Phase 7 — Rankings + Scout + Sponsor Ecosystem utilities
// Pure browser-safe helpers. No entity writes here; pages decide what to persist.

const n = (value) => Number(value || 0) || 0;
const lower = (value) => String(value || '').trim().toLowerCase();

export function playerDisplayName(player = {}) {
  return player.full_name || player.display_name || player.name || player.player_name || 'Unnamed Player';
}

export function playerTeamName(player = {}) {
  return player.club_name || player.team_name || player.current_team || player.school || '';
}

export function calculatePlayerRankingScore(player = {}) {
  const goals = n(player.goals || player.career_goals);
  const assists = n(player.assists || player.career_assists);
  const appearances = n(player.appearances || player.career_appearances || player.career_matches || player.matches_played);
  const motm = n(player.mvp_awards || player.motm_awards || player.man_of_match_awards);
  const cleanSheets = n(player.clean_sheets || player.career_clean_sheets);
  const yellow = n(player.yellow_cards || player.career_yellow_cards);
  const red = n(player.red_cards || player.career_red_cards);

  return Math.max(0, Math.round(
    goals * 7 +
    assists * 5 +
    appearances * 2 +
    motm * 10 +
    cleanSheets * 4 -
    yellow * 1 -
    red * 3
  ));
}

export function calculateScoutPotentialScore(player = {}, noteCount = 0) {
  const base = calculatePlayerRankingScore(player);
  const appearances = n(player.appearances || player.career_appearances || player.career_matches);
  const goals = n(player.goals || player.career_goals);
  const assists = n(player.assists || player.career_assists);
  const position = lower(player.position);
  const positionBoost = position.includes('goal') ? n(player.clean_sheets) * 5 : goals * 3 + assists * 2;
  const verificationBoost = player.verification_status === 'verified' || player.verified ? 12 : 0;
  const scoutAttention = n(noteCount) * 6;
  return Math.max(0, Math.round(base + positionBoost + verificationBoost + scoutAttention + Math.min(appearances, 20)));
}

export function buildScoutWatchlist(players = [], notes = [], limit = 25) {
  const noteMap = new Map();
  notes.forEach((note) => {
    const key = note.player_id || note.profile_id || lower(note.player_name);
    if (!key) return;
    const current = noteMap.get(key) || { count: 0, ratingTotal: 0 };
    current.count += 1;
    current.ratingTotal += n(note.rating);
    noteMap.set(key, current);
  });

  return players
    .map((player) => {
      const key = player.id || player.profile_id || lower(playerDisplayName(player));
      const noteData = noteMap.get(key) || noteMap.get(lower(playerDisplayName(player))) || { count: 0, ratingTotal: 0 };
      const scout_score = calculateScoutPotentialScore(player, noteData.count);
      const avg_rating = noteData.count ? Number((noteData.ratingTotal / noteData.count).toFixed(1)) : 0;
      return { ...player, scout_score, scout_note_count: noteData.count, avg_scout_rating: avg_rating };
    })
    .sort((a, b) => b.scout_score - a.scout_score)
    .slice(0, limit);
}

export function exportRowsCsv(filename, rows = [], columns = []) {
  const header = columns.map(c => c.label || c.key);
  const body = rows.map((row, index) => columns.map(c => {
    const value = typeof c.value === 'function' ? c.value(row, index) : row[c.key];
    return `"${String(value ?? '').replace(/"/g, '""')}"`;
  }));
  const csv = [header.map(h => `"${String(h).replace(/"/g, '""')}"`).join(','), ...body.map(r => r.join(','))].join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

export function buildSponsorHealth(sponsors = [], metrics = []) {
  const metricMap = new Map();
  metrics.forEach((m) => {
    const key = m.sponsor_id || lower(m.sponsor_name);
    if (!key) return;
    const row = metricMap.get(key) || { impressions: 0, clicks: 0, leads: 0, checkins: 0, placements: new Set() };
    // SponsorMetric stores aggregate numbers per record, not per-event type strings
    row.impressions += n(m.impressions);
    row.clicks += n(m.clicks);
    row.leads += n(m.lead_captures || m.leads);
    row.checkins += n(m.checkins);
    if (m.placement) row.placements.add(m.placement);
    metricMap.set(key, row);
  });

  return sponsors.map((sponsor) => {
    const key = sponsor.id || lower(sponsor.company_name || sponsor.sponsor_name || sponsor.name);
    const m = metricMap.get(key) || metricMap.get(lower(sponsor.company_name || sponsor.sponsor_name || sponsor.name)) || { impressions: 0, clicks: 0, views: 0, shares: 0, downloads: 0, placements: new Set() };
    const engagement = m.clicks + m.leads + m.checkins;
    const placementCount = m.placements?.size || 0;
    const health_score = Math.min(100, Math.round((m.impressions * 0.04) + (engagement * 2) + (placementCount * 8)));
    const ctr = m.impressions ? Number(((m.clicks / m.impressions) * 100).toFixed(2)) : 0;
    return {
      ...sponsor,
      sponsor_name: sponsor.company_name || sponsor.sponsor_name || sponsor.name || 'Sponsor',
      impressions: m.impressions,
      engagement,
      placement_count: placementCount,
      ctr,
      health_score,
      health_label: health_score >= 75 ? 'Excellent' : health_score >= 45 ? 'Good' : health_score >= 20 ? 'Needs Push' : 'Low Data',
    };
  }).sort((a, b) => b.health_score - a.health_score);
}