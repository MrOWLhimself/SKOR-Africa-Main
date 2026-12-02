-- Matchday lineups follow the sport. Before: every tournament without players_on_field needed 11 starters and a
-- goalkeeper, so volleyball, basketball, handball, tennis... teams could not submit a lineup.

create or replace function private.lineup_rules_for_sport(p_sport text, p_players_on_field int default null) returns jsonb
language sql immutable set search_path to '' as $$
  select case
    when s in ('volleyball') then jsonb_build_object('side', 6, 'min', 6, 'max', 6, 'squad', 14, 'keeper', false)
    when s in ('beach volleyball') then jsonb_build_object('side', 2, 'min', 2, 'max', 2, 'squad', 2, 'keeper', false)
    when s in ('basketball') then jsonb_build_object('side', 5, 'min', 5, 'max', 5, 'squad', 12, 'keeper', false)
    when s in ('basketball 3x3') then jsonb_build_object('side', 3, 'min', 3, 'max', 3, 'squad', 4, 'keeper', false)
    when s in ('handball') then jsonb_build_object('side', 7, 'min', 7, 'max', 7, 'squad', 16, 'keeper', true)
    when s in ('futsal') then jsonb_build_object('side', 5, 'min', 5, 'max', 5, 'squad', 14, 'keeper', true)
    when s in ('hockey') then jsonb_build_object('side', 11, 'min', 11, 'max', 11, 'squad', 18, 'keeper', true)
    when s in ('netball') then jsonb_build_object('side', 7, 'min', 7, 'max', 7, 'squad', 12, 'keeper', false)
    when s in ('rugby') then jsonb_build_object('side', 15, 'min', 15, 'max', 15, 'squad', 23, 'keeper', false)
    when s in ('tennis', 'table tennis', 'badminton', 'squash') then jsonb_build_object('side', 1, 'min', 1, 'max', 2, 'squad', 2, 'keeper', false)
    when s in ('football', 'soccer', '') then jsonb_build_object('side', n, 'min', n, 'max', n,
      'squad', case when n >= 11 then 23 when n = 7 then 15 when n = 5 then 12 else n * 2 + 1 end, 'keeper', true)
    else jsonb_build_object('side', coalesce(p_players_on_field, 1), 'min', 1, 'max', coalesce(p_players_on_field, 30), 'squad', greatest(coalesce(p_players_on_field, 1) * 2 + 1, 2), 'keeper', false)
  end
  from (select lower(trim(coalesce(p_sport, ''))) s, coalesce(p_players_on_field, 11) n) x
$$;

create or replace function private.lineup_rules_for_match(p_match_id text) returns jsonb
language sql stable security definer set search_path to '' as $$
  select private.lineup_rules_for_sport(coalesce(nullif(m.sport, ''), t.sport), t.players_on_field)
  from public.matches m left join public.tournaments t on t.id = m.tournament_id where m.id = p_match_id
$$;

-- Players on court for football stays players_on_field (11 / 7 / 5); other sports use the sport.
create or replace function private.side_size_for_tournament(p_tournament text) returns integer
language sql stable security definer set search_path to '' as $$
  select coalesce((select coalesce(t.players_on_field, (private.lineup_rules_for_sport(t.sport, null) ->> 'side')::int)
    from public.tournaments t where t.id = p_tournament), 11)
$$;

create or replace function private.phase3_validate_players(p_match_id text, p_team_id text, p_players jsonb) returns jsonb
language plpgsql stable security definer set search_path to '' as $$
declare v_errors jsonb := '[]'::jsonb; v_total int; v_starters int; v_captains int; v_goalkeepers int; r jsonb := private.lineup_rules_for_match(p_match_id);
  v_min int; v_max int; v_squad int; v_label text;
begin
  if jsonb_typeof(p_players) <> 'array' then return jsonb_build_object('valid', false, 'errors', jsonb_build_array('Players must be an array.'), 'warnings', '[]'::jsonb); end if;
  v_min := (r ->> 'min')::int; v_max := (r ->> 'max')::int; v_squad := (r ->> 'squad')::int;
  select count(*), count(*) filter (where coalesce((x ->> 'is_starting')::boolean, false)), count(*) filter (where coalesce((x ->> 'is_captain')::boolean, false)),
         count(*) filter (where coalesce((x ->> 'is_goalkeeper')::boolean, false))
    into v_total, v_starters, v_captains, v_goalkeepers from jsonb_array_elements(p_players) x;
  v_label := case when v_min = 11 then 'Starting XI' when v_min = v_max then format('Starting %s', v_min) else 'Players' end;
  if v_total < v_min or v_total > v_squad then v_errors := v_errors || jsonb_build_array(format('Matchday squad requires between %s and %s players. You selected %s.', v_min, v_squad, v_total)); end if;
  if v_starters < v_min or v_starters > v_max then
    v_errors := v_errors || jsonb_build_array(case when v_min = v_max then format('%s requires %s players. You currently have %s.', v_label, v_min, v_starters)
      else format('Choose %s to %s starting players. You currently have %s.', v_min, v_max, v_starters) end);
  end if;
  if v_captains <> 1 and v_squad > 2 then v_errors := v_errors || jsonb_build_array('Select exactly one captain.'); end if;
  if coalesce((r ->> 'keeper')::boolean, false) and v_goalkeepers < 1 then v_errors := v_errors || jsonb_build_array('Select at least one goalkeeper in the starting lineup.'); end if;
  if exists (select 1 from jsonb_array_elements(p_players) x group by x ->> 'tournament_player_id' having count(*) > 1) then v_errors := v_errors || jsonb_build_array('The same player cannot be selected twice.'); end if;
  if exists (select 1 from jsonb_array_elements(p_players) x where nullif(x ->> 'jersey_number', '') is not null group by x ->> 'jersey_number' having count(*) > 1) then v_errors := v_errors || jsonb_build_array('Duplicate shirt numbers are not allowed.'); end if;
  if exists (select 1 from jsonb_array_elements(p_players) x
    join public.matches m on m.id = p_match_id
    left join public.tournament_players tp on tp.id = x ->> 'tournament_player_id'
    where tp.id is null or tp.team_id <> p_team_id or tp.tournament_id is distinct from m.tournament_id
      or lower(trim(coalesce(tp.status, ''))) in ('pending', 'pending_approval', 'submitted', 'rejected', 'declined', 'suspended', 'inactive', 'released', 'transferred_out')
      or lower(trim(coalesce(tp.registration_status, ''))) in ('pending', 'pending_approval', 'submitted', 'rejected', 'declined', 'suspended', 'inactive', 'released', 'transferred_out')
      or not (lower(trim(coalesce(tp.status, ''))) in ('active', 'approved', 'registered', 'confirmed', 'paid')
        or lower(trim(coalesce(tp.registration_status, ''))) in ('active', 'approved', 'registered', 'confirmed', 'paid')
        or (trim(coalesce(tp.status, '')) = '' and trim(coalesce(tp.registration_status, '')) = '')))
  then v_errors := v_errors || jsonb_build_array('Every player must be eligible and registered for this team and tournament. Pending, rejected or suspended players cannot be selected.'); end if;
  return jsonb_build_object('valid', jsonb_array_length(v_errors) = 0, 'errors', v_errors, 'warnings', '[]'::jsonb);
end $$;

-- The app reads the rules to label the lineup screen.
create or replace function public.skor_lineup_rules(p_match_id text) returns jsonb
language sql stable security definer set search_path to '' as $$ select private.lineup_rules_for_match(p_match_id) $$;
grant execute on function public.skor_lineup_rules(text) to anon, authenticated;
