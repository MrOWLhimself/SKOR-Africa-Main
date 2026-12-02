-- Competition Analytics V1 secure organizer RPC.
-- Applied live 2026-08-17.
create or replace function public.get_competition_analytics_v1(p_competition_id text,p_days integer default 90)
returns jsonb language plpgsql security definer set search_path=public,private as $$
declare v_slug text; v_cutoff timestamptz; result jsonb; begin
 if not private.can_manage_competition(p_competition_id) then raise exception 'Competition management access required'; end if;
 select slug into v_slug from public.competitions where id=p_competition_id;
 v_cutoff:=case when p_days is null then '1970-01-01'::timestamptz else now()-(p_days||' days')::interval end;
 with tids as (select tournament_id from public.seasons where competition_id=p_competition_id and tournament_id is not null),
 mids as (select id from public.matches where competition_id=p_competition_id or tournament_id in(select tournament_id from tids)),
 pids as (select distinct coalesce(tp.profile_id,tp.id) id from public.tournament_players tp where tp.tournament_id in(select tournament_id from tids)),
 relevant_views as (
  select created_at,entity_type,entity_id,traffic_source,device_type,md5(coalesce(visitor_id,'')) visitor_hash
  from public.page_views pv where pv.created_at>=v_cutoff and (
   (pv.entity_type='competition' and pv.entity_id in(p_competition_id,coalesce(v_slug,p_competition_id))) or
   (pv.entity_type='tournament' and pv.entity_id in(select tournament_id from tids)) or
   (pv.entity_type='match' and pv.entity_id in(select id from mids)) or
   (pv.entity_type='player' and pv.entity_id in(select id from pids))
  )
 ), relevant_events as (
  select created_at,event_type,entity_type,entity_id from public.analytics_events ae where ae.created_at>=v_cutoff and (
   (ae.entity_type='competition' and ae.entity_id in(p_competition_id,coalesce(v_slug,p_competition_id))) or
   (ae.entity_type='tournament' and ae.entity_id in(select tournament_id from tids)) or
   (ae.entity_type='match' and ae.entity_id in(select id from mids)) or
   (ae.entity_type='player' and ae.entity_id in(select id from pids))
  )
 )
 select jsonb_build_object(
  'views',coalesce((select jsonb_agg(jsonb_build_object('created_at',created_at,'entity_type',entity_type,'entity_id',entity_id,'traffic_source',traffic_source,'device_type',device_type,'visitor_id',visitor_hash)) from relevant_views),'[]'::jsonb),
  'events',coalesce((select jsonb_agg(jsonb_build_object('created_at',created_at,'event_type',event_type,'entity_type',entity_type,'entity_id',entity_id)) from relevant_events),'[]'::jsonb),
  'followers',coalesce((select jsonb_agg(jsonb_build_object('created_at',created_at,'notify_push',notify_push,'notify_email',notify_email,'notify_telegram',notify_telegram)) from public.tournament_followers where competition_id=p_competition_id),'[]'::jsonb),
  'range_days',p_days,'generated_at',now()) into result;
 return result;
end $$;
