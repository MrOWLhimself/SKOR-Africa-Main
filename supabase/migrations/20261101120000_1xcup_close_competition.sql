-- 1xCup 2026: name the knockout rounds and close the competition (applied in production 2026-11-01).
-- All 130 matches were completed but the tournament/season stayed "Live", so the public page never showed its finished view:
-- results arrived through the source sync, the format is multi_stage (not handled by reconcile_tournament_completion),
-- the synced knockout matches had no round names, and they are LIVE rather than PUBLISHED. Publication status is left unchanged.
-- Final (136): Young Strikers FC 0-0 Tonic FC, Tonic won 4-2 on penalties. Third place (137): Collins Edwin SC 2-2 JP Young Stars FC, JP won 4-2 on penalties.
do $$
declare f public.matches%rowtype; tp public.matches%rowtype;
begin
 if exists (select 1 from public.tournaments where id='1xcup-2026-tournament' and lower(status)='ended') then return; end if;
 select * into f from public.matches where id='1xcup-2026-sync-136';
 select * into tp from public.matches where id='1xcup-2026-sync-137';
 if f.home_team_name<>'YOUNG STRIKERS FC' or f.away_team_name<>'TONIC FC' or not f.went_to_pens or f.away_score_pens<=f.home_score_pens
    or tp.home_team_name<>'COLLINS EDWIN SC' or tp.away_team_name<>'JP YOUNG STARS FC' or not tp.went_to_pens or tp.away_score_pens<=tp.home_score_pens
 then raise exception 'final/third-place data not as expected, nothing changed'; end if;
 update public.matches set round_name='Round of 16' where id in ('1xcup-2026-sync-120','1xcup-2026-sync-121','1xcup-2026-sync-122','1xcup-2026-sync-123','1xcup-2026-sync-124','1xcup-2026-sync-125','1xcup-2026-sync-126','1xcup-2026-sync-127');
 update public.matches set round_name='Quarter-finals' where id in ('1xcup-2026-sync-128','1xcup-2026-sync-129','1xcup-2026-sync-130','1xcup-2026-sync-131');
 update public.matches set round_name='Semi-finals' where id in ('1xcup-2026-sync-132','1xcup-2026-sync-134');
 update public.matches set round_name='Third place' where id='1xcup-2026-sync-137';
 update public.matches set round_name='Final' where id='1xcup-2026-sync-136';
 update public.tournaments set champion_team_id=f.away_team_id, champion_team_name='TONIC FC', runner_up_team_name='YOUNG STRIKERS FC', third_place_team_name='JP YOUNG STARS FC',
   status='Ended', registration_open=false, end_date=coalesce(end_date,f.match_date::date), closure_checked_at=now(), updated_at=now() where id='1xcup-2026-tournament';
 update public.seasons set champion_team_id=f.away_team_id, champion_team_name='TONIC FC', status='Ended', registration_open=false, end_date=coalesce(end_date,f.match_date::date), updated_at=now() where id='1xcup-2026';
end $$;
