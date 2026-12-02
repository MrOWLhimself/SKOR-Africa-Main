import { aggregatePlayerStatsFromEvents, buildTeamRankings, mergePlayerStatRecords, buildHallOfFameCandidates, asNumber } from '@/lib/liveFootballEngine';

const lower = (value) => String(value || '').toLowerCase();

export function normalizeMatchStatus(match = {}) {
  const s = lower(match.status);
  if (['live', 'in_progress', 'ongoing'].some(x => s.includes(x))) return 'live';
  if (['complete', 'completed', 'finished', 'full time', 'ft'].some(x => s.includes(x))) return 'completed';
  if (['postponed', 'cancelled'].some(x => s.includes(x))) return s;
  return 'upcoming';
}

export function buildUnifiedLiveState({ matches = [], matchEvents = [], standings = [], playerStats = [], players = [], sponsorMetrics = [], fanReactions = [], fanPredictions = [], fanPredictionCount, clubFollowers = [], mediaAssets = [], stories = [] } = {}) {
  const normalizedMatches = matches.map((m) => ({ ...m, normalized_status: normalizeMatchStatus(m) }));
  const eventStats = aggregatePlayerStatsFromEvents(matchEvents);
  const playerBase = players.map((p) => ({ ...p, player_id: p.id, full_name: p.full_name || p.name || p.player_name }));
  const unifiedPlayerStats = mergePlayerStatRecords([...playerStats, ...playerBase], eventStats);
  const unifiedStandings = buildTeamRankings(standings);
  const hallOfFame = buildHallOfFameCandidates({ playerStats: unifiedPlayerStats, standings: unifiedStandings, matches: normalizedMatches });

  const matchEventsByMatch = matchEvents.reduce((acc, event) => {
    if (!event.match_id) return acc;
    acc[event.match_id] = acc[event.match_id] || [];
    acc[event.match_id].push(event);
    return acc;
  }, {});

  const sponsorValue = sponsorMetrics.reduce((sum, metric) => sum + asNumber(metric.impressions) + asNumber(metric.clicks) * 5 + asNumber(metric.engagements) * 3, 0);
  const predictionCount = Number.isFinite(Number(fanPredictionCount)) ? Number(fanPredictionCount) : fanPredictions.length;
  const fanScore = fanReactions.length + predictionCount * 2 + clubFollowers.length * 3;

  return {
    matches: normalizedMatches,
    liveMatches: normalizedMatches.filter(m => m.normalized_status === 'live'),
    upcomingMatches: normalizedMatches.filter(m => m.normalized_status === 'upcoming'),
    completedMatches: normalizedMatches.filter(m => m.normalized_status === 'completed'),
    matchEventsByMatch,
    playerStats: unifiedPlayerStats,
    teamRankings: unifiedStandings,
    hallOfFame,
    sponsorValue,
    fanScore,
    mediaCount: mediaAssets.length + stories.length,
    topScorers: [...unifiedPlayerStats].sort((a,b)=>asNumber(b.goals)-asNumber(a.goals)).slice(0,10),
    topAssists: [...unifiedPlayerStats].sort((a,b)=>asNumber(b.assists)-asNumber(a.assists)).slice(0,10),
    topFans: clubFollowers.reduce((acc, follower) => {
      const key = follower.user_id || follower.user_name || follower.id;
      const row = acc.get(key) || { user_id: follower.user_id, user_name: follower.user_name || 'Supporter', points: 0, clubs: 0 };
      row.points += asNumber(follower.points, 5);
      row.clubs += 1;
      acc.set(key, row);
      return acc;
    }, new Map()),
  };
}

export function summarizeLiveImpact(state = {}) {
  return [
    { label: 'Live Matches', value: state.liveMatches?.length || 0, hint: 'Scores updating now' },
    { label: 'Goals Tracked', value: (state.playerStats || []).reduce((s,p)=>s+asNumber(p.goals),0), hint: 'Feeds rankings + golden boot' },
    { label: 'Fan Pulse', value: state.fanScore || 0, hint: 'Reactions, followers, predictions' },
    { label: 'Media Assets', value: state.mediaCount || 0, hint: 'Stories, highlights, archives' },
  ];
}
