drop function public.waug_match_context_v1(text);
create function public.waug_match_context_v1(p_match text,p_operations boolean default false) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare m public.matches%rowtype; e public.game_events%rowtype; visible jsonb; operations boolean; begin
 select * into m from public.matches where id=p_match and waug_event_id is not null;
 select * into e from public.game_events where id=m.waug_event_id;
 if e.id is null or not private.is_waug_game(e.game_id) or not private.waug_match_readable(e.id) then raise exception 'WAUG fixture is not available' using errcode='42501'; end if;
 operations:=p_operations and private.waug_can(e.game_id,'view',e.sport_id);
 if operations then visible:=to_jsonb(e)||jsonb_build_object('units',coalesce(e.score_detail->'units','[]'),'venue_name',m.venue,'sport_name',m.sport); else select to_jsonb(v) into visible from private.waug_public_events v where id=e.id; end if;
 return jsonb_build_object('event',visible,'match_id',m.id,'permissions',jsonb_build_object('operations',operations,'write',private.waug_can(e.game_id,'result',e.sport_id),'verify',private.waug_can(e.game_id,'verify',e.sport_id),'publish',private.waug_can(e.game_id,'admin',e.sport_id)),
 'context',case when operations then public.waug_admin_event_context_v1(e.id) else null end);
end $$;
revoke all on function public.waug_match_context_v1(text,boolean) from public;
grant execute on function public.waug_match_context_v1(text,boolean) to anon,authenticated;
