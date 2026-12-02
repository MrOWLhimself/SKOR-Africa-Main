-- Single matches must always have an owner, or they disappear from the organiser's dashboard and the organiser can't
-- manage lineups. "Fresher Female Final" was created outside the app (no created_by / organizer_id, email only).
-- 1) Before insert/update: fill a missing owner from the signed-in user, else from organizer_email (account lookup).
create or replace function private.single_match_fill_owner() returns trigger
language plpgsql security definer set search_path to '' as $$
declare uid uuid;
begin
  if new.created_by is null and nullif(trim(coalesce(new.organizer_id, '')), '') is null then
    uid := case when tg_op = 'INSERT' then auth.uid() end;
    if uid is null and nullif(trim(coalesce(new.organizer_email, '')), '') is not null then
      select u.id into uid from auth.users u where lower(u.email) = lower(trim(new.organizer_email)) limit 1;
    end if;
    if uid is not null then new.created_by := uid; new.organizer_id := uid::text; end if;
  elsif new.created_by is null then
    begin new.created_by := nullif(trim(new.organizer_id), '')::uuid; exception when others then null; end;
  elsif nullif(trim(coalesce(new.organizer_id, '')), '') is null then
    new.organizer_id := new.created_by::text;
  end if;
  return new;
end $$;
drop trigger if exists trg_00_single_match_fill_owner on public.single_match_events;
create trigger trg_00_single_match_fill_owner before insert or update of created_by, organizer_id, organizer_email on public.single_match_events
  for each row execute function private.single_match_fill_owner();

-- 2) Backfill existing single matches with no owner, and their linked match rows.
update public.single_match_events e set organizer_email = e.organizer_email where e.created_by is null or nullif(trim(coalesce(e.organizer_id, '')), '') is null;
update public.matches m set created_by = e.created_by, organizer_id = coalesce(m.organizer_id, e.created_by)
  from public.single_match_events e
 where m.single_match_event_id = e.id and e.created_by is not null and (m.created_by is null or m.organizer_id is null);

-- 3) Lineup access uses the same owner rule as everything else (owner, organiser email, or admin).
create or replace function public.single_match_lineup_access(p_event_id text) returns jsonb
language plpgsql stable security definer set search_path to '' as $function$
declare e public.single_match_events%rowtype; v_owner boolean;
begin
  select * into e from public.single_match_events where id = p_event_id;
  if not found or (select auth.uid()) is null then return jsonb_build_object('home', false, 'away', false, 'organizer', false); end if;
  v_owner := private.can_manage_single_match(p_event_id);
  return jsonb_build_object('organizer', v_owner,
    'home', v_owner or (e.home_club_id is not null and private.can_manage_club(e.home_club_id)),
    'away', v_owner or (e.away_club_id is not null and private.can_manage_club(e.away_club_id)));
end $function$;
