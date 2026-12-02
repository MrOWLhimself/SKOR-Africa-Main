-- (Applied live 2026-11-04.) The approved-squad lock blocked kick-off for match officials: the kick-off stat
-- refresh updates avg_rating on tournament_players, which the lock did not exempt. Computed stat columns are
-- now exempt; squad details (names, numbers, positions, adds/removes) stay locked for clubs.
create or replace function private.approved_squad_guard_v182()
returns trigger language plpgsql security definer set search_path to '' as $function$
declare tid text; tour text;
  stat_cols text[] := array['goals','assists','yellow_cards','red_cards','own_goals','appearances','motm_awards','avg_rating','rating_count',
    'clean_sheets','goalkeeper_saves','penalties_scored','penalties_missed','updated_at',
    'identity_status','identity_confidence','identity_resolution_method','identity_resolved_at','sport_person_id'];
begin
 tid:=case when tg_op='DELETE' then old.team_id else new.team_id end;
 tour:=case when tg_op='DELETE' then old.tournament_id else new.tournament_id end;
 if auth.uid() is not null and not private.can_manage_tournament(tour) and (
 exists(select 1 from public.team_registrations r where r.team_id=tid and r.tournament_id=tour and lower(r.squad_submission_status)='approved') or
 (tg_op='UPDATE' and exists(select 1 from public.team_registrations r where r.team_id=old.team_id and r.tournament_id=old.tournament_id and lower(r.squad_submission_status)='approved'))
 ) then
  if tg_op<>'UPDATE' then raise exception 'This squad is approved and locked. Contact the organiser.'; end if;
  if (to_jsonb(new)-stat_cols) is distinct from (to_jsonb(old)-stat_cols) then raise exception 'This squad is approved and locked. Contact the organiser.'; end if;
 end if;
 if tg_op='DELETE' then return old; end if; return new;
end $function$;
