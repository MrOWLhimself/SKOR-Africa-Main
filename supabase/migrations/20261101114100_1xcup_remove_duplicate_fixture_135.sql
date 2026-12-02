-- 1xCup: remove duplicate fixture 1xcup-2026-sync-135 (Collins Edwin SC v JP Young Stars, 31 Oct 11:00, "Scheduled").
-- The same match was recorded as 1xcup-2026-sync-137 (Completed 2-2), and 1xCup has since deleted /matches/135 (404).
-- Only auto-generated rows reference 135: its source-metadata row, two empty team-statistics rows and the sync link.
-- Refuses to run (nothing changed) if 135 has gained any events, lineups, squad entries or a result.
do $$
declare m public.matches%rowtype;
begin
 select * into m from public.matches where id='1xcup-2026-sync-135';
 if not found then raise notice 'already removed'; return; end if;
 if m.home_score is not null or m.away_score is not null or lower(coalesce(m.status,'')) <> 'scheduled'
    or exists (select 1 from public.match_events where match_id=m.id)
    or exists (select 1 from public.match_lineup_players where match_id=m.id)
    or exists (select 1 from public.match_squads where match_id::text=m.id)
    or not exists (select 1 from public.matches where id='1xcup-2026-sync-137' and home_team_id=m.home_team_id and away_team_id=m.away_team_id)
 then raise exception 'fixture 135 has real data attached or its twin 137 is missing: nothing changed'; end if;
 delete from public.match_team_statistics_v2 where match_id=m.id;
 delete from public.competition_source_match_metadata where match_id=m.id;
 delete from public.competition_sync_entity_links where source_id='15de7a2e-d346-41eb-b849-c6d67c6d4b75' and entity_type='MATCH' and local_id=m.id;
 delete from public.matches where id=m.id;
 raise notice 'removed duplicate fixture 1xcup-2026-sync-135';
end $$;
