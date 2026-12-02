alter table public.single_match_events
  add column if not exists home_lineup_status text not null default 'draft',
  add column if not exists away_lineup_status text not null default 'draft',
  add column if not exists home_lineup_submitted_at timestamptz,
  add column if not exists away_lineup_submitted_at timestamptz;

alter table public.single_match_events
  add constraint single_match_home_lineup_status_check check (home_lineup_status in ('draft','submitted')) not valid;
alter table public.single_match_events
  add constraint single_match_away_lineup_status_check check (away_lineup_status in ('draft','submitted')) not valid;

-- Previously entered lineups were already public, so retain their visibility.
update public.single_match_events e set
  home_lineup_status=case when exists(select 1 from public.single_match_lineups l where l.event_id=e.id and l.team_side='home') then 'submitted' else 'draft' end,
  away_lineup_status=case when exists(select 1 from public.single_match_lineups l where l.event_id=e.id and l.team_side='away') then 'submitted' else 'draft' end;

create or replace function public.single_match_lineup_access(p_event_id text)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare e public.single_match_events%rowtype; v_owner boolean;
begin
  select * into e from public.single_match_events where id=p_event_id;
  if not found or (select auth.uid()) is null then return jsonb_build_object('home',false,'away',false,'organizer',false); end if;
  v_owner := e.created_by=(select auth.uid()) or e.organizer_id=(select auth.uid())::text or private.current_user_is_admin();
  return jsonb_build_object('organizer',v_owner,
    'home',v_owner or (e.home_club_id is not null and private.can_manage_club(e.home_club_id)),
    'away',v_owner or (e.away_club_id is not null and private.can_manage_club(e.away_club_id)));
end $$;
revoke all on function public.single_match_lineup_access(text) from public, anon;
grant execute on function public.single_match_lineup_access(text) to authenticated;

drop policy if exists single_match_lineups_public_read on public.single_match_lineups;
create policy single_match_lineups_submitted_read on public.single_match_lineups for select to anon,authenticated
using (exists(select 1 from public.single_match_events e where e.id=event_id and e.is_public=true
  and ((team_side='home' and e.home_lineup_status='submitted') or (team_side='away' and e.away_lineup_status='submitted'))));

create policy single_match_lineups_club_write on public.single_match_lineups for all to authenticated
using (exists(select 1 from public.single_match_events e where e.id=event_id and
  ((team_side='home' and e.home_club_id is not null and private.can_manage_club(e.home_club_id))
    or (team_side='away' and e.away_club_id is not null and private.can_manage_club(e.away_club_id)))))
with check (exists(select 1 from public.single_match_events e where e.id=event_id and
  ((team_side='home' and e.home_club_id is not null and private.can_manage_club(e.home_club_id))
    or (team_side='away' and e.away_club_id is not null and private.can_manage_club(e.away_club_id)))));

create or replace function public.submit_single_match_lineup(p_event_id text,p_side text,p_status text default 'submitted')
returns jsonb language plpgsql security definer set search_path = '' as $$
declare e public.single_match_events%rowtype; v_access jsonb; v_count integer;
begin
  if p_side not in ('home','away') or p_status not in ('draft','submitted') then raise exception 'Invalid lineup side or status'; end if;
  select * into e from public.single_match_events where id=p_event_id for update;
  if not found then raise exception 'Single match not found'; end if;
  v_access := public.single_match_lineup_access(p_event_id);
  if not coalesce((v_access->>p_side)::boolean,false) then raise exception 'You cannot submit this team lineup'; end if;
  select count(*) into v_count from public.single_match_lineups where event_id=p_event_id and team_side=p_side;
  if p_status='submitted' and v_count=0 then raise exception 'Add players before submitting a lineup'; end if;
  if p_side='home' then
    update public.single_match_events set home_lineup_status=p_status,
      home_lineup_submitted_at=case when p_status='submitted' then now() else null end where id=p_event_id;
  else
    update public.single_match_events set away_lineup_status=p_status,
      away_lineup_submitted_at=case when p_status='submitted' then now() else null end where id=p_event_id;
  end if;
  return jsonb_build_object('side',p_side,'status',p_status,'players',v_count);
end $$;
revoke all on function public.submit_single_match_lineup(text,text,text) from public, anon;
grant execute on function public.submit_single_match_lineup(text,text,text) to authenticated;
