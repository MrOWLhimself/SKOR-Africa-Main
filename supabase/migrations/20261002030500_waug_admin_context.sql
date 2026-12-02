create function public.waug_admin_event_context_v1(p_event uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare e public.game_events%rowtype;begin
 select * into e from public.game_events where id=p_event;
 if not found or not private.waug_can(e.game_id,'view',e.sport_id) then raise exception 'Operator access required';end if;
 return jsonb_build_object('entries',coalesce((select jsonb_agg(to_jsonb(t)) from public.game_event_participants t where event_id=e.id),'[]'::jsonb),
 'athletes',coalesce((select jsonb_agg(jsonb_build_object('id',a.id,'full_name',a.full_name,'institution_id',a.institution_id)) from public.game_athletes a where exists(select 1 from public.game_event_participants ep where ep.event_id=e.id and ep.athlete_id=a.id)),'[]'::jsonb),
 'institutions',coalesce((select jsonb_agg(jsonb_build_object('id',i.id,'name',i.name)) from public.game_institutions i where exists(select 1 from public.game_event_participants ep where ep.event_id=e.id and ep.institution_id=i.id)),'[]'::jsonb));
end$$;
revoke all on function public.waug_admin_event_context_v1(uuid) from public,anon;
grant execute on function public.waug_admin_event_context_v1(uuid) to authenticated;
