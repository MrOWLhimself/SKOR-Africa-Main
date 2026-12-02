alter table public.sport_engine_events alter column home_score drop not null;
alter table public.sport_engine_events alter column away_score drop not null;
create or replace function private.single_match_engine_defaults() returns trigger language plpgsql security definer set search_path='' as $body$
declare r public.sport_rule_profiles%rowtype; b public.sport_engine_bindings%rowtype;
begin
if new.match_id is null then return new;end if;
select * into b from public.sport_engine_bindings where id=new.binding_id;
if b.context_type is distinct from 'single_match' or new.rule_profile_id is not null then return new;end if;
select * into r from public.sport_rule_profiles where platform_sport_id=new.platform_sport_id and (b.rule_profile_id is null or id=b.rule_profile_id) order by created_at limit 1;
if found then new.rule_profile_id:=r.id;new.best_of:=coalesce(r.best_of_default,1);new.scoring_mode:=coalesce(r.scoring_mode,'points');end if;
return new;
end $body$;
