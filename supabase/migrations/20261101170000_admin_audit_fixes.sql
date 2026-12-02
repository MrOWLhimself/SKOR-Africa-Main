-- Admin audit fixes (applied in production 2026-11-01).
-- 1) platform_configs is publicly readable: reject secret-like key names (secrets go to Edge Function secrets / Vault).
alter table public.platform_configs drop constraint if exists platform_configs_no_secret_keys;
alter table public.platform_configs add constraint platform_configs_no_secret_keys
  check (key !~* '(secret|api_key|apikey|token|password|private_key|service_role)');

-- 2) player_profiles.career_* were never filled (all 0): keep them as the sum of tournament_players totals.
create or replace function private.recalc_player_profile_career(p_profile_id text)
returns void language sql security definer set search_path to '' as $function$
  update public.player_profiles pp set
    career_goals = s.goals, career_assists = s.assists, career_yellow_cards = s.yellows,
    career_red_cards = s.reds, career_own_goals = s.own_goals, career_appearances = s.apps
  from (select coalesce(sum(goals),0) goals, coalesce(sum(assists),0) assists, coalesce(sum(yellow_cards),0) yellows,
               coalesce(sum(red_cards),0) reds, coalesce(sum(own_goals),0) own_goals, coalesce(sum(appearances),0) apps
          from public.tournament_players where profile_id = p_profile_id) s
  where pp.id = p_profile_id
    and (pp.career_goals, pp.career_assists, pp.career_yellow_cards, pp.career_red_cards, pp.career_own_goals, pp.career_appearances)
        is distinct from (s.goals, s.assists, s.yellows, s.reds, s.own_goals, s.apps);
$function$;
revoke all on function private.recalc_player_profile_career(text) from public, anon, authenticated;
create or replace function private.trg_tournament_player_career()
returns trigger language plpgsql security definer set search_path to '' as $function$
begin
  if tg_op in ('UPDATE','DELETE') and old.profile_id is not null then perform private.recalc_player_profile_career(old.profile_id); end if;
  if tg_op in ('INSERT','UPDATE') and new.profile_id is not null and (tg_op='INSERT' or new.profile_id is distinct from old.profile_id) then perform private.recalc_player_profile_career(new.profile_id); end if;
  return null;
end $function$;
revoke all on function private.trg_tournament_player_career() from public, anon, authenticated;
drop trigger if exists trg_tournament_player_career on public.tournament_players;
create trigger trg_tournament_player_career
  after insert or delete or update of profile_id, goals, assists, yellow_cards, red_cards, own_goals, appearances
  on public.tournament_players for each row execute function private.trg_tournament_player_career();
update public.player_profiles pp set
  career_goals = s.goals, career_assists = s.assists, career_yellow_cards = s.yellows,
  career_red_cards = s.reds, career_own_goals = s.own_goals, career_appearances = s.apps
from (select profile_id, coalesce(sum(goals),0) goals, coalesce(sum(assists),0) assists, coalesce(sum(yellow_cards),0) yellows,
             coalesce(sum(red_cards),0) reds, coalesce(sum(own_goals),0) own_goals, coalesce(sum(appearances),0) apps
        from public.tournament_players where profile_id is not null group by profile_id) s
where pp.id = s.profile_id
  and (pp.career_goals, pp.career_assists, pp.career_yellow_cards, pp.career_red_cards, pp.career_own_goals, pp.career_appearances)
      is distinct from (s.goals, s.assists, s.yellows, s.reds, s.own_goals, s.apps);
