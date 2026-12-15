-- Phase 3: lineups and team registration read the football format.
--
-- * football_formats gains registration_min / registration_max (registered players per team).
--   When an organiser sets a (non-legacy) format, untouched registration limits follow it;
--   organisers can change them any time with skor_set_registration_limits.
-- * Lineup validation words its messages from the format ("Pick 4 starters including a
--   goalkeeper") and uses the format's squad minimum.
-- * Lineup drafts keep each starter's pitch position, and the chosen outfield shape is saved
--   on the submission (skor_set_lineup_shape).
--
-- Existing competitions: every one is legacy or 11-a-side, and their squad minimum equals the
-- players on the pitch, so validation results are unchanged (only the wording differs).
--
-- Rollback:
--   restore private.phase3_validate_players, public.save_matchday_squad_draft and
--     public.skor_set_competition_format from audit_logs (FORMAT_LINEUPS_INSTALLED, old_value);
--   drop function public.skor_set_registration_limits(text,int,int), public.skor_set_lineup_shape(text,text,text);
--   alter table public.match_lineup_submissions drop column formation;
--   alter table public.football_formats drop column registration_min, drop column registration_max;

alter table public.football_formats
  add column if not exists registration_min int check (registration_min between 1 and 100),
  add column if not exists registration_max int check (registration_max between 1 and 100);

update public.football_formats f set registration_min = v.mn, registration_max = v.mx
from (values ('3s',3,8),('4s',4,10),('5s',5,12),('6s',6,14),('7s',7,16),('8s',8,18),('9s',9,20),('11s',11,30),('futsal',5,14)) v(code,mn,mx)
where f.code = v.code;

alter table public.match_lineup_submissions add column if not exists formation text
  check (formation is null or formation ~ '^[0-9](-[0-9]){0,3}$');

do $$
begin
  insert into public.audit_logs (action_type, entity_type, entity_id, summary, old_value, new_value)
  values ('FORMAT_LINEUPS_INSTALLED', 'system', 'football_formats',
    'Lineups and registration limits read the football format',
    jsonb_build_object(
      'phase3_validate_players', pg_get_functiondef('private.phase3_validate_players(text,text,jsonb)'::regprocedure),
      'save_matchday_squad_draft', pg_get_functiondef('public.save_matchday_squad_draft(text,text,jsonb,integer)'::regprocedure),
      'skor_set_competition_format', pg_get_functiondef('public.skor_set_competition_format(text,text,jsonb,text)'::regprocedure)),
    '{}'::jsonb);
end $$;

-- Lineup drafts keep pitch positions (x/y, 0-100) for the small-pitch builder.
do $$
declare d text; n text;
begin
  d := pg_get_functiondef('public.save_matchday_squad_draft(text,text,jsonb,integer)'::regprocedure);
  n := replace(d, 'is_goalkeeper,bench_order,order_index,created_by)', 'is_goalkeeper,bench_order,order_index,created_by,position_x,position_y)');
  n := replace(n, 'nullif(x->>''bench_order'','''')::integer,ord-1,auth.uid() from',
    'nullif(x->>''bench_order'','''')::integer,ord-1,auth.uid(),least(100,greatest(0,nullif(x->>''position_x'','''')::numeric)),least(100,greatest(0,nullif(x->>''position_y'','''')::numeric)) from');
  if position('position_x,position_y)' in n) = 0 or position('''position_y''' in n) = 0 then
    raise exception 'save_matchday_squad_draft did not match the expected text';
  end if;
  execute n;
end $$;

create or replace function private.phase3_validate_players(p_match_id text, p_team_id text, p_players jsonb)
returns jsonb language plpgsql stable security definer set search_path to '' as $$
declare v_errors jsonb := '[]'::jsonb; v_total int; v_starters int; v_captains int; v_goalkeepers int; r jsonb := private.lineup_rules_for_match(p_match_id);
  v_min int; v_max int; v_squad int; v_squad_min int; v_label text; v_keeper boolean; v_football boolean;
begin
  if jsonb_typeof(p_players) <> 'array' then return jsonb_build_object('valid', false, 'errors', jsonb_build_array('Players must be an array.'), 'warnings', '[]'::jsonb); end if;
  v_min := (r ->> 'min')::int; v_max := (r ->> 'max')::int; v_squad := (r ->> 'squad')::int;
  v_squad_min := coalesce((r ->> 'squad_min')::int, v_min);
  v_keeper := coalesce((r ->> 'keeper')::boolean, false);
  v_football := r ? 'code';
  select count(*), count(*) filter (where coalesce((x ->> 'is_starting')::boolean, false)), count(*) filter (where coalesce((x ->> 'is_captain')::boolean, false)),
         count(*) filter (where coalesce((x ->> 'is_goalkeeper')::boolean, false) and coalesce((x ->> 'is_starting')::boolean, false))
    into v_total, v_starters, v_captains, v_goalkeepers from jsonb_array_elements(p_players) x;
  v_label := case when v_min = 11 then 'Starting XI' when v_min = v_max then format('Starting %s', v_min) else 'Players' end;
  if v_total < v_squad_min or v_total > v_squad then
    v_errors := v_errors || jsonb_build_array(format('Pick a matchday squad of %s to %s players. You selected %s.', v_squad_min, v_squad, v_total));
  end if;
  if v_starters < v_min or v_starters > v_max then
    v_errors := v_errors || jsonb_build_array(case
      when v_football and v_min = v_max then format('Pick %s starters%s. You have %s.', v_min, case when v_keeper then ' including a goalkeeper' else '' end, v_starters)
      when v_min = v_max then format('%s requires %s players. You currently have %s.', v_label, v_min, v_starters)
      else format('Choose %s to %s starting players. You currently have %s.', v_min, v_max, v_starters) end);
  end if;
  if v_captains <> 1 and v_squad > 2 then v_errors := v_errors || jsonb_build_array('Select exactly one captain.'); end if;
  if v_keeper and v_goalkeepers < 1 then v_errors := v_errors || jsonb_build_array('Mark one of your starters as the goalkeeper.'); end if;
  if v_football and not coalesce((r ->> 'legacy')::boolean, false) and v_keeper and v_goalkeepers > 1 then v_errors := v_errors || jsonb_build_array('Only one starter can be the goalkeeper.'); end if;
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

-- Saved outfield shape for the small-pitch lineup builder.
create or replace function public.skor_set_lineup_shape(p_match text, p_team text, p_shape text)
returns jsonb language plpgsql security definer set search_path to '' as $$
declare s public.match_lineup_submissions%rowtype;
begin
  if auth.uid() is null or not private.phase3_can_prepare_lineup(p_match, p_team) then raise exception 'You do not manage this team' using errcode = '42501'; end if;
  if p_shape is not null and p_shape !~ '^[0-9](-[0-9]){0,3}$' then raise exception 'Shape must look like 2-1 or 1-1-1'; end if;
  select * into s from public.match_lineup_submissions where match_id = p_match and team_id = p_team for update;
  if s.id is null then raise exception 'Save the lineup draft first'; end if;
  if upper(s.status) not in ('DRAFT','CHANGES_REQUESTED','REJECTED','SUBMITTED') then raise exception 'This lineup can no longer be edited'; end if;
  update public.match_lineup_submissions set formation = p_shape, updated_at = now() where id = s.id;
  return jsonb_build_object('success', true, 'formation', p_shape);
end $$;
revoke all on function public.skor_set_lineup_shape(text, text, text) from public, anon;
grant execute on function public.skor_set_lineup_shape(text, text, text) to authenticated;

-- Registered players per team. Organisers can change these at any time.
create or replace function public.skor_set_registration_limits(p_tournament text, p_min int, p_max int)
returns jsonb language plpgsql security definer set search_path to '' as $$
declare t public.tournaments;
begin
  if auth.uid() is null or not private.can_manage_tournament(p_tournament) then raise exception 'Organiser access required' using errcode = '42501'; end if;
  select * into t from public.tournaments where id = p_tournament;
  if t.id is null then raise exception 'Competition not found'; end if;
  if p_min is null or p_max is null or p_min < 1 or p_max > 100 or p_min > p_max then
    raise exception 'Registered players per team: the minimum must be 1 or more, the maximum 100 or fewer, and the minimum no higher than the maximum';
  end if;
  update public.tournaments set min_players_per_team = p_min, max_players_per_team = p_max where id = p_tournament;
  insert into public.audit_logs (action_type, entity_type, entity_id, tournament_id, competition_id, performed_by, performed_by_role, old_value, new_value, summary)
  values ('REGISTRATION_LIMITS_CHANGED', 'tournament', t.id, t.id, t.competition_id, auth.uid(),
    case when public.is_super_admin() then 'super_admin' else 'organiser' end,
    jsonb_build_object('min_players_per_team', t.min_players_per_team, 'max_players_per_team', t.max_players_per_team),
    jsonb_build_object('min_players_per_team', p_min, 'max_players_per_team', p_max),
    'Registered players per team changed by organiser');
  return jsonb_build_object('min_players_per_team', p_min, 'max_players_per_team', p_max);
end $$;
revoke all on function public.skor_set_registration_limits(text, int, int) from public, anon;
grant execute on function public.skor_set_registration_limits(text, int, int) to authenticated;

-- Setting a format also sets registration limits that the organiser has not changed
-- (still the table defaults 7-25, empty, or the previous format's defaults).
create or replace function public.skor_set_competition_format(p_tournament text, p_code text, p_overrides jsonb default '{}'::jsonb, p_reason text default null)
returns jsonb language plpgsql security definer set search_path to '' as $$
declare t public.tournaments; allowed text[] := array['players_on_field','goalkeeper_mode','squad_min','squad_max','default_subs','sub_mode','max_subs',
  'reentry_allowed','offside','sin_bin_minutes','red_card_replacement','formations','penalty_takers'];
  clean jsonb; k text; f public.football_formats; prev public.football_formats; untouched boolean;
begin
  if auth.uid() is null or not private.can_manage_tournament(p_tournament) then raise exception 'Organiser access required' using errcode = '42501'; end if;
  select * into t from public.tournaments where id = p_tournament;
  if t.id is null then raise exception 'Competition not found'; end if;
  select * into f from public.football_formats where code = p_code;
  if f.code is null then raise exception 'Unknown format %', p_code; end if;
  select * into prev from public.football_formats where code = t.football_format_code;
  clean := '{}'::jsonb;
  for k in select jsonb_object_keys(coalesce(p_overrides, '{}'::jsonb)) loop
    if k = any(allowed) then clean := clean || jsonb_build_object(k, p_overrides -> k); end if;
  end loop;
  if p_code = 'custom' and not clean ? 'players_on_field' then raise exception 'A custom format needs the number of players on the pitch'; end if;
  if clean ? 'players_on_field' and (clean->>'players_on_field')::int not between 3 and 11 then raise exception 'Players on the pitch must be 3 to 11'; end if;
  if clean ? 'squad_max' and (clean->>'squad_max')::int > coalesce(f.squad_max_cap, 40) then raise exception 'Squad can be at most % for %', f.squad_max_cap, f.name; end if;
  if clean ? 'sub_mode' and clean->>'sub_mode' not in ('limited','rolling') then raise exception 'Substitution mode must be limited or rolling'; end if;
  if clean ? 'goalkeeper_mode' and clean->>'goalkeeper_mode' not in ('required','optional','none') then raise exception 'Goalkeeper must be required, optional or none'; end if;
  if clean ? 'penalty_takers' and clean->>'penalty_takers' not in ('on_pitch','squad') then raise exception 'Shootout takers must be on_pitch or squad'; end if;
  if clean ? 'sub_mode' then clean := clean || jsonb_build_object('reentry_allowed', clean->>'sub_mode' = 'rolling'); end if;
  if nullif(trim(coalesce(p_reason, '')), '') is not null and public.is_super_admin() then
    perform set_config('skor.format_change_reason', p_reason, true);
  end if;
  untouched := t.min_players_per_team is null or t.max_players_per_team is null
    or (t.min_players_per_team = 7 and t.max_players_per_team = 25)
    or (prev.code is not null and t.min_players_per_team is not distinct from prev.registration_min and t.max_players_per_team is not distinct from prev.registration_max);
  update public.tournaments set football_format_code = p_code, format_overrides = clean,
    min_players_per_team = case when untouched and f.registration_min is not null then f.registration_min else min_players_per_team end,
    max_players_per_team = case when untouched and f.registration_max is not null then f.registration_max else max_players_per_team end
  where id = p_tournament;
  insert into public.audit_logs (action_type, entity_type, entity_id, tournament_id, competition_id, performed_by, performed_by_role, old_value, new_value, summary)
  values ('FORMAT_CHANGED', 'tournament', t.id, t.id, t.competition_id, auth.uid(),
          case when public.is_super_admin() then 'super_admin' else 'organiser' end,
          jsonb_build_object('football_format_code', t.football_format_code, 'format_overrides', t.format_overrides,
                             'min_players_per_team', t.min_players_per_team, 'max_players_per_team', t.max_players_per_team),
          jsonb_build_object('football_format_code', p_code, 'format_overrides', clean),
          coalesce(nullif(trim(coalesce(p_reason, '')), ''), 'Format set by organiser'));
  return private.format_rules_for_tournament(p_tournament) || (select jsonb_build_object('registration_min', min_players_per_team, 'registration_max', max_players_per_team) from public.tournaments where id = p_tournament);
end $$;
revoke all on function public.skor_set_competition_format(text, text, jsonb, text) from public, anon;
grant execute on function public.skor_set_competition_format(text, text, jsonb, text) to authenticated;
