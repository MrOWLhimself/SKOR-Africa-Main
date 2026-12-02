-- Permit the event owner to operate the linked sport engine.
create or replace function private.can_manage_sport_binding(p_binding_id uuid)
returns boolean language plpgsql stable security definer set search_path = 'public','private' as $$
declare b public.sport_engine_bindings%rowtype;
begin
  if private.current_user_is_admin() then return true; end if;
  select * into b from public.sport_engine_bindings where id=p_binding_id;
  if not found then return false; end if;
  if b.context_type='competition' then return private.can_manage_competition(b.context_id); end if;
  if b.context_type='tournament' then return private.can_manage_tournament(b.context_id); end if;
  if b.context_type='game_sport' and b.game_id is not null then return private.can_manage_game(b.game_id); end if;
  if b.context_type='single_match' then return private.can_manage_single_match(b.context_id); end if;
  return false;
end $$;

create or replace function private.single_match_engine_defaults()
returns trigger language plpgsql security definer set search_path = '' as $$
declare r public.sport_rule_profiles%rowtype;
begin
  if new.match_id is null then return new; end if;
  select * into r from public.sport_rule_profiles
    where platform_sport_id=new.platform_sport_id order by created_at limit 1;
  if found then
    new.rule_profile_id := r.id;
    new.best_of := coalesce(r.best_of_default,1);
    new.scoring_mode := coalesce(r.scoring_mode,'points');
  end if;
  return new;
end $$;
revoke all on function private.single_match_engine_defaults() from public, anon, authenticated;
drop trigger if exists single_match_engine_defaults on public.sport_engine_events;
create trigger single_match_engine_defaults before insert on public.sport_engine_events
for each row execute function private.single_match_engine_defaults();

update public.sport_engine_events se set rule_profile_id=r.id,
  best_of=coalesce(r.best_of_default,1),scoring_mode=coalesce(r.scoring_mode,'points')
from public.sport_rule_profiles r
where se.match_id is not null and r.platform_sport_id=se.platform_sport_id
  and r.id=(select id from public.sport_rule_profiles where platform_sport_id=se.platform_sport_id order by created_at limit 1);
