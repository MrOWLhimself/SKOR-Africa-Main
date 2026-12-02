-- Squash in the competition wizard: the sport existed but had no engine / default rule profile, so the catalog
-- (which joins platform_sports to sport_engines) skipped it. World Squash / PSA point-a-rally scoring.
update public.platform_sports set display_order = 14, icon_key = 'squash', legacy_name = coalesce(legacy_name, 'Squash'), updated_at = now()
where slug = 'squash';

insert into public.sport_engines (platform_sport_id, engine_key, engine_family, engine_type, version, lifecycle_status, automation_enabled,
  supports_team, supports_individual, supports_groups, supports_knockout, supports_sets, supports_timed_performance, supports_medals, capabilities)
select p.id, 'squash-core', 'set_match', 'specialist_sets', 'v1', 'staging_verified', true, true, true, true, true, true, false, true,
  '{"game_scoring":true,"point_a_rally":true,"auto_medals":true,"auto_progression":true,"result_verification":true,"competition_override_supported":true,"team_ties":true}'::jsonb
from public.platform_sports p where p.slug = 'squash'
on conflict (platform_sport_id) do nothing;

insert into public.sport_rule_profiles (platform_sport_id, engine_id, slug, name, profile_type, source_authority, is_official, status, competition_format,
  scoring_mode, best_of_default, participant_mode, rules, qualification_rule, version, federation_code, source_url, effective_from, revision_notes)
select p.id, e.id, 'platform-default', 'Squash — Platform Default', 'platform_default', 'World Squash Federation', false, 'active', 'knockout',
  'sets', 5, 'athlete',
  '{"best_of":5,"game_target":11,"win_by":2,"point_a_rally":true,"between_games_seconds":90,"singles_and_doubles":true,"team_tie_order_configurable":true}'::jsonb,
  '{"group_rank_by":["matches_won","match_difference","game_difference","point_difference","head_to_head"],"winner_advances":true}'::jsonb,
  'v1', 'WSF', 'https://www.worldsquash.org/rules/', '2026-01-01', 'Standard reference. Tournament regulations can override best of and game target.'
from public.platform_sports p join public.sport_engines e on e.platform_sport_id = p.id
where p.slug = 'squash'
on conflict (platform_sport_id, slug) do nothing;
