-- SKOR Match Desk (admin preview): ball possession spells, timed on the match clock.
-- A spell runs from the clock second possession was given to a team until it changes or play stops
-- (half time / full time / dead ball). Possession % = clock seconds per team / total.
create table if not exists public.match_possession_spells (
  id uuid primary key default gen_random_uuid(),
  match_id text not null references public.matches(id) on delete cascade,
  team_id text not null,
  period text,
  start_clock_seconds integer not null check (start_clock_seconds >= 0),
  end_clock_seconds integer check (end_clock_seconds is null or end_clock_seconds >= start_clock_seconds),
  started_at timestamptz not null default now(),
  ended_at timestamptz,
  created_by uuid default auth.uid()
);
create index if not exists match_possession_spells_match_idx on public.match_possession_spells (match_id, start_clock_seconds);
create unique index if not exists match_possession_spells_one_open on public.match_possession_spells (match_id) where end_clock_seconds is null;
alter table public.match_possession_spells enable row level security;
drop policy if exists match_possession_spells_admin_read on public.match_possession_spells;
create policy match_possession_spells_admin_read on public.match_possession_spells for select to authenticated
  using (private.current_user_is_admin());
revoke insert, update, delete on public.match_possession_spells from anon, authenticated;

-- Give possession to a team (or null = stop the clock on possession, e.g. dead ball, half time).
create or replace function public.skor_set_match_possession(p_match_id text, p_team_id text, p_clock_seconds integer)
returns jsonb language plpgsql security definer set search_path to '' as $function$
declare m public.matches%rowtype; open_spell public.match_possession_spells%rowtype; at_sec integer;
begin
  if auth.uid() is null or not private.current_user_is_admin() then raise exception 'Admin access required' using errcode='42501'; end if;
  select * into m from public.matches where id=p_match_id for update;
  if not found then raise exception 'Match not found'; end if;
  if p_team_id is not null and p_team_id not in (m.home_team_id, m.away_team_id) then raise exception 'Team is not part of this match'; end if;
  at_sec := greatest(coalesce(p_clock_seconds,0), 0);
  select * into open_spell from public.match_possession_spells where match_id=p_match_id and end_clock_seconds is null for update;
  if found then
    if open_spell.team_id is not distinct from p_team_id then return public.skor_match_possession(p_match_id); end if;
    update public.match_possession_spells set end_clock_seconds=greatest(at_sec, start_clock_seconds), ended_at=now() where id=open_spell.id;
  end if;
  if p_team_id is not null then
    insert into public.match_possession_spells(match_id, team_id, period, start_clock_seconds) values (p_match_id, p_team_id, m.match_period, at_sec);
  end if;
  return public.skor_match_possession(p_match_id);
end $function$;

-- Spells for a match (the open spell has end_clock_seconds null; the client adds the live clock).
create or replace function public.skor_match_possession(p_match_id text)
returns jsonb language sql stable security definer set search_path to '' as $function$
  select case when private.current_user_is_admin() then jsonb_build_object(
    'match_id', p_match_id,
    'spells', coalesce((select jsonb_agg(jsonb_build_object('id',s.id,'team_id',s.team_id,'period',s.period,'start',s.start_clock_seconds,'end',s.end_clock_seconds) order by s.start_clock_seconds, s.started_at)
                        from public.match_possession_spells s where s.match_id=p_match_id), '[]'::jsonb))
  else null end;
$function$;

revoke all on function public.skor_set_match_possession(text,text,integer) from public, anon;
revoke all on function public.skor_match_possession(text) from public, anon;
grant execute on function public.skor_set_match_possession(text,text,integer) to authenticated;
grant execute on function public.skor_match_possession(text) to authenticated;
