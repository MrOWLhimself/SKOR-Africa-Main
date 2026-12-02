-- Index the exact public-page filters used by TournamentView and Match Centre.
create index if not exists idx_tournaments_slug on public.tournaments (slug) where slug is not null;
create index if not exists idx_teams_tournament_name on public.teams (tournament_id, name);
create index if not exists idx_tournament_sponsors_active on public.tournament_sponsors (tournament_id, is_active);
create index if not exists idx_competition_reports_tournament_status on public.competition_reports (tournament_id, status, published_at desc);
create index if not exists idx_matches_tournament_schedule on public.matches (tournament_id, match_date, match_time);
create index if not exists idx_tournament_players_tournament_team on public.tournament_players (tournament_id, team_id);
create index if not exists idx_blog_posts_competition_date on public.blog_posts (competition_id, published_at desc) where competition_id is not null;
create index if not exists idx_blog_posts_tournament_date on public.blog_posts (tournament_id, published_at desc) where tournament_id is not null;
create index if not exists idx_analytics_events_created_at on public.analytics_events (created_at desc);
