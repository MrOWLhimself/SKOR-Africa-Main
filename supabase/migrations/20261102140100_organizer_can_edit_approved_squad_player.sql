-- Organisers may edit a player entry even after approving the squad (clubs stay locked out).
do $$ declare d text; begin
  d := pg_get_functiondef('private.edit_competition_player_v183(text,jsonb)'::regprocedure);
  d := replace(d, $a$ if exists(select 1 from public.team_registrations where team_id=p.team_id and tournament_id=p.tournament_id and lower(squad_submission_status)='approved') then$a$,
                  $b$ if not private.can_manage_tournament(p.tournament_id) and exists(select 1 from public.team_registrations where team_id=p.team_id and tournament_id=p.tournament_id and lower(squad_submission_status)='approved') then$b$);
  if position('not private.can_manage_tournament(p.tournament_id) and exists' in d) = 0 then raise exception 'patch did not apply'; end if;
  execute d;
end $$;
