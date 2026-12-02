-- Club managers can re-edit player registrations:
--  * club squad (team_players): name, position, shirt, WhatsApp, email, photo, status; optionally copied to competition entries;
--  * competition entry (tournament_players): edited directly while the squad is open; after organiser approval the edit
--    becomes a change request the organiser approves or rejects.

create table if not exists public.tournament_player_change_requests (
  id uuid primary key default gen_random_uuid(),
  player_id text not null references public.tournament_players(id) on delete cascade,
  tournament_id text not null,
  team_id text,
  changes jsonb not null,
  previous jsonb not null default '{}'::jsonb,
  reason text,
  status text not null default 'pending' check (status in ('pending','approved','rejected','cancelled')),
  requested_by uuid default auth.uid(),
  review_note text,
  reviewed_by uuid,
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists tpcr_one_pending_per_player on public.tournament_player_change_requests (player_id) where status = 'pending';
create index if not exists tpcr_tournament_status on public.tournament_player_change_requests (tournament_id, status, created_at desc);
alter table public.tournament_player_change_requests enable row level security;
drop policy if exists tpcr_read on public.tournament_player_change_requests;
create policy tpcr_read on public.tournament_player_change_requests for select to authenticated using (
  private.can_manage_tournament(tournament_id) or private.can_manage_team(team_id)
  or private.can_manage_club((select t.club_id from public.teams t where t.id = team_id)));

-- Validate and normalise a set of competition-entry changes. Returns only the fields that actually change.
create or replace function private.competition_entry_changes(p public.tournament_players, p_changes jsonb)
returns jsonb language plpgsql stable security definer set search_path to '' as $$
declare d jsonb := '{}'::jsonb; shirt int; v text; prefix text;
begin
  if exists (select 1 from jsonb_object_keys(coalesce(p_changes, '{}'::jsonb)) k where k not in ('display_name','position','jersey_number','photo_url','player_phone')) then
    raise exception 'Unsupported player field' using errcode = '22023'; end if;
  if p_changes ? 'display_name' then
    v := regexp_replace(trim(coalesce(p_changes->>'display_name', '')), '\s+', ' ', 'g');
    if length(v) < 2 then raise exception 'Enter the player''s full name' using errcode = '22023'; end if;
    if v is distinct from p.display_name then d := d || jsonb_build_object('display_name', v); end if;
  end if;
  if p_changes ? 'position' then
    v := nullif(trim(coalesce(p_changes->>'position', '')), '');
    if v is distinct from p.position then d := d || jsonb_build_object('position', v); end if;
  end if;
  if p_changes ? 'jersey_number' then
    shirt := nullif(trim(coalesce(p_changes->>'jersey_number', '')), '')::int;
    if shirt is not null and (shirt < 1 or shirt > 999) then raise exception 'Shirt number must be between 1 and 999' using errcode = '22023'; end if;
    if shirt is not null and exists (select 1 from public.tournament_players x where x.team_id = p.team_id and x.tournament_id = p.tournament_id and x.id <> p.id
        and x.jersey_number = shirt and coalesce(lower(x.status), 'active') not in ('transferred_out','released','withdrawn','rejected','inactive')) then
      raise exception 'Shirt number % is already used in this squad', shirt using errcode = '23505'; end if;
    if shirt is distinct from p.jersey_number then d := d || jsonb_build_object('jersey_number', shirt); end if;
  end if;
  if p_changes ? 'player_phone' then
    v := regexp_replace(coalesce(p_changes->>'player_phone', ''), '[^0-9+]', '', 'g');
    if length(regexp_replace(v, '\D', '', 'g')) < 10 then raise exception 'Enter a valid WhatsApp number' using errcode = '22023'; end if;
    if v is distinct from p.player_phone then d := d || jsonb_build_object('player_phone', v); end if;
  end if;
  if p_changes ? 'photo_url' then
    v := nullif(trim(coalesce(p_changes->>'photo_url', '')), '');
    prefix := 'https://cqnvtzzenifzeojeotcx.supabase.co/storage/v1/object/public/uploads/';
    if v is not null and v is distinct from p.photo_url and left(v, length(prefix)) <> prefix then
      raise exception 'Upload the photo from SKOR' using errcode = '22023'; end if;
    if v is not null and v is distinct from p.photo_url then d := d || jsonb_build_object('photo_url', v); end if;
  end if;
  return d;
end $$;

create or replace function private.apply_competition_entry_changes(p_id text, d jsonb) returns void
language sql security definer set search_path to '' as $$
  update public.tournament_players set
    display_name = case when d ? 'display_name' then d->>'display_name' else display_name end,
    position = case when d ? 'position' then d->>'position' else position end,
    jersey_number = case when d ? 'jersey_number' then (d->>'jersey_number')::int else jersey_number end,
    player_phone = case when d ? 'player_phone' then d->>'player_phone' else player_phone end,
    photo_url = case when d ? 'photo_url' then d->>'photo_url' else photo_url end
  where id = p_id;
$$;

create or replace function private.competition_squad_locked(p_team_id text, p_tournament_id text) returns boolean
language sql stable security definer set search_path to '' as $$
  select exists (select 1 from public.team_registrations r where r.team_id = p_team_id and r.tournament_id = p_tournament_id and lower(coalesce(r.squad_submission_status, '')) = 'approved')
$$;

-- Edit one competition entry. Applied straight away while the squad is open (or by the organiser);
-- after approval it becomes a change request for the organiser.
create or replace function public.skor_edit_competition_entry(p_player_id text, p_changes jsonb, p_reason text default null)
returns jsonb language plpgsql security definer set search_path to '' as $$
declare p public.tournament_players; cid text; d jsonb; prev jsonb; organiser boolean; req uuid; tstatus text;
begin
  if auth.uid() is null then raise exception 'Sign in to edit this player' using errcode = '42501'; end if;
  select * into p from public.tournament_players where id = p_player_id;
  if p.id is null then raise exception 'Player entry not found' using errcode = 'P0002'; end if;
  select club_id into cid from public.teams where id = p.team_id;
  organiser := private.can_manage_tournament(p.tournament_id);
  if not (organiser or p.claimed_by_user_id = auth.uid() or p.user_id = auth.uid()::text or private.can_manage_team(p.team_id) or private.can_manage_club(cid) or private.phase2_has_club_permission(cid, 'lineups.prepare')) then
    raise exception 'You cannot edit this player entry' using errcode = '42501'; end if;
  select lower(coalesce(status, '')) into tstatus from public.tournaments where id = p.tournament_id;
  if tstatus in ('ended','completed','archived','cancelled') and not organiser then raise exception 'This competition has ended. Contact the organiser.' using errcode = '42501'; end if;
  d := private.competition_entry_changes(p, p_changes);
  if d = '{}'::jsonb then return jsonb_build_object('applied', false, 'requested', false, 'unchanged', true); end if;
  if organiser or not private.competition_squad_locked(p.team_id, p.tournament_id) then
    perform private.apply_competition_entry_changes(p.id, d);
    return jsonb_build_object('applied', true, 'requested', false, 'fields', (select jsonb_agg(k) from jsonb_object_keys(d) k));
  end if;
  select jsonb_object_agg(k, to_jsonb(p)->k) into prev from jsonb_object_keys(d) k;
  insert into public.tournament_player_change_requests as r (player_id, tournament_id, team_id, changes, previous, reason, requested_by)
  values (p.id, p.tournament_id, p.team_id, d, coalesce(prev, '{}'::jsonb), nullif(trim(coalesce(p_reason, '')), ''), auth.uid())
  on conflict (player_id) where status = 'pending'
  do update set changes = r.changes || excluded.changes, previous = excluded.previous || r.previous, reason = coalesce(excluded.reason, r.reason),
    requested_by = excluded.requested_by, updated_at = now()
  returning r.id into req;
  return jsonb_build_object('applied', false, 'requested', true, 'request_id', req);
end $$;
revoke all on function public.skor_edit_competition_entry(text, jsonb, text) from public, anon;
grant execute on function public.skor_edit_competition_entry(text, jsonb, text) to authenticated;

-- Organiser decision on a change request.
create or replace function public.skor_review_competition_change(p_request_id uuid, p_decision text, p_note text default null)
returns jsonb language plpgsql security definer set search_path to '' as $$
declare r public.tournament_player_change_requests; p public.tournament_players; d jsonb;
begin
  select * into r from public.tournament_player_change_requests where id = p_request_id for update;
  if r.id is null then raise exception 'Request not found' using errcode = 'P0002'; end if;
  if lower(coalesce(p_decision, '')) = 'cancel' then
    if not (r.requested_by = auth.uid() or private.can_manage_tournament(r.tournament_id)) then raise exception 'You cannot cancel this request' using errcode = '42501'; end if;
    update public.tournament_player_change_requests set status = 'cancelled', reviewed_at = now(), reviewed_by = auth.uid(), updated_at = now() where id = r.id and status = 'pending';
    return jsonb_build_object('status', 'cancelled');
  end if;
  if not private.can_manage_tournament(r.tournament_id) then raise exception 'Only the organiser can review this request' using errcode = '42501'; end if;
  if r.status <> 'pending' then raise exception 'This request was already %', r.status; end if;
  if lower(p_decision) = 'approve' then
    select * into p from public.tournament_players where id = r.player_id;
    d := private.competition_entry_changes(p, r.changes);
    if d <> '{}'::jsonb then perform private.apply_competition_entry_changes(p.id, d); end if;
    update public.tournament_player_change_requests set status = 'approved', review_note = nullif(trim(coalesce(p_note, '')), ''), reviewed_by = auth.uid(), reviewed_at = now(), updated_at = now() where id = r.id;
    return jsonb_build_object('status', 'approved');
  elsif lower(p_decision) = 'reject' then
    update public.tournament_player_change_requests set status = 'rejected', review_note = nullif(trim(coalesce(p_note, '')), ''), reviewed_by = auth.uid(), reviewed_at = now(), updated_at = now() where id = r.id;
    return jsonb_build_object('status', 'rejected');
  end if;
  raise exception 'Decision must be approve, reject or cancel' using errcode = '22023';
end $$;
revoke all on function public.skor_review_competition_change(uuid, text, text) from public, anon;
grant execute on function public.skor_review_competition_change(uuid, text, text) to authenticated;

-- Change requests for a competition (organiser) or one team (manager).
create or replace function public.skor_competition_change_requests(p_tournament_id text, p_team_id text default null, p_status text default 'pending')
returns jsonb language sql stable security definer set search_path to '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', r.id, 'player_id', r.player_id, 'team_id', r.team_id, 'team_name', t.name,
      'player_name', p.display_name, 'photo_url', p.photo_url, 'jersey_number', p.jersey_number, 'changes', r.changes, 'previous', r.previous,
      'reason', r.reason, 'status', r.status, 'review_note', r.review_note, 'created_at', r.created_at, 'updated_at', r.updated_at) order by r.created_at desc), '[]'::jsonb)
  from public.tournament_player_change_requests r
  join public.tournament_players p on p.id = r.player_id
  left join public.teams t on t.id = r.team_id
  where r.tournament_id = p_tournament_id and (p_team_id is null or r.team_id = p_team_id)
    and (p_status is null or r.status = p_status)
    and (private.can_manage_tournament(r.tournament_id) or private.can_manage_team(r.team_id) or private.can_manage_club(t.club_id));
$$;
revoke all on function public.skor_competition_change_requests(text, text, text) from public, anon;
grant execute on function public.skor_competition_change_requests(text, text, text) to authenticated;

-- Club squad edit, optionally copied to this player's competition entries for the club.
create or replace function public.skor_club_edit_player(p_club_id text, p_player_id text, p_changes jsonb, p_sync_competitions boolean default true)
returns jsonb language plpgsql security definer set search_path to '' as $$
declare r public.team_players; v text; shirt int; prefix text; d jsonb := '{}'::jsonb; e record; comp jsonb; applied int := 0; requested int := 0; skipped int := 0; res jsonb;
begin
  if not private.can_manage_club(p_club_id) then raise exception 'You do not manage this club' using errcode = '42501'; end if;
  select * into r from public.team_players where id = p_player_id and club_id = p_club_id for update;
  if r.id is null then raise exception 'Player not found in this club' using errcode = 'P0002'; end if;
  if exists (select 1 from jsonb_object_keys(coalesce(p_changes, '{}'::jsonb)) k where k not in ('display_name','position','jersey_number','player_phone','player_email','photo_url','status')) then
    raise exception 'Unsupported player field' using errcode = '22023'; end if;

  if p_changes ? 'display_name' then
    v := regexp_replace(trim(coalesce(p_changes->>'display_name', '')), '\s+', ' ', 'g');
    if length(v) < 2 then raise exception 'Enter the player''s full name' using errcode = '22023'; end if;
    if lower(v) <> lower(coalesce(r.display_name, '')) and exists (select 1 from public.team_players x where x.club_id = p_club_id and x.id <> r.id and lower(trim(x.display_name)) = lower(v)
        and lower(coalesce(x.status, 'active')) not in ('released','inactive','left','withdrawn','rejected')) then
      raise exception '% is already in your squad', v using errcode = '23505'; end if;
    if v is distinct from r.display_name then d := d || jsonb_build_object('display_name', v); end if;
  end if;
  if p_changes ? 'position' then
    v := nullif(trim(coalesce(p_changes->>'position', '')), '');
    if v is distinct from r.position then d := d || jsonb_build_object('position', v); end if;
  end if;
  if p_changes ? 'jersey_number' then
    shirt := nullif(trim(coalesce(p_changes->>'jersey_number', '')), '')::int;
    if shirt is not null and (shirt < 0 or shirt > 99) then raise exception 'Shirt number must be 0-99' using errcode = '22023'; end if;
    if shirt is not null and exists (select 1 from public.team_players x where x.club_id = p_club_id and x.id <> r.id and x.jersey_number = shirt
        and lower(coalesce(x.status, 'active')) in ('active','injured')) then
      raise exception 'Shirt number % is already used in your squad', shirt using errcode = '23505'; end if;
    if shirt is distinct from r.jersey_number then d := d || jsonb_build_object('jersey_number', shirt); end if;
  end if;
  if p_changes ? 'player_phone' then
    v := regexp_replace(coalesce(p_changes->>'player_phone', ''), '[^0-9+]', '', 'g');
    if length(regexp_replace(v, '\D', '', 'g')) < 10 then raise exception 'A valid phone (WhatsApp) number is required' using errcode = '22023'; end if;
    if v is distinct from r.player_phone then d := d || jsonb_build_object('player_phone', v); end if;
  end if;
  if p_changes ? 'player_email' then
    v := nullif(lower(trim(coalesce(p_changes->>'player_email', ''))), '');
    if v is null or v !~ '^[^@\s]+@[^@\s]+\.[a-z]{2,}$' then raise exception 'A valid email address is required' using errcode = '22023'; end if;
    if v is distinct from lower(coalesce(r.player_email, '')) and exists (select 1 from public.team_players x where x.club_id = p_club_id and x.id <> r.id and lower(x.player_email) = v
        and lower(coalesce(x.status, 'active')) not in ('released','inactive','left','withdrawn','rejected')) then
      raise exception 'Another player in your squad uses this email' using errcode = '23505'; end if;
    if v is distinct from r.player_email then d := d || jsonb_build_object('player_email', v); end if;
  end if;
  if p_changes ? 'photo_url' then
    v := nullif(trim(coalesce(p_changes->>'photo_url', '')), '');
    prefix := 'https://cqnvtzzenifzeojeotcx.supabase.co/storage/v1/object/public/uploads/';
    if v is null then raise exception 'A player photo is required' using errcode = '22023'; end if;
    if v is distinct from r.photo_url and left(v, length(prefix)) <> prefix then raise exception 'Upload the photo from SKOR' using errcode = '22023'; end if;
    if v is distinct from r.photo_url then d := d || jsonb_build_object('photo_url', v); end if;
  end if;
  if p_changes ? 'status' then
    v := lower(nullif(trim(coalesce(p_changes->>'status', '')), ''));
    if v not in ('active','injured','released') then raise exception 'Status must be active, injured or released' using errcode = '22023'; end if;
    if v is distinct from lower(coalesce(r.status, '')) then d := d || jsonb_build_object('status', v); end if;
  end if;

  if d <> '{}'::jsonb then
    update public.team_players set
      display_name = case when d ? 'display_name' then d->>'display_name' else display_name end,
      position = case when d ? 'position' then d->>'position' else position end,
      jersey_number = case when d ? 'jersey_number' then (d->>'jersey_number')::int else jersey_number end,
      player_phone = case when d ? 'player_phone' then d->>'player_phone' else player_phone end,
      player_email = case when d ? 'player_email' then d->>'player_email' else player_email end,
      photo_url = case when d ? 'photo_url' then d->>'photo_url' else photo_url end,
      status = case when d ? 'status' then d->>'status' else status end,
      released_date = case when d->>'status' = 'released' then current_date when d->>'status' in ('active','injured') then null else released_date end
    where id = r.id;
  end if;

  -- Copy name, position, shirt, phone and photo to this player's competition entries for the club (ongoing competitions only).
  comp := (d - 'player_email' - 'status');
  if p_sync_competitions and comp <> '{}'::jsonb then
    for e in
      select tp.id from public.tournament_players tp
      join public.teams t on t.id = tp.team_id
      join public.tournaments tr on tr.id = tp.tournament_id
      where t.club_id = p_club_id
        and (tp.team_player_id = r.id or (r.profile_id is not null and tp.profile_id = r.profile_id))
        and coalesce(lower(tp.status), 'active') not in ('transferred_out','released','withdrawn','rejected','inactive')
        and lower(coalesce(tr.status, '')) not in ('ended','completed','archived','cancelled')
    loop
      begin
        res := public.skor_edit_competition_entry(e.id, comp, 'Updated from the club squad');
        if coalesce((res->>'applied')::boolean, false) then applied := applied + 1;
        elsif coalesce((res->>'requested')::boolean, false) then requested := requested + 1; end if;
      exception when others then skipped := skipped + 1;
      end;
    end loop;
  end if;
  return jsonb_build_object('updated', d <> '{}'::jsonb, 'fields', (select coalesce(jsonb_agg(k), '[]'::jsonb) from jsonb_object_keys(d) k),
    'competitions_updated', applied, 'competitions_requested', requested, 'competitions_skipped', skipped);
end $$;
revoke all on function public.skor_club_edit_player(text, text, jsonb, boolean) from public, anon;
grant execute on function public.skor_club_edit_player(text, text, jsonb, boolean) to authenticated;
