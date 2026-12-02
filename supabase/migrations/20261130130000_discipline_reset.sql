-- v331: an organiser can wipe discipline when a competition moves on (e.g. into the knockouts). Safe to re-run.
-- season_discipline_rules.yellows_reset_from: yellow cards in matches before this date no longer count towards a
-- yellow-card suspension. Cards stay in match records and player stats; only the suspension count restarts.
-- IHFL Season 6: all discipline cleared for the knockout stage (organiser instruction, 30 Nov 2026):
--   active suspensions cancelled, yellow count restarts from the quarter-finals (30 Nov 2026).

alter table public.season_discipline_rules add column if not exists yellows_reset_from date;

do $$
declare v text; n text;
begin
  v := replace(pg_get_functiondef('public.apply_match_event_discipline()'::regprocedure), chr(13), '');
  if position('yellows_reset_from' in v) = 0 then
    n := replace(v, $a$     and (not coalesce(v_rules.reset_yellows_after_stage, false) or private.match_is_knockout(em.stage, em.round_name) = v_ko);$a$,
$b$     and (not coalesce(v_rules.reset_yellows_after_stage, false) or private.match_is_knockout(em.stage, em.round_name) = v_ko)
     -- v331 yellows_reset_from: cards before an organiser reset do not count.
     and (v_rules.yellows_reset_from is null or em.match_date::date >= v_rules.yellows_reset_from);$b$);
    if n = v then raise exception 'apply_match_event_discipline: yellow count not found; not patched'; end if;
    execute n;
  end if;
end $$;

-- IHFL Season 6: same suspension rules as before (2 yellows = 1 match, second yellow 1, straight red 1), count restarts 30 Nov.
insert into public.season_discipline_rules (season_id, competition_id, tournament_id, yellow_card_threshold, yellow_card_suspension_matches,
  second_yellow_suspension_matches, straight_red_suspension_matches, reset_yellows_after_stage, yellows_reset_from)
select t.season_id::text, t.competition_id::text, t.id, 2, 1, 1, 1, false, date '2026-11-30'
from public.tournaments t where t.id = 'f83b5470-8da8-4192-a4e1-da641a5fcd87'
on conflict (season_id) do update set yellows_reset_from = excluded.yellows_reset_from, updated_at = now();

update public.season_player_discipline
   set status = 'cancelled', updated_at = now(),
       reason = reason || ' — cleared: all discipline wiped for the knockout stage (organiser decision, 30 Nov 2026)'
 where tournament_id = 'f83b5470-8da8-4192-a4e1-da641a5fcd87' and status = 'active';

-- Check
select (select count(*) from public.season_player_discipline where tournament_id='f83b5470-8da8-4192-a4e1-da641a5fcd87' and status='active') active_bans,
  (select yellows_reset_from from public.season_discipline_rules where season_id='5a9020e1-51ef-4f7a-a36f-43d495293103') reset_from;
