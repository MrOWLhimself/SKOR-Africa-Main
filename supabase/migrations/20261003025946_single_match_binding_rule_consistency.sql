-- The binding must retain the same explicit rule identity as its single-match event.
create function private.single_match_binding_rule_sync() returns trigger language plpgsql security definer set search_path='' as $$
declare b public.sport_engine_bindings%rowtype;begin
 select * into b from public.sport_engine_bindings where id=new.binding_id for update;
 if b.context_type<>'single_match' or new.rule_profile_id is null then return new;end if;
 if not exists(select 1 from public.sport_rule_profiles r where r.id=new.rule_profile_id and r.platform_sport_id=b.platform_sport_id and r.platform_sport_id=new.platform_sport_id) then raise exception 'Single match rule profile must belong to its sport';end if;
 if b.rule_profile_id is not null and b.rule_profile_id<>new.rule_profile_id then raise exception 'Single match event and binding rules disagree';end if;
 update public.sport_engine_bindings set rule_profile_id=new.rule_profile_id,updated_at=now() where id=b.id and rule_profile_id is null;
 return new;
end$$;
create trigger single_match_binding_rule_sync after insert or update of rule_profile_id,binding_id on public.sport_engine_events for each row execute function private.single_match_binding_rule_sync();
revoke all on function private.single_match_binding_rule_sync() from public,anon,authenticated;
update public.sport_engine_bindings b set rule_profile_id=x.rule_profile_id,updated_at=now()
from(select e.binding_id,min(e.rule_profile_id::text)::uuid rule_profile_id from public.sport_engine_events e join public.sport_rule_profiles r on r.id=e.rule_profile_id and r.platform_sport_id=e.platform_sport_id group by e.binding_id having count(distinct e.rule_profile_id)=1)x
where b.id=x.binding_id and b.context_type='single_match' and b.rule_profile_id is null and exists(select 1 from public.sport_rule_profiles r where r.id=x.rule_profile_id and r.platform_sport_id=b.platform_sport_id);
