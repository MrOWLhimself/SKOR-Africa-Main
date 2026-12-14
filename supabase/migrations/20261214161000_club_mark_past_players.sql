-- Club managers move players to "past players" with a reason (graduated / transferred / left / retired),
-- one at a time from the edit dialog or in bulk at the end of a session.

do $$
declare d text := pg_get_functiondef('public.skor_club_edit_player'::regproc); before text;
begin
  if position('departure_reason' in d) > 0 then return; end if;
  before := d;
  d := replace(d, $a$'photo_url','status')$a$, $a$'photo_url','status','departure_reason')$a$);
  if d = before then raise exception 'skor_club_edit_player: patch step 1 did not apply'; end if;
  before := d;
  d := replace(d,
    $a$if v not in ('active','injured','released') then raise exception 'Status must be active, injured or released' using errcode = '22023'; end if;
    if v is distinct from lower(coalesce(r.status, '')) then d := d || jsonb_build_object('status', v); end if;$a$,
    $a$if v in ('graduated','transferred','left','retired') then d := d || jsonb_build_object('departure_reason', v); v := 'released'; end if;
    if v not in ('active','injured','released') then raise exception 'Status must be active, injured or released' using errcode = '22023'; end if;
    if v is distinct from lower(coalesce(r.status, '')) then d := d || jsonb_build_object('status', v); end if;
  end if;
  if p_changes ? 'departure_reason' and not d ? 'departure_reason' then
    v := lower(nullif(trim(coalesce(p_changes->>'departure_reason', '')), ''));
    if v is not null and v not in ('graduated','transferred','left','retired') then raise exception 'Reason must be graduated, transferred, left or retired' using errcode = '22023'; end if;
    if v is distinct from r.departure_reason then d := d || jsonb_build_object('departure_reason', v); end if;$a$);
  if d = before then raise exception 'skor_club_edit_player: patch step 2 did not apply'; end if;
  before := d;
  d := replace(d,
    $a$released_date = case when d->>'status' = 'released' then current_date when d->>'status' in ('active','injured') then null else released_date end$a$,
    $a$departure_reason = case when d->>'status' in ('active','injured') then null when d ? 'departure_reason' then d->>'departure_reason' else departure_reason end,
      released_date = case when d->>'status' = 'released' then coalesce(released_date, current_date) when d->>'status' in ('active','injured') then null else released_date end$a$);
  if d = before then raise exception 'skor_club_edit_player: patch step 3 did not apply'; end if;
  before := d;
  d := replace(d, $a$comp := (d - 'player_email' - 'status');$a$, $a$comp := (d - 'player_email' - 'status' - 'departure_reason');$a$);
  if d = before then raise exception 'skor_club_edit_player: patch step 4 did not apply'; end if;
  execute d;
end $$;

create or replace function public.skor_club_mark_past_players(p_club_id text, p_player_ids text[], p_reason text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_reason text := lower(trim(coalesce(p_reason, ''))); n int;
begin
  if not private.can_manage_club(p_club_id) then raise exception 'You do not manage this club' using errcode = '42501'; end if;
  if v_reason not in ('graduated','transferred','left','retired') then raise exception 'Reason must be graduated, transferred, left or retired' using errcode = '22023'; end if;
  if coalesce(array_length(p_player_ids, 1), 0) = 0 then return jsonb_build_object('updated', 0); end if;
  if array_length(p_player_ids, 1) > 300 then raise exception 'Select at most 300 players at a time' using errcode = '22023'; end if;
  update public.team_players set status = 'released', departure_reason = v_reason, released_date = coalesce(released_date, current_date)
   where club_id = p_club_id and id = any(p_player_ids) and lower(coalesce(status, '')) in ('active', 'injured', 'released');
  get diagnostics n = row_count;
  return jsonb_build_object('updated', n);
end $$;
revoke all on function public.skor_club_mark_past_players(text, text[], text) from public, anon;
grant execute on function public.skor_club_mark_past_players(text, text[], text) to authenticated;

-- team_players uses column-level SELECT grants; the leaving reason is public like released_date.
grant select (departure_reason) on public.team_players to anon, authenticated;
