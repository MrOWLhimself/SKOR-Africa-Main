// Canonical public entity routing. Keep every public surface on these helpers.
export const publicPlayerPath = (p = {}) => {
  const slug = p.public_slug || p.slug;
  if (slug) return `/athlete/${encodeURIComponent(slug)}`;
  const id = p.profile_id || p.player_profile_id || p.player_id || p.id;
  return id ? `/athlete/${encodeURIComponent(id)}` : null;
};

export const publicClubPath = (team = {}) => {
  const slug = team.club_slug || team.slug;
  if (slug) return `/club/${encodeURIComponent(slug)}`;
  const clubId = team.club_id;
  if (clubId) return `/club/${encodeURIComponent(clubId)}`;
  const teamId = team.team_id || team.id;
  // TeamPublicRedirect resolves the canonical club where a team is linked to one.
  return teamId ? `/teams/${encodeURIComponent(teamId)}` : null;
};

export const publicCompetitionPath = (c = {}) => {
  const slug = c.slug || c.competition_slug;
  if (slug) return `/competition/${encodeURIComponent(slug)}`;
  const id = c.competition_id || c.id;
  return id ? `/competition/${encodeURIComponent(id)}` : null;
};

export const publicMatchPath = (m = {}) => {
  const id = m.match_id || m.id;
  return id ? `/matches/${encodeURIComponent(id)}` : null;
};

export const publicTournamentPath = (t = {}) => {
  const slug = t.tournament_slug || t.slug;
  if (slug) return `/tournament/${encodeURIComponent(slug)}`;
  const id = t.tournament_id || t.id;
  return id ? `/tournament?id=${encodeURIComponent(id)}` : null;
};

// Historical row IDs are not tournament IDs. Resolve only explicit relationships.
export const publicSeasonPath = (s = {}, competition = {}) => {
  if (s.tournament_id || s.tournament_slug) return publicTournamentPath({
    tournament_id: s.tournament_id, tournament_slug: s.tournament_slug,
  });
  const seasonId = s.season_id || s.id;
  const linked = (competition.seasons || []).find(row => seasonId && String(row.id) === String(seasonId));
  if (linked?.tournament_id) return publicTournamentPath({tournament_id: linked.tournament_id});
  return null;
};
