-- NPFL flagship source stabilization. Keeps the current canonical competition/team/match model.
-- Fix known home/away mapping errors from the first Matchday 1 bootstrap.
update public.matches set home_team_id='npfl-team-kwara-united', away_team_id='npfl-team-kano-pillars', home_team_name='Kwara United FC', away_team_name='Kano Pillars FC'
where tournament_id='npfl-2026-27' and series_id='npfl:kwara-united-fc-vs-kano-pillars-fc-4';
update public.matches set home_team_id='npfl-team-barau', away_team_id='npfl-team-nasarawa-united', home_team_name='Barau FC', away_team_name='Nasarawa United FC'
where tournament_id='npfl-2026-27' and series_id='npfl:barau-fc-vs-nasarawa-united-fc-2';
update public.matches set home_team_id='npfl-team-doma-united', away_team_id='npfl-team-sporting-lagos', home_team_name='Doma United FC', away_team_name='Sporting Lagos FC'
where tournament_id='npfl-2026-27' and series_id='npfl:doma-united-fc-vs-sporting-lagos-fc-2';
update public.matches set home_team_id='npfl-team-rivers-united', away_team_id='npfl-team-plateau-united', home_team_name='Rivers United FC', away_team_name='Plateau United FC'
where tournament_id='npfl-2026-27' and series_id='npfl:rivers-united-fc-vs-plateau-united-fc-4';

-- Map official NPFL display names to the already-existing SKOR canonical teams.
insert into public.competition_sync_entity_links(source_id,entity_type,external_id,local_id,display_name,metadata)
select s.id,'TEAM',t.name,t.id,t.name,jsonb_build_object('mapping','official_npfl_display_name')
from public.competition_sync_sources s
join public.teams t on t.tournament_id=s.local_tournament_id
where s.slug='npfl-2026-27-official'
on conflict (source_id,entity_type,external_id) do update set local_id=excluded.local_id,display_name=excluded.display_name,metadata=excluded.metadata,updated_at=now();

update public.competition_sync_sources set source_type='CUSTOM_ADAPTER',adapter_key='npfl_wordpress_sportspress',base_url='https://npfl.com.ng',fixtures_path='/fixtures-results/',field_mapping='{}'::jsonb,status_mapping='{}'::jsonb,discovery_enabled=true,live_sync_enabled=true,schedule_minutes=10,status='ACTIVE',next_sync_at=now(),updated_at=now()
where slug='npfl-2026-27-official';

-- Future Matchday 1 fixtures must remain scheduled. SportsPress markup may contain hidden 0-0 placeholders.
update public.matches set status='Scheduled',home_score=0,away_score=0,updated_at=now()
where tournament_id='npfl-2026-27' and match_date >= '2026-08-28';
