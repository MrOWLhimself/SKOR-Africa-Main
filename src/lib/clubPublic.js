import { supabase } from '@/lib/supabase';
import { aggregateClubHistory } from '@/lib/clubStatsEngine';
import { getPublicSportsRow, getPublicSportsRows } from '@/lib/publicSportsCatalog';

const slugify = (value = '') => String(value).toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const rows = async (table, clubId, extra = q => q, columns = '*') => {
  const query = extra(supabase.from(table).select(columns).eq('club_id', clubId));
  const { data, error } = await query;
  if (error) return [];
  return data || [];
};

const dedupe = (items, keyOf) => {
  const seen = new Set();
  return items.filter((item) => {
    const key = keyOf(item);
    if (!key || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
};

async function loadLegacyClubData(club) {
  const [{ data: directTeams }, { data: registrations }] = await Promise.all([
    getPublicSportsRows('teams', { club_id: club.id }, 500).then(data => ({ data })),
    getPublicSportsRows('team_registrations', { club_id: club.id }, 500).then(data => ({ data })),
  ]);
  const registeredIds = (registrations || []).map(r => r.team_id).filter(Boolean);
  let registeredTeams = [];
  if (registeredIds.length) {
    const data = await getPublicSportsRows('teams', {}, 500);
    registeredTeams = data.filter(team => registeredIds.includes(team.id));
  }
  const teams = dedupe([...(directTeams || []), ...registeredTeams], t => t.id);
  const teamIds = teams.map(t => t.id);
  if (!teamIds.length) return { teams: [], players: [], pastPlayers: [], matches: [], registrations: [], history: { rows: [], totals: {}, relatedMatches: [] } };

  const publicPlayerColumns = 'id,team_id,player_id,profile_id,display_name,photo_url,position,jersey_number,status,goals,assists,appearances';
  const tournamentPlayerColumns = 'id,team_id,profile_id,display_name,photo_url,position,jersey_number,goals,assists,appearances';
  const matchColumns = 'id,tournament_id,season_id,competition_id,home_team_id,away_team_id,home_team_name,away_team_name,home_score,away_score,status,match_date,match_time,venue';
  const tournamentIds = [...new Set(teams.map(t => t.tournament_id).concat((registrations || []).map(r => r.tournament_id)).filter(Boolean))];
  const [{ data: clubPlayers }, { data: teamPlayers }, { data: tournamentPlayers }, { data: homeMatches }, { data: awayMatches }, { data: standings }, { data: tournaments }] = await Promise.all([
    getPublicSportsRows('team_players', { club_id: club.id }, 500).then(data => ({ data })),
    Promise.all(teamIds.map(team_id => getPublicSportsRows('team_players', { team_id }, 500))).then(data => ({ data: data.flat() })),
    Promise.all(teamIds.map(team_id => getPublicSportsRows('tournament_players', { team_id }, 500))).then(data => ({ data: data.flat() })),
    supabase.from('matches').select(matchColumns).in('home_team_id', teamIds),
    supabase.from('matches').select(matchColumns).in('away_team_id', teamIds),
    supabase.from('standings').select('id,tournament_id,season_id,competition_id,team_id,team_name,played,won,drawn,lost,goals_for,goals_against,goal_difference,points').in('team_id', teamIds),
    tournamentIds.length ? Promise.all(tournamentIds.map(id => getPublicSportsRow('tournaments', { id }))).then(data => ({ data: data.filter(Boolean) })) : Promise.resolve({ data: [] }),
  ]);

  const squadRows = [...(clubPlayers || []), ...(teamPlayers || [])];
  const isReleased = p => String(p.status || '').toLowerCase() === 'released';
  const isCurrent = p => ['active', 'injured'].includes(String(p.status || 'active').toLowerCase());
  // A past player (graduated, transferred, left) is someone whose club squad entry is released and who has no
  // current entry. Their old competition entries stay as their record but no longer count as the current squad.
  const nameKey = p => slugify(p.display_name || '');
  const currentProfiles = new Set(squadRows.filter(isCurrent).map(p => p.profile_id).filter(Boolean));
  const currentNames = new Set(squadRows.filter(isCurrent).map(nameKey).filter(Boolean));
  const pastRows = squadRows.filter(p => isReleased(p) && !(p.profile_id && currentProfiles.has(p.profile_id)) && !currentNames.has(nameKey(p)));
  const pastProfiles = new Set(pastRows.map(p => p.profile_id).filter(Boolean));
  const pastNames = new Set(pastRows.map(nameKey).filter(Boolean));
  const isPast = p => (p.profile_id && pastProfiles.has(p.profile_id)) || pastNames.has(nameKey(p));
  const activePlayers = [...squadRows, ...(tournamentPlayers || [])]
    .filter(p => !isReleased(p) && !isPast(p));
  const players = dedupe(activePlayers, p => p.profile_id || p.player_id || `${slugify(p.display_name)}-${p.jersey_number ?? ''}` || p.id);
  // Only players the club marked with a leaving reason are listed publicly; older removals (roster clean-ups) stay hidden.
  const pastPlayers = dedupe(pastRows.filter(p => p.departure_reason), p => p.profile_id || nameKey(p) || p.id).map(p => {
    const entries = (tournamentPlayers || []).filter(t => (p.profile_id && t.profile_id === p.profile_id) || nameKey(t) === nameKey(p));
    const sum = k => entries.reduce((n, t) => n + (Number(t[k]) || 0), 0);
    return {
      ...p,
      photo_url: p.photo_url || entries.find(t => t.photo_url)?.photo_url || null,
      position: p.position || entries.find(t => t.position)?.position || null,
      goals: Math.max(sum('goals'), Number(p.goals) || 0),
      assists: Math.max(sum('assists'), Number(p.assists) || 0),
      appearances: Math.max(sum('appearances'), Number(p.appearances) || 0),
      competitions: new Set(entries.map(t => t.team_id)).size,
    };
  }).sort((a, b) => String(b.released_date || '').localeCompare(String(a.released_date || '')) || String(a.display_name || '').localeCompare(String(b.display_name || '')));
  const matches = dedupe([...(homeMatches || []), ...(awayMatches || [])], m => m.id)
    .sort((a, b) => new Date(b.match_date || 0) - new Date(a.match_date || 0));
  const history = aggregateClubHistory({ club, teams, standings: standings || [], matches, tournaments: tournaments || [], teamRegistrations: registrations || [] });
  return { teams, players, pastPlayers, matches, registrations: registrations || [], tournaments: tournaments || [], history };
}

async function resolvePublicClub(slug) {
  const safeSlug = slugify(slug);
  // Resolve canonical identifiers directly. Public club pages must never download
  // the full club catalogue just to find one club.
  const directCandidates = [
    getPublicSportsRow('clubs', { slug: safeSlug }).then(data => ({ data, error: null })).catch(error => ({ data: null, error })),
  ];
  if (/^(?:[0-9a-f]{24}|[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12})$/i.test(String(slug))) {
    directCandidates.push(getPublicSportsRow('clubs', { id: String(slug) }).then(data => ({ data, error: null })).catch(error => ({ data: null, error })));
  }
  const directResults = await Promise.all(directCandidates);
  for (const result of directResults) {
    if (!result.error && result.data) return result.data;
  }

  // Legacy records may not have a canonical slug yet. Keep the compatibility
  // fallback deliberately small instead of scanning 1,000 clubs on every visit.
  const data = await getPublicSportsRows('clubs', {}, 100);
  const club = (data || []).find(c => slugify(c.slug) === safeSlug || slugify(c.name) === safeSlug);
  if (!club) throw new Error('Club not found');
  return club;
}

export async function getPublicClubSite(slug) {
  const club = await resolvePublicClub(slug);
  const [settings, squads, members, staff, externalMatches, documents, sponsors, trophies, followers, stories, media, directNews, premiumResult] = await Promise.all([
    rows('club_site_settings', club.id, q => q.eq('is_public', true).limit(1)),
    rows('club_squads', club.id, q => q.eq('is_active', true).order('created_at')),
    rows('club_squad_memberships', club.id, q => q.eq('status', 'active').order('joined_at'), 'id,club_id,squad_id,player_id,player_profile_id,role,jersey_number,status,joined_at'),
    rows('club_staff', club.id, q => q.eq('status', 'active').order('started_at'), 'id,club_id,squad_id,full_name,role,photo_url,bio,status,started_at'),
    rows('club_external_matches', club.id, q => q.in('verification_status', ['verified', 'self_reported']).order('played_at', { ascending: false })),
    rows('club_documents', club.id, q => q.eq('is_public', true).order('created_at', { ascending: false })),
    rows('club_sponsors', club.id, q => q.eq('is_active', true), 'id,club_id,name,logo_url,website_url,tier,placement,is_active'),
    rows('competition_hall_of_fames', club.id, q => q.in('record_type', ['season_champion', 'champion', 'cup_winner']).order('season_year', { ascending: false })),
    rows('club_followers', club.id, q => q.order('created_at', { ascending: false }), 'id,club_id,created_at'),
    rows('match_storys', club.id, q => q.order('created_at', { ascending: false }), 'id,title,slug,summary,body,story_type,cover_image,match_id,club_id,competition_id,status,views,created_at'),
    rows('media_assets', club.id, q => q.order('created_at', { ascending: false }), 'id,club_id,match_id,url,external_url,thumbnail_url,media_type,mime_type,caption,visibility,created_at,captured_at'),
    rows('blog_posts', club.id, q => q.eq('status', 'Published').order('published_at', { ascending: false }), 'id,title,slug,excerpt,content,cover_image_url,cover_image,category,status,club_id,published_at,created_at'),
    supabase.rpc('get_public_club_premium_status', { p_club_id: club.id }),
  ]);
  const premium = premiumResult?.data || { profile_level: 'basic', premium: false, is_verified: false };

  const playerIds = [...new Set(members.flatMap(m => [m.player_id, m.player_profile_id]).filter(Boolean))];
  let players = [];
  if (playerIds.length) {
    const [{ data: playerRows }, { data: profileRows }] = await Promise.all([
      getPublicSportsRows('players', {}, 500).then(data => ({ data: data.filter(player => playerIds.includes(player.id)) })),
      getPublicSportsRows('player_profiles', {}, 500).then(data => ({ data: data.filter(player => playerIds.includes(player.id)) })),
    ]);
    players = [...(playerRows || []), ...(profileRows || [])].filter((p, i, all) => all.findIndex(x => x.id === p.id) === i);
  }

  const legacy = await loadLegacyClubData(club);
  const tournamentIds = [...new Set((legacy.teams || []).map(team => team.tournament_id).filter(Boolean))];
  const [{ data: reactions }, { data: officials }] = await Promise.all([
    tournamentIds.length ? supabase.from('fan_reactions').select('id,tournament_id,match_id,reaction_type,created_at').in('tournament_id', tournamentIds) : Promise.resolve({ data: [] }),
    supabase.from('club_roles').select('id,club_id,role,status,invited_name,created_at').eq('club_id', club.id).neq('status', 'revoked'),
  ]);
  let news = directNews;
  if (!news.length) {
    const { data: publishedNews } = await supabase.from('blog_posts').select('id,title,slug,excerpt,content,cover_image_url,cover_image,category,status,club_id,tags,published_at,created_at').eq('status', 'Published').order('published_at', { ascending: false }).limit(300);
    const clubName = String(club.name || '').toLowerCase();
    news = (publishedNews || []).filter(post => {
      const searchable = [post.title, post.excerpt, post.content, Array.isArray(post.tags) ? post.tags.join(' ') : post.tags].join(' ').toLowerCase();
      return post.club_id === club.id || searchable.includes(clubName);
    }).slice(0, 20);
  }
  let publicSquads = squads;
  let publicMembers = members;
  if (!publicMembers.length && legacy.players.length) {
    const squadId = `legacy-${club.id}`;
    if (!publicSquads.length) publicSquads = [{ id: squadId, club_id: club.id, name: 'Club squad', is_active: true }];
    players = legacy.players.map(p => ({
      ...p,
      id: p.profile_id || p.player_id || p.id,
      display_name: p.display_name,
    }));
    publicMembers = legacy.players.map((p, index) => ({
      id: `legacy-member-${p.id || index}`,
      club_id: club.id,
      squad_id: publicSquads.find(squad => squad.source_team_id === p.team_id)?.id || publicSquads[0]?.id || squadId,
      player_id: p.profile_id || p.player_id || p.id,
      role: 'player',
      jersey_number: p.jersey_number,
      status: 'active',
    }));
  }

  const legacyMatches = legacy.matches.map(m => {
    const isHome = legacy.teams.some(t => t.id === m.home_team_id);
    return {
      ...m,
      played_at: m.match_date,
      opponent_name: isHome ? m.away_team_name : m.home_team_name,
      club_score: isHome ? m.home_score : m.away_score,
      opponent_score: isHome ? m.away_score : m.home_score,
      verification_status: 'verified',
    };
  });
  const publicMatches = externalMatches.length ? externalMatches : legacyMatches;

  return {
    club,
    site: settings[0] || null,
    squads: publicSquads,
    members: publicMembers,
    players,
    past_players: legacy.pastPlayers || [],
    staff,
    external_matches: publicMatches,
    documents,
    sponsors,
    trophies,
    followers,
    stories,
    media,
    news,
    reactions: reactions || [],
    officials: officials || [],
    history: legacy.history,
    linked_teams: legacy.teams,
    premium,
    stats: {
      matches: Number(club.total_matches || publicMatches.length || 0),
      wins: Number(club.total_wins || 0),
      goals: Number(club.total_goals_scored || 0),
      players: publicMembers.length,
      trophies: trophies.length,
      followers: followers.length,
      seasons: Number(club.total_seasons || legacy.history?.totals?.seasons || legacy.teams.length || 0),
      draws: Number(club.total_draws || 0),
      losses: Number(club.total_losses || 0),
      goals_against: Number(club.total_goals_conceded || 0),
    },
  };
}

export async function listClubVerification(){const {data,error}=await supabase.functions.invoke('club-verification-admin-v36',{body:{action:'list'}});if(error)throw error;if(data?.success===false)throw new Error(data.error||'Failed');return data.data}
export async function reviewClubVerification(id,decision,notes=''){const {data,error}=await supabase.functions.invoke('club-verification-admin-v36',{body:{action:'review',id,decision,notes}});if(error)throw error;if(data?.success===false)throw new Error(data.error||'Failed');return data.data}
