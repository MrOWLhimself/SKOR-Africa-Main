create or replace function public.track_public_tournament_page_view(
  p_tournament_id text,
  p_session_id text,
  p_page_section text default 'overview',
  p_referrer text default 'direct',
  p_device_type text default 'mobile',
  p_viewed_at timestamptz default now()
) returns text
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_id text;
  v_user uuid := auth.uid();
begin
  if p_tournament_id is null or length(trim(p_tournament_id)) = 0 then raise exception 'tournament_id is required'; end if;
  if p_session_id is null or length(trim(p_session_id)) = 0 or length(p_session_id) > 200 then raise exception 'valid session_id is required'; end if;
  if not exists (select 1 from public.tournaments t where t.id = p_tournament_id) then raise exception 'tournament not found'; end if;
  insert into public.tournament_page_views (tournament_id,user_id,is_anonymous,session_id,page_section,referrer,device_type,viewed_at,created_by)
  values (p_tournament_id, case when v_user is null then null else v_user::text end, v_user is null, left(p_session_id,200), left(coalesce(nullif(trim(p_page_section),''),'overview'),80), left(coalesce(nullif(trim(p_referrer),''),'direct'),120), left(coalesce(nullif(trim(p_device_type),''),'unknown'),40), coalesce(p_viewed_at,now())::text, v_user)
  returning id into v_id;
  return v_id;
end;
$$;

create or replace function public.update_public_tournament_page_view_time(p_view_id text,p_session_id text,p_seconds numeric) returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if p_view_id is null or p_session_id is null or p_seconds is null or p_seconds < 0 then return false; end if;
  update public.tournament_page_views set time_spent_seconds=least(p_seconds,86400), updated_at=now() where id=p_view_id and session_id=p_session_id;
  return found;
end;
$$;

revoke all on function public.track_public_tournament_page_view(text,text,text,text,text,timestamptz) from public;
revoke all on function public.update_public_tournament_page_view_time(text,text,numeric) from public;
grant execute on function public.track_public_tournament_page_view(text,text,text,text,text,timestamptz) to anon, authenticated;
grant execute on function public.update_public_tournament_page_view_time(text,text,numeric) to anon, authenticated;
