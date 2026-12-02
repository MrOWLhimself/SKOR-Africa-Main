create table if not exists public.player_match_rating_versions (
 id uuid primary key default gen_random_uuid(), match_id text not null references public.matches(id) on delete cascade,
 tournament_id text, competition_id text, tournament_player_id text not null references public.tournament_players(id) on delete cascade,
 team_id text, rating_configuration_id uuid not null references public.rating_configurations(id), rating_version integer not null,
 raw_rating numeric(7,3), final_rating numeric(5,2), minutes_played integer, eligible boolean, eligibility_reason text,
 rating_mode text, calculation_breakdown jsonb not null default '{}'::jsonb, stats_calculation_version integer, stats_calculated_at timestamptz,
 publication_status text, calculated_at timestamptz not null default now(), created_by uuid default auth.uid(),
 unique(match_id,tournament_player_id,rating_configuration_id,stats_calculated_at)
);
alter table public.player_match_rating_versions enable row level security;
drop policy if exists rating_versions_public_read on public.player_match_rating_versions;
create policy rating_versions_public_read on public.player_match_rating_versions for select using(publication_status in ('FINAL','VERIFIED') or private.current_user_is_admin() or private.can_manage_match(match_id));
revoke insert,update,delete on public.player_match_rating_versions from anon,authenticated;
grant select on public.player_match_rating_versions to authenticated;

create or replace function public.phase9_create_rating_configuration(p_name text,p_description text,p_version integer,p_baseline numeric default 6,p_min numeric default 1,p_max numeric default 10) returns jsonb language plpgsql security definer set search_path='' as $$
declare c public.rating_configurations%rowtype; begin
 if not private.phase9_can_manage_config() then raise exception 'Admin permission required'; end if;
 insert into public.rating_configurations(sport,name,description,version,baseline_rating,minimum_rating,maximum_rating,active,status,created_by)
 values('football',trim(p_name),p_description,p_version,p_baseline,p_min,p_max,false,'DRAFT',auth.uid()) returning * into c;
 insert into public.rating_configuration_audit(configuration_id,action,after_value) values(c.id,'CREATED',to_jsonb(c)); return to_jsonb(c);
end $$;

create or replace function public.phase9_upsert_rating_rule(p_configuration_id uuid,p_stat_code text,p_weight numeric,p_required_coverage text default 'ADVANCED',p_position_group text default null,p_cap_positive numeric default null,p_cap_negative numeric default null,p_label text default null) returns jsonb language plpgsql security definer set search_path='' as $$
declare c public.rating_configurations%rowtype; r public.rating_rules%rowtype; begin
 if not private.phase9_can_manage_config() then raise exception 'Admin permission required'; end if;
 select * into c from public.rating_configurations where id=p_configuration_id; if not found then raise exception 'Configuration not found'; end if;
 if c.active or c.status<>'DRAFT' then raise exception 'Active/historical configurations are immutable; clone a new version'; end if;
 select * into r from public.rating_rules where rating_configuration_id=p_configuration_id and stat_code=upper(trim(p_stat_code)) and position_group is not distinct from p_position_group limit 1;
 if found then
  update public.rating_rules set weight=p_weight,required_coverage=upper(p_required_coverage),cap_positive=p_cap_positive,cap_negative=p_cap_negative,label=coalesce(p_label,label),updated_at=now() where id=r.id returning * into r;
 else
  insert into public.rating_rules(rating_configuration_id,stat_code,weight,required_coverage,position_group,cap_positive,cap_negative,label)
  values(p_configuration_id,upper(trim(p_stat_code)),p_weight,upper(p_required_coverage),p_position_group,p_cap_positive,p_cap_negative,p_label) returning * into r;
 end if;
 insert into public.rating_configuration_audit(configuration_id,action,after_value) values(p_configuration_id,'RULE_UPSERTED',to_jsonb(r)); return to_jsonb(r);
end $$;

grant execute on function public.phase9_create_rating_configuration(text,text,integer,numeric,numeric,numeric),public.phase9_upsert_rating_rule(uuid,text,numeric,text,text,numeric,numeric,text) to authenticated;
revoke execute on function public.phase9_create_rating_configuration(text,text,integer,numeric,numeric,numeric),public.phase9_upsert_rating_rule(uuid,text,numeric,text,text,numeric,numeric,text) from anon;

create or replace function private.phase9_rating_version_snapshot() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.rating_configuration_id is not null and new.final_rating is not null then
  insert into public.player_match_rating_versions(match_id,tournament_id,competition_id,tournament_player_id,team_id,rating_configuration_id,rating_version,raw_rating,final_rating,minutes_played,eligible,eligibility_reason,rating_mode,calculation_breakdown,stats_calculation_version,stats_calculated_at,publication_status,calculated_at,created_by)
  values(new.match_id,new.tournament_id,new.competition_id,new.tournament_player_id,new.team_id,new.rating_configuration_id,new.rating_version,new.raw_rating,new.final_rating,new.minutes_played,new.eligible,new.eligibility_reason,new.rating_mode,new.calculation_breakdown,new.stats_calculation_version,new.stats_calculated_at,new.publication_status,coalesce(new.calculated_at,now()),auth.uid())
  on conflict(match_id,tournament_player_id,rating_configuration_id,stats_calculated_at) do update set raw_rating=excluded.raw_rating,final_rating=excluded.final_rating,minutes_played=excluded.minutes_played,eligible=excluded.eligible,calculation_breakdown=excluded.calculation_breakdown,calculated_at=excluded.calculated_at;
 end if;
 return new;
end $$;
drop trigger if exists trg_phase9_rating_version_snapshot on public.player_match_ratings;
create trigger trg_phase9_rating_version_snapshot after insert or update of final_rating,rating_configuration_id,stats_calculated_at on public.player_match_ratings for each row execute function private.phase9_rating_version_snapshot();
