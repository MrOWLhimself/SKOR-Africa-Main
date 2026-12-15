-- Football format system, phase 1.
-- * public.football_formats: one row per format (platform defaults).
-- * tournaments.football_format_code + format_overrides (organiser overrides per competition).
-- * private.format_rules_for_tournament(id): the single merged rule set. lineup_rules_for_match,
--   side_size_for_tournament (and everything built on them: kick-off checks, TOTW, fantasy,
--   player validation) now read it.
-- * Backfill keeps every existing competition exactly as it behaves today: same side size,
--   same squad size, limited substitutions, no re-entry (marked "legacy" in the overrides).
-- * Changing format after a match has kicked off is blocked unless a super-admin gives a
--   reason (skor_set_competition_format), which is written to audit_logs.
-- * tournaments.players_on_field stays filled (kept in sync by trigger) for older code; deprecated.
--
-- Rollback (in this order):
--   drop function if exists public.skor_set_competition_format(text, text, jsonb, text);
--   drop function if exists public.skor_format_rules(text);
--   drop trigger if exists trg_tournament_format_sync on public.tournaments;
--   drop function if exists private.tournament_format_sync();
--   restore private.lineup_rules_for_match, private.side_size_for_tournament and
--     private.totw_default_formation from the definitions saved in the
--     FORMAT_SYSTEM_INSTALLED audit row (old_value);
--   drop function if exists private.format_rules_for_tournament(text);
--   drop function if exists private.format_code_for_side(int);
--   drop function if exists private.tournament_is_football(text);
--   update public.tournaments set players_on_field = 5 where id = '850b144d-3e9a-4435-abb6-fe176a1fa51c' -- only if you
--     also want San Siro back on 11 set it to null instead (it was NULL before this migration);
--   alter table public.tournaments drop column format_overrides, drop column football_format_code;
--   drop table public.football_formats;

-- Keep the old function bodies so this can be reversed exactly.
insert into public.audit_logs (action_type, entity_type, performed_by_role, old_value, summary)
select 'FORMAT_SYSTEM_INSTALLED', 'platform', 'system_migration',
       jsonb_build_object(
         'lineup_rules_for_match', pg_get_functiondef('private.lineup_rules_for_match(text)'::regprocedure),
         'side_size_for_tournament', pg_get_functiondef('private.side_size_for_tournament(text)'::regprocedure),
         'totw_default_formation', pg_get_functiondef('private.totw_default_formation(text)'::regprocedure)),
       'Football format system installed. old_value holds the previous rule function definitions.';

-- 1. Formats ---------------------------------------------------------------------------------
create table public.football_formats (
  code                  text primary key check (code in ('3s','4s','5s','6s','7s','8s','9s','11s','futsal','custom')),
  name                  text not null,
  sort_order            int  not null default 0,
  players_on_field      int  check (players_on_field between 3 and 11),
  goalkeeper_mode       text not null default 'required' check (goalkeeper_mode in ('required','optional','none')),
  squad_min             int  check (squad_min between 1 and 40),
  squad_max             int  check (squad_max between 1 and 40),
  squad_max_cap         int  check (squad_max_cap between 1 and 40),
  default_subs          int  check (default_subs between 0 and 30),
  sub_mode              text not null default 'limited' check (sub_mode in ('limited','rolling')),
  max_subs              int  check (max_subs between 0 and 30),
  reentry_allowed       boolean not null default false,
  periods               int  check (periods between 1 and 4),
  period_minutes        int  check (period_minutes between 1 and 60),
  halftime_minutes      int  check (halftime_minutes between 0 and 30),
  offside               boolean not null default false,
  sin_bin_minutes       int  check (sin_bin_minutes between 1 and 20),
  red_card_replacement  text not null default 'none' check (red_card_replacement ~ '^(none|after_goal_conceded|after_minutes:[0-9]{1,2})$'),
  formations            jsonb not null default '[]'::jsonb check (jsonb_typeof(formations) = 'array'),
  rating_configuration_id uuid references public.rating_configurations(id),
  updated_at            timestamptz not null default now()
);
comment on table public.football_formats is 'Football formats (3-a-side to 11-a-side, futsal, custom). Platform defaults; organisers override per competition in tournaments.format_overrides. Formations count outfield players only.';

alter table public.football_formats enable row level security;
create policy football_formats_public_read on public.football_formats for select using (true);
create policy football_formats_admin_write on public.football_formats for all
  using (public.is_super_admin()) with check (public.is_super_admin());
grant select on public.football_formats to anon, authenticated;

insert into public.football_formats
  (code, name, sort_order, players_on_field, goalkeeper_mode, squad_min, squad_max, squad_max_cap, default_subs,
   sub_mode, max_subs, reentry_allowed, periods, period_minutes, halftime_minutes, offside, red_card_replacement, formations)
values
  ('3s',     '3-a-side',   1,  3, 'none',     3,  5,  6, 2, 'rolling', null, true,  2,  8,  2, false, 'none', '["1-1-1","2-1","1-2"]'),
  ('4s',     '4-a-side',   2,  4, 'required', 4,  6,  8, 2, 'rolling', null, true,  2, 10,  5, false, 'none', '["2-1","1-2","1-1-1"]'),
  ('5s',     '5-a-side',   3,  5, 'required', 5,  8, 10, 3, 'rolling', null, true,  2, 12,  5, false, 'none', '["2-1-1","2-2","1-2-1","3-1"]'),
  ('6s',     '6-a-side',   4,  6, 'required', 6,  9, 12, 3, 'rolling', null, true,  2, 15,  5, false, 'none', '["2-2-1","3-2","2-1-2"]'),
  ('7s',     '7-a-side',   5,  7, 'required', 7, 12, 15, 5, 'rolling', null, true,  2, 20,  5, false, 'none', '["2-3-1","3-2-1","3-1-2"]'),
  ('8s',     '8-a-side',   6,  8, 'required', 8, 13, 17, 5, 'rolling', null, true,  2, 25, 10, false, 'none', '["3-3-1","3-1-3","2-3-2","3-2-2"]'),
  ('9s',     '9-a-side',   7,  9, 'required', 9, 15, 18, 6, 'limited', 5,    false, 2, 30, 10, true,  'none', '["3-3-2","3-2-3","4-3-1"]'),
  ('11s',    '11-a-side',  8, 11, 'required', 11, 23, 23, 12, 'limited', 5,   false, 2, 45, 15, true,  'none', '["4-3-3","4-4-2","3-5-2","4-2-3-1"]'),
  ('futsal', 'Futsal',     9,  5, 'required', 5, 14, 14, 9, 'rolling', null, true,  2, 20, 10, false, 'after_minutes:2', '["2-2","1-2-1","3-1"]'),
  ('custom', 'Custom',    10, null, 'required', null, null, 40, null, 'limited', null, false, null, null, null, false, 'none', '[]');

-- 2. Link tournaments --------------------------------------------------------------------------
alter table public.tournaments
  add column football_format_code text references public.football_formats(code),
  add column format_overrides jsonb not null default '{}'::jsonb
    check (jsonb_typeof(format_overrides) = 'object');
comment on column public.tournaments.football_format_code is 'Football format (football_formats.code). Read rules through private.format_rules_for_tournament.';
comment on column public.tournaments.format_overrides is 'Per-competition overrides of any football_formats field. "legacy": true marks competitions that existed before the format system (limited subs, no re-entry, squad size as before).';
comment on column public.tournaments.players_on_field is 'DEPRECATED: kept in sync from the football format for older code. Use private.format_rules_for_tournament.';

create or replace function private.tournament_is_football(p_sport text)
returns boolean language sql immutable set search_path to '' as $$
  select lower(trim(coalesce(p_sport, ''))) in ('football', 'soccer', '')
$$;

create or replace function private.format_code_for_side(p_side int)
returns text language sql immutable set search_path to '' as $$
  select case coalesce(p_side, 11) when 3 then '3s' when 4 then '4s' when 5 then '5s' when 6 then '6s'
    when 7 then '7s' when 8 then '8s' when 9 then '9s' when 11 then '11s' else 'custom' end
$$;

-- The single merged rule set. Format defaults < organiser overrides; timing comes from the
-- tournament's own timing columns (what the match clock already uses). Also returns the legacy
-- keys (side, min, max, squad, keeper) that existing callers of lineup_rules_for_match expect.
create or replace function private.format_rules_for_tournament(p_tournament text)
returns jsonb language plpgsql stable security definer set search_path to '' as $$
declare t public.tournaments; f public.football_formats; v_code text; r jsonb; side int; gk text;
begin
  select * into t from public.tournaments where id = p_tournament;
  if t.id is null or not private.tournament_is_football(t.sport) then return null; end if;
  v_code := coalesce(t.football_format_code, private.format_code_for_side(t.players_on_field));
  select * into f from public.football_formats ff where ff.code = v_code;
  r := (to_jsonb(f) - 'updated_at' - 'sort_order') || coalesce(t.format_overrides, '{}'::jsonb);
  side := coalesce((r->>'players_on_field')::int, t.players_on_field, 11);
  gk := coalesce(r->>'goalkeeper_mode', 'required');
  r := r || jsonb_build_object(
    'code', v_code,
    'players_on_field', side,
    'outfield_players', side - case when gk = 'none' then 0 else 1 end,
    'squad_min', coalesce((r->>'squad_min')::int, side),
    'squad_max', coalesce((r->>'squad_max')::int, case when side >= 11 then 23 else side * 2 + 1 end),
    'periods', coalesce(t.regulation_periods, (r->>'periods')::int, 2),
    'period_minutes', coalesce(t.period_duration_minutes, (r->>'period_minutes')::int, 45),
    'halftime_minutes', coalesce(t.halftime_interval_minutes, (r->>'halftime_minutes')::int, 15),
    'legacy', coalesce((r->>'legacy')::boolean, false));
  return r || jsonb_build_object(
    'side', side, 'min', side, 'max', side,
    'squad', (r->>'squad_max')::int,
    'keeper', gk = 'required',
    'label', coalesce(r->>'name', side || '-a-side') || case when r->>'sub_mode' = 'rolling' then ' · Rolling subs' else '' end);
end $$;

-- 3. Rewire the existing readers ---------------------------------------------------------------
create or replace function private.lineup_rules_for_match(p_match_id text)
returns jsonb language sql stable security definer set search_path to '' as $$
  select coalesce(
    case when private.tournament_is_football(coalesce(nullif(m.sport, ''), t.sport)) then private.format_rules_for_tournament(t.id) end,
    private.lineup_rules_for_sport(coalesce(nullif(m.sport, ''), t.sport), t.players_on_field))
  from public.matches m left join public.tournaments t on t.id = m.tournament_id where m.id = p_match_id
$$;

create or replace function private.side_size_for_tournament(p_tournament text)
returns integer language sql stable security definer set search_path to '' as $$
  select coalesce(
    (private.format_rules_for_tournament(p_tournament) ->> 'players_on_field')::int,
    (select coalesce(t.players_on_field, (private.lineup_rules_for_sport(t.sport, null) ->> 'side')::int)
       from public.tournaments t where t.id = p_tournament),
    11)
$$;

-- TOTW default shape: a saved valid shape, else the format's first shape, else the old fallback.
create or replace function private.totw_default_formation(p_tournament text)
returns text language sql stable security definer set search_path to '' as $$
  with side as (select private.side_size_for_tournament(p_tournament) n),
  fits as (
    select f from side, jsonb_array_elements_text(coalesce(private.format_rules_for_tournament(p_tournament) -> 'formations', '[]'::jsonb)) with ordinality x(f, i)
    where private.totw_slots(f) is not null
      and (select sum(v::int) from jsonb_each_text(private.totw_slots(f)) y(k, v)) = side.n
    order by i limit 1)
  select coalesce(
    (select t.totw_formation from public.tournaments t, side
      where t.id = p_tournament and t.totw_formation is not null and private.totw_slots(t.totw_formation) is not null
        and (select sum(v::int) from jsonb_each_text(private.totw_slots(t.totw_formation)) x(k, v)) = side.n),
    (select f from fits),
    case (select n from side) when 4 then '2-1' when 5 then '2-1-1' when 6 then '2-2-1' when 7 then '2-3-1'
      when 8 then '3-3-1' when 9 then '3-3-2' when 10 then '3-4-2' else '4-3-3' end)
$$;

-- 4. Keep players_on_field in sync, and guard format changes after kick-off --------------------
create or replace function private.tournament_format_sync()
returns trigger language plpgsql security definer set search_path to '' as $$
declare side int; played boolean; changed boolean;
begin
  if not private.tournament_is_football(new.sport) then return new; end if;
  if tg_op = 'UPDATE' and new.players_on_field is distinct from old.players_on_field
     and new.football_format_code is not distinct from old.football_format_code
     and new.format_overrides is not distinct from old.format_overrides then
    -- Older code paths (skor_apply_competition_template) still set players_on_field directly.
    new.football_format_code := private.format_code_for_side(coalesce(new.players_on_field, 11));
    new.format_overrides := coalesce(new.format_overrides, '{}'::jsonb) - 'players_on_field' - 'squad_max' - 'squad_min'
      || case when new.football_format_code = 'custom' then jsonb_build_object('players_on_field', coalesce(new.players_on_field, 11)) else '{}'::jsonb end;
  end if;
  if new.football_format_code is null then
    new.football_format_code := private.format_code_for_side(coalesce(new.players_on_field, 11));
  end if;
  select coalesce((new.format_overrides->>'players_on_field')::int, f.players_on_field, new.players_on_field, 11)
    into side from public.football_formats f where f.code = new.football_format_code;
  new.players_on_field := nullif(side, 11);

  if tg_op = 'UPDATE' then
    changed := new.football_format_code is distinct from old.football_format_code
            or new.format_overrides is distinct from old.format_overrides
            or new.players_on_field is distinct from old.players_on_field;
    if changed and coalesce(current_setting('skor.format_backfill', true), '') <> 'on' then
      select exists (select 1 from public.matches m where m.tournament_id = new.id
        and (m.actual_kickoff_at is not null or lower(coalesce(m.status, '')) in ('live','in_progress','halftime','completed','finished','ft','full_time','ended')))
        into played;
      if played and not (public.is_super_admin() and nullif(current_setting('skor.format_change_reason', true), '') is not null) then
        raise exception 'The format cannot change after a match has kicked off. A super-admin can change it with a reason.'
          using errcode = '42501';
      end if;
    end if;
  end if;
  return new;
end $$;

-- 5. Backfill ----------------------------------------------------------------------------------
-- San Siro (ffcc) is a 5-a-side event. It came back with no side size when it was restored on
-- 15 Dec 2026 (its deleted duplicate was stored as 5). It has no matches yet.
insert into public.audit_logs (action_type, entity_type, entity_id, tournament_id, competition_id, performed_by_role, old_value, new_value, summary)
select 'FORMAT_SET', 'tournament', t.id, t.id, t.competition_id, 'system_migration',
       jsonb_build_object('players_on_field', t.players_on_field), jsonb_build_object('players_on_field', 5, 'football_format_code', '5s'),
       'San Siro is 5-a-side; its side size was lost when the competition was restored after a delete. No matches played.'
from public.tournaments t where t.id = '850b144d-3e9a-4435-abb6-fe176a1fa51c' and t.players_on_field is null;

select set_config('skor.format_backfill', 'on', true), set_config('skor.waug_operation', 'enabled', true);

update public.tournaments set players_on_field = 5
 where id = '850b144d-3e9a-4435-abb6-fe176a1fa51c' and players_on_field is null;

-- Every existing football competition: format from its side size, plus "legacy" overrides that
-- keep today's behaviour (squad size as computed today, limited subs, no re-entry).
update public.tournaments t
   set football_format_code = private.format_code_for_side(coalesce(t.players_on_field, 11)),
       format_overrides = jsonb_strip_nulls(jsonb_build_object(
         'legacy', true,
         'sub_mode', 'limited',
         'reentry_allowed', false,
         'max_subs', r.max_substitutions,
         'squad_max', (private.lineup_rules_for_sport(t.sport, t.players_on_field) ->> 'squad')::int,
         'players_on_field', case when private.format_code_for_side(coalesce(t.players_on_field, 11)) = 'custom' then coalesce(t.players_on_field, 11) end))
  from (select tt.id, fr.max_substitutions from public.tournaments tt left join private.football_match_rules_v161 fr on fr.tournament_id = tt.id) r
 where r.id = t.id and private.tournament_is_football(t.sport) and t.football_format_code is null;

select set_config('skor.format_backfill', '', true), set_config('skor.waug_operation', '', true);

create trigger trg_tournament_format_sync before insert or update on public.tournaments
  for each row execute function private.tournament_format_sync();

-- 6. RPCs ---------------------------------------------------------------------------------------
-- Public: the rules for a competition (lineup screens, the desk, public format badge).
create or replace function public.skor_format_rules(p_tournament text)
returns jsonb language sql stable security definer set search_path to '' as $$
  select private.format_rules_for_tournament(p_tournament)
$$;
grant execute on function public.skor_format_rules(text) to anon, authenticated;

-- Organiser: set the format and overrides. After kick-off only a super-admin with a reason.
create or replace function public.skor_set_competition_format(p_tournament text, p_code text, p_overrides jsonb default '{}'::jsonb, p_reason text default null)
returns jsonb language plpgsql security definer set search_path to '' as $$
declare t public.tournaments; allowed text[] := array['players_on_field','goalkeeper_mode','squad_min','squad_max','default_subs','sub_mode','max_subs',
  'reentry_allowed','offside','sin_bin_minutes','red_card_replacement','formations','penalty_takers'];
  clean jsonb; k text; f public.football_formats;
begin
  if auth.uid() is null or not private.can_manage_tournament(p_tournament) then raise exception 'Organiser access required' using errcode = '42501'; end if;
  select * into t from public.tournaments where id = p_tournament;
  if t.id is null then raise exception 'Competition not found'; end if;
  select * into f from public.football_formats where code = p_code;
  if f.code is null then raise exception 'Unknown format %', p_code; end if;
  clean := '{}'::jsonb;
  for k in select jsonb_object_keys(coalesce(p_overrides, '{}'::jsonb)) loop
    if k = any(allowed) then clean := clean || jsonb_build_object(k, p_overrides -> k); end if;
  end loop;
  if p_code = 'custom' and not clean ? 'players_on_field' then raise exception 'A custom format needs the number of players on the pitch'; end if;
  if clean ? 'players_on_field' and (clean->>'players_on_field')::int not between 3 and 11 then raise exception 'Players on the pitch must be 3 to 11'; end if;
  if clean ? 'squad_max' and (clean->>'squad_max')::int > coalesce(f.squad_max_cap, 40) then raise exception 'Squad can be at most % for %', f.squad_max_cap, f.name; end if;
  if clean ? 'sub_mode' and clean->>'sub_mode' not in ('limited','rolling') then raise exception 'Substitution mode must be limited or rolling'; end if;
  if clean ? 'goalkeeper_mode' and clean->>'goalkeeper_mode' not in ('required','optional','none') then raise exception 'Goalkeeper must be required, optional or none'; end if;
  if clean ? 'sub_mode' then clean := clean || jsonb_build_object('reentry_allowed', clean->>'sub_mode' = 'rolling'); end if;
  if nullif(trim(coalesce(p_reason, '')), '') is not null and public.is_super_admin() then
    perform set_config('skor.format_change_reason', p_reason, true);
  end if;
  update public.tournaments set football_format_code = p_code, format_overrides = clean where id = p_tournament;
  insert into public.audit_logs (action_type, entity_type, entity_id, tournament_id, competition_id, performed_by, performed_by_role, old_value, new_value, summary)
  values ('FORMAT_CHANGED', 'tournament', t.id, t.id, t.competition_id, auth.uid(),
          case when public.is_super_admin() then 'super_admin' else 'organiser' end,
          jsonb_build_object('football_format_code', t.football_format_code, 'format_overrides', t.format_overrides),
          jsonb_build_object('football_format_code', p_code, 'format_overrides', clean),
          coalesce(nullif(trim(coalesce(p_reason, '')), ''), 'Format set by organiser'));
  return private.format_rules_for_tournament(p_tournament);
end $$;
revoke all on function public.skor_set_competition_format(text, text, jsonb, text) from public, anon;
grant execute on function public.skor_set_competition_format(text, text, jsonb, text) to authenticated;
