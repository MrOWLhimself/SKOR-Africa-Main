-- Club squad: one row per real player (team_players stores a copy per competition entry), and safe add/update
-- for club managers (players table is admin/self-only, so the old Add Player form failed for managers).
create or replace function private.club_squad_json(p_club_id text)
returns jsonb language sql stable security definer set search_path to '' as $function$
  select coalesce(jsonb_agg(to_jsonb(z) - 'k' order by z.inactive, z.jersey_number nulls last, z.display_name), '[]'::jsonb) from (
    select distinct on (coalesce(tp.profile_id, tp.player_id, lower(trim(tp.display_name))))
      coalesce(tp.profile_id, tp.player_id, lower(trim(tp.display_name))) k,
      tp.id, tp.display_name, tp.jersey_number, tp.position, tp.status, tp.photo_url, tp.profile_id,
      nullif(tp.player_phone, '') is not null has_phone,
      lower(coalesce(tp.status, 'active')) in ('released','inactive','left','withdrawn') inactive,
      (select coalesce(sum(x.goals),0) from public.team_players x where x.club_id = p_club_id
         and coalesce(x.profile_id, x.player_id, lower(trim(x.display_name))) = coalesce(tp.profile_id, tp.player_id, lower(trim(tp.display_name)))) goals,
      (select coalesce(sum(x.appearances),0) from public.team_players x where x.club_id = p_club_id
         and coalesce(x.profile_id, x.player_id, lower(trim(x.display_name))) = coalesce(tp.profile_id, tp.player_id, lower(trim(tp.display_name)))) appearances
    from public.team_players tp where tp.club_id = p_club_id
    order by coalesce(tp.profile_id, tp.player_id, lower(trim(tp.display_name))), tp.created_at desc nulls last
  ) z;
$function$;

create or replace function public.skor_club_add_player(p_club_id text, p_name text, p_phone text, p_position text default null,
  p_jersey integer default null, p_email text default null)
returns jsonb language plpgsql security definer set search_path to '' as $function$
declare v_name text := nullif(trim(p_name), ''); v_phone text := regexp_replace(coalesce(p_phone, ''), '[^0-9+]', '', 'g'); r public.team_players;
begin
  if not private.can_manage_club(p_club_id) then raise exception 'You do not manage this club' using errcode='42501'; end if;
  if v_name is null or length(v_name) < 2 then raise exception 'Player name is required' using errcode='22023'; end if;
  if length(regexp_replace(v_phone, '\D', '', 'g')) < 10 then raise exception 'A valid WhatsApp number is required' using errcode='22023'; end if;
  if p_jersey is not null and (p_jersey < 0 or p_jersey > 99) then raise exception 'Shirt number must be 0-99' using errcode='22023'; end if;
  if exists (select 1 from public.team_players x where x.club_id = p_club_id and lower(trim(x.display_name)) = lower(v_name)
               and lower(coalesce(x.status,'active')) not in ('released','inactive','left','withdrawn')) then
    raise exception '% is already in your squad', v_name using errcode='23505'; end if;
  insert into public.team_players (club_id, display_name, player_phone, player_email, position, jersey_number, status, source, joined_date, created_by)
  values (p_club_id, v_name, v_phone, nullif(lower(trim(p_email)), ''), nullif(trim(p_position), ''), p_jersey, 'active', 'manager_added', current_date, (select auth.uid()))
  returning * into r;
  return jsonb_build_object('id', r.id, 'display_name', r.display_name);
end $function$;

create or replace function public.skor_club_update_player(p_club_id text, p_player_id text, p_jersey integer default null,
  p_position text default null, p_status text default null)
returns jsonb language plpgsql security definer set search_path to '' as $function$
declare v_key text; n int;
begin
  if not private.can_manage_club(p_club_id) then raise exception 'You do not manage this club' using errcode='42501'; end if;
  if p_status is not null and lower(p_status) not in ('active','released','injured') then raise exception 'Unknown status' using errcode='22023'; end if;
  select coalesce(profile_id, player_id, lower(trim(display_name))) into v_key from public.team_players where id = p_player_id and club_id = p_club_id;
  if v_key is null then raise exception 'Player not found in this club' using errcode='P0002'; end if;
  -- Club-level edit: applies to every copy of this player held by the club.
  update public.team_players x set
    jersey_number = coalesce(p_jersey, x.jersey_number),
    position = coalesce(nullif(trim(p_position), ''), x.position),
    status = coalesce(lower(p_status), x.status),
    released_date = case when lower(p_status) = 'released' then current_date when lower(p_status) = 'active' then null else x.released_date end
  where x.club_id = p_club_id and coalesce(x.profile_id, x.player_id, lower(trim(x.display_name))) = v_key;
  get diagnostics n = row_count;
  return jsonb_build_object('updated', n);
end $function$;

revoke all on function private.club_squad_json(text) from public, anon, authenticated;
revoke all on function public.skor_club_add_player(text,text,text,text,integer,text) from public, anon;
revoke all on function public.skor_club_update_player(text,text,integer,text,text) from public, anon;
grant execute on function public.skor_club_add_player(text,text,text,text,integer,text) to authenticated;
grant execute on function public.skor_club_update_player(text,text,integer,text,text) to authenticated;

-- Hub uses the deduplicated squad.
do $$ declare d text; begin
  d := pg_get_functiondef('public.skor_club_hub(text)'::regprocedure);
  d := regexp_replace(d, $re$'squad', coalesce\(\(select jsonb_agg.*?from public\.team_players tp where tp\.club_id = p_club_id or tp\.team_id = p_club_id\), '\[\]'::jsonb\),$re$,
                      $rp$'squad', private.club_squad_json(p_club_id),$rp$);
  if position('private.club_squad_json' in d) = 0 then raise exception 'squad patch did not apply'; end if;
  execute d;
end $$;
