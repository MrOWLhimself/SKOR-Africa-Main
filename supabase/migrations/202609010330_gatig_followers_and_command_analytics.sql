alter table public.tournament_followers add column if not exists game_id uuid references public.multi_sport_games(id) on delete cascade;

create unique index if not exists tournament_followers_game_user_uq
  on public.tournament_followers(game_id,user_id)
  where game_id is not null;

create index if not exists tournament_followers_game_idx
  on public.tournament_followers(game_id,created_at desc)
  where game_id is not null;

create or replace function public.claim_my_gatig_athlete_registration()
returns jsonb
language plpgsql
security definer
set search_path to 'public','private','auth'
as $function$
declare
  uid uuid:=auth.uid();
  em text:=lower(coalesce(auth.jwt()->>'email',''));
  n int:=0;
  g_id uuid;
  athlete_name text;
begin
  if uid is null then raise exception 'Authentication required'; end if;
  if em='' then raise exception 'Verified email required'; end if;
  select g.id into g_id from public.multi_sport_games g where g.slug='gatig-2026' limit 1;
  if g_id is null then raise exception 'GATIG 2026 not found'; end if;

  update public.game_athletes a
  set profile_id=uid::text,email_verified_at=coalesce(a.email_verified_at,now()),updated_at=now()
  where a.game_id=g_id and lower(trim(a.email))=em and (a.profile_id is null or a.profile_id=uid::text);
  get diagnostics n=row_count;

  select a.full_name into athlete_name
  from public.game_athletes a
  where a.game_id=g_id and lower(trim(a.email))=em and a.profile_id=uid::text
  order by a.created_at desc nulls last limit 1;

  update public.sport_people sp set user_id=uid::text,updated_at=now()
  where sp.email_normalized=em and (sp.user_id is null or sp.user_id=uid::text);

  if n>0 or athlete_name is not null then
    insert into public.tournament_followers(
      game_id,user_id,follower_email,follower_name,user_email,user_name,
      notify_push,notify_email,notify_telegram,notify_goals,notify_halftime,notify_fulltime,notify_live,updated_at
    ) values (
      g_id,uid::text,em,athlete_name,em,athlete_name,true,false,false,true,true,true,true,now()
    )
    on conflict (game_id,user_id) where game_id is not null
    do update set follower_email=excluded.follower_email,
                  follower_name=coalesce(excluded.follower_name,public.tournament_followers.follower_name),
                  user_email=excluded.user_email,
                  user_name=coalesce(excluded.user_name,public.tournament_followers.user_name),
                  updated_at=now();
  end if;

  return jsonb_build_object('linked',n>0,'registrations_linked',n,'gatig_following',(n>0 or athlete_name is not null));
end
$function$;

create or replace function public.gatig_command_analytics()
returns jsonb
language plpgsql
security definer
set search_path to 'public','private'
as $function$
declare g_id uuid; result jsonb;
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  select id into g_id from public.multi_sport_games where slug='gatig-2026' limit 1;
  if g_id is null then raise exception 'GATIG 2026 not found'; end if;
  if not private.can_manage_game(g_id) then raise exception 'Games management access required'; end if;

  with scoped_events as (
    select * from public.analytics_events e
    where coalesce(e.page_path,'') like '/gatig%'
       or (e.entity_id=g_id::text and coalesce(e.entity_type,'') in ('game','multi_sport_game','gatig'))
  ), inst as (
    select i.id,i.name,i.short_name,
      count(a.id)::int as registered,
      count(a.id) filter (where nullif(trim(a.profile_id),'') is not null)::int as verified_accounts,
      count(a.id) filter (where lower(coalesce(a.school_verification_status,'')) in ('approved','verified'))::int as school_verified,
      count(a.id) filter (where lower(coalesce(a.accreditation_status,''))='issued')::int as accredited,
      count(distinct tf.user_id) filter (where tf.game_id=g_id)::int as followers
    from public.game_institutions i
    left join public.game_athletes a on a.game_id=i.game_id and a.institution_id=i.id
    left join public.tournament_followers tf on tf.game_id=i.game_id and tf.user_id=a.profile_id
    where i.game_id=g_id
    group by i.id,i.name,i.short_name
  )
  select jsonb_build_object(
    'game_id',g_id,
    'registered_athletes',(select count(*) from public.game_athletes where game_id=g_id),
    'verified_accounts',(select count(*) from public.game_athletes where game_id=g_id and nullif(trim(profile_id),'') is not null),
    'followers',(select count(*) from public.tournament_followers where game_id=g_id),
    'active_users_today',(select count(distinct coalesce(nullif(user_id,''),nullif(visitor_id,''),nullif(session_id,''))) from scoped_events where created_at>=current_date),
    'page_views',(select count(*) from scoped_events where lower(coalesce(event_type,'')) in ('page_view','pageview','view') or lower(coalesce(event_type,'')) like '%page%'),
    'events_tracked',(select count(*) from scoped_events),
    'unique_visitors',(select count(distinct coalesce(nullif(user_id,''),nullif(visitor_id,''),nullif(session_id,''))) from scoped_events),
    'returning_visitors',(select count(*) from (select coalesce(nullif(user_id,''),nullif(visitor_id,''),nullif(session_id,'')) k from scoped_events group by 1 having count(*)>1) q where k is not null),
    'prediction_events',(select count(*) from scoped_events where lower(coalesce(event_type,'')) like '%predict%' or lower(coalesce(page_path,'')) like '/gatig/predict%'),
    'registration_events',(select count(*) from scoped_events where lower(coalesce(page_path,'')) like '/gatig/register%'),
    'institutions',(select coalesce(jsonb_agg(to_jsonb(inst) order by registered desc, short_name),'[]'::jsonb) from inst),
    'top_pages',(select coalesce(jsonb_agg(jsonb_build_object('path',page_path,'views',views) order by views desc),'[]'::jsonb) from (select page_path,count(*)::int views from scoped_events where nullif(page_path,'') is not null group by page_path order by count(*) desc limit 10) p),
    'devices',(select coalesce(jsonb_agg(jsonb_build_object('device',device_type,'events',events) order by events desc),'[]'::jsonb) from (select coalesce(nullif(device_type,''),'unknown') device_type,count(*)::int events from scoped_events group by 1 order by count(*) desc limit 8) d),
    'traffic_sources',(select coalesce(jsonb_agg(jsonb_build_object('source',traffic_source,'events',events) order by events desc),'[]'::jsonb) from (select coalesce(nullif(traffic_source,''),'direct') traffic_source,count(*)::int events from scoped_events group by 1 order by count(*) desc limit 8) t)
  ) into result;
  return result;
end
$function$;

revoke all on function public.gatig_command_analytics() from public, anon;
grant execute on function public.gatig_command_analytics() to authenticated;
