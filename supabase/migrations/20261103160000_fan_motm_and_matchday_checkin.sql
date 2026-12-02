-- 1) Fan Man of the Match: opens at full time for 2 hours (organiser can extend or close), shown next to the official MOTM.
-- 2) Match Day Check-in:
--    a) Every registered player gets a secure pass code. The QR on the pass opens /pass/<code>, a public verification page.
--       Officials scan it at the gate: SKOR checks the competition, team, registration approval, active suspensions and the
--       submitted lineup, then records the entry (existing match_checkins table).
--    b) Fans scan the match QR shown at the venue to check in ("I was there"); organisers see attendance.

-- ---------- Fan Man of the Match ----------
alter table public.matches add column if not exists fan_motm_closes_at timestamptz;
alter table public.matches add column if not exists fan_motm_player_id text;
alter table public.tournaments add column if not exists fan_motm_enabled boolean not null default true;

create table if not exists public.fan_motm_votes (
  id bigint generated always as identity primary key,
  match_id text not null references public.matches(id) on delete cascade,
  player_id text not null,
  user_id uuid,
  session_id text,
  channel text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists fan_motm_votes_user_once on public.fan_motm_votes(match_id, user_id) where user_id is not null;
create unique index if not exists fan_motm_votes_guest_once on public.fan_motm_votes(match_id, session_id) where user_id is null;
create index if not exists fan_motm_votes_match_idx on public.fan_motm_votes(match_id, player_id);
alter table public.fan_motm_votes enable row level security;

-- Voting opens when the match is marked finished.
create or replace function private.trg_open_fan_motm()
returns trigger language plpgsql security definer set search_path to '' as $function$
begin
  if lower(coalesce(new.status, '')) in ('completed', 'ft', 'finished', 'ended', 'full_time')
     and lower(coalesce(old.status, '')) not in ('completed', 'ft', 'finished', 'ended', 'full_time')
     and new.fan_motm_closes_at is null and lower(coalesce(new.sport, 'football')) = 'football' and new.waug_event_id is null then
    new.fan_motm_closes_at := now() + interval '2 hours';
  end if;
  return new;
exception when others then return new;
end $function$;
drop trigger if exists trg_open_fan_motm on public.matches;
create trigger trg_open_fan_motm before update of status on public.matches for each row execute function private.trg_open_fan_motm();

-- Players who played: participation, then the approved/submitted lineup, then match records.
create or replace function private.fan_motm_candidates(p_match_id text)
returns table (player_id text, team_id text)
language sql stable security definer set search_path to '' as $function$
  with part as (
    select distinct pp.tournament_player_id pid, pp.team_id from public.match_player_participation pp
    where pp.match_id = p_match_id and pp.tournament_player_id is not null
      and (pp.started or pp.entered_minute is not null or coalesce(pp.appearance_confirmed, false))
  ), lineup as (
    select distinct lp.tournament_player_id pid, lp.team_id from public.match_lineup_players lp
    join public.match_lineup_submissions s on s.match_id = lp.match_id and s.team_id = lp.team_id
    where lp.match_id = p_match_id and lp.tournament_player_id is not null and upper(s.status) in ('APPROVED', 'FINALIZED', 'SUBMITTED', 'LOCKED')
  ), recs as (
    select distinct r.tournament_player_id pid, r.team_id from public.player_match_records r
    where r.match_id = p_match_id and r.tournament_player_id is not null
      and (coalesce(r.appearance, false) or coalesce(r.is_starter, false) or coalesce(r.minutes_played, 0) > 0)
  )
  select pid, team_id from part
  union select pid, team_id from lineup where not exists (select 1 from part)
  union select pid, team_id from recs where not exists (select 1 from part) and not exists (select 1 from lineup);
$function$;

create or replace function public.skor_fan_motm(p_match text, p_session text default null)
returns jsonb language plpgsql stable security definer set search_path to '' as $function$
declare m public.matches; t public.tournaments; mine text; total int; open boolean; finished boolean; manage boolean;
begin
  select * into m from public.matches where id = p_match;
  if m.id is null then raise exception 'Match not found'; end if;
  select * into t from public.tournaments where id = m.tournament_id;
  finished := lower(coalesce(m.status, '')) in ('completed', 'ft', 'finished', 'ended', 'full_time');
  open := coalesce(t.fan_motm_enabled, true) and finished and m.fan_motm_closes_at is not null and m.fan_motm_closes_at > now();
  manage := auth.uid() is not null and private.can_manage_tournament(m.tournament_id);
  select v.player_id into mine from public.fan_motm_votes v where v.match_id = m.id
    and ((auth.uid() is not null and v.user_id = auth.uid()) or (auth.uid() is null and p_session is not null and v.user_id is null and v.session_id = p_session));
  select count(*) into total from public.fan_motm_votes where match_id = m.id;
  return jsonb_build_object(
    'match', jsonb_build_object('id', m.id, 'home', m.home_team_name, 'away', m.away_team_name, 'home_team_id', m.home_team_id, 'away_team_id', m.away_team_id,
      'home_score', m.home_score, 'away_score', m.away_score, 'status', m.status, 'tournament_id', m.tournament_id),
    'enabled', coalesce(t.fan_motm_enabled, true), 'finished', finished, 'open', open, 'closes_at', m.fan_motm_closes_at, 'can_manage', manage,
    'official', case when nullif(trim(m.man_of_match_name), '') is not null then jsonb_build_object('name', m.man_of_match_name, 'player_id', m.man_of_match_player_id) end,
    'my_vote', mine, 'total_votes', total,
    'candidates', coalesce((select jsonb_agg(jsonb_build_object('id', tp.id, 'name', tp.display_name, 'jersey', tp.jersey_number, 'photo_url', tp.photo_url,
          'team_id', c.team_id, 'side', case when c.team_id = m.home_team_id then 'home' else 'away' end,
          'goals', (select count(*) from public.match_events e where e.match_id = m.id and lower(e.event_type) in ('goal', 'penalty_goal') and e.player_id in (tp.id, tp.profile_id) and lower(coalesce(e.status, 'confirmed')) not in ('rejected', 'deleted', 'void')),
          'votes', case when mine is not null or not open or manage then (select count(*) from public.fan_motm_votes v where v.match_id = m.id and v.player_id = tp.id) end)
        order by (c.team_id = m.home_team_id) desc, tp.jersey_number nulls last, tp.display_name)
      from private.fan_motm_candidates(m.id) c join public.tournament_players tp on tp.id = c.player_id), '[]'::jsonb),
    'fan_winner', case when not open and total > 0 then (select jsonb_build_object('id', tp.id, 'name', tp.display_name, 'photo_url', tp.photo_url, 'votes', n,
        'share', round(100.0 * n / total)) from (select v.player_id, count(*) n from public.fan_motm_votes v where v.match_id = m.id group by 1 order by 2 desc limit 1) z
        join public.tournament_players tp on tp.id = z.player_id) end,
    'channels', case when manage then (select coalesce(jsonb_object_agg(ch, n), '{}'::jsonb) from (select coalesce(channel, 'direct') ch, count(*) n from public.fan_motm_votes where match_id = m.id group by 1) z) end);
end $function$;

create or replace function public.skor_fan_motm_vote(p_match text, p_player text, p_session text default null, p_channel text default null)
returns jsonb language plpgsql security definer set search_path to '' as $function$
declare m public.matches; t public.tournaments;
begin
  select * into m from public.matches where id = p_match;
  if m.id is null then raise exception 'Match not found'; end if;
  select * into t from public.tournaments where id = m.tournament_id;
  if not coalesce(t.fan_motm_enabled, true) or m.fan_motm_closes_at is null or m.fan_motm_closes_at <= now()
     or lower(coalesce(m.status, '')) not in ('completed', 'ft', 'finished', 'ended', 'full_time') then raise exception 'Fan voting is closed for this match'; end if;
  if auth.uid() is null and coalesce(p_session, '') = '' then raise exception 'Sign in to vote'; end if;
  if not exists (select 1 from private.fan_motm_candidates(m.id) c where c.player_id = p_player) then raise exception 'Choose a player who played in this match'; end if;
  if auth.uid() is not null then
    insert into public.fan_motm_votes (match_id, player_id, user_id, session_id, channel) values (m.id, p_player, auth.uid(), left(p_session, 80), left(p_channel, 40))
    on conflict (match_id, user_id) where user_id is not null do update set player_id = excluded.player_id, updated_at = now();
  else
    insert into public.fan_motm_votes (match_id, player_id, user_id, session_id, channel) values (m.id, p_player, null, left(p_session, 80), left(p_channel, 40))
    on conflict (match_id, session_id) where user_id is null do update set player_id = excluded.player_id, updated_at = now();
  end if;
  return public.skor_fan_motm(m.id, p_session);
end $function$;

-- Organiser: open for N hours (also for older matches) or close now.
create or replace function public.skor_fan_motm_control(p_match text, p_open_hours int default null, p_close boolean default false)
returns jsonb language plpgsql security definer set search_path to '' as $function$
declare m public.matches;
begin
  select * into m from public.matches where id = p_match;
  if m.id is null then raise exception 'Match not found'; end if;
  if auth.uid() is null or not private.can_manage_tournament(m.tournament_id) then raise exception 'Organiser access required' using errcode = '42501'; end if;
  update public.matches set fan_motm_closes_at = case when p_close then now() when p_open_hours is not null then now() + make_interval(hours => greatest(1, least(p_open_hours, 72))) else fan_motm_closes_at end,
    fan_motm_player_id = case when p_close then null else fan_motm_player_id end
  where id = m.id;
  return public.skor_fan_motm(m.id, null);
end $function$;

-- ---------- Player passes ----------
-- Adding the column with a volatile default fills every existing row during the rewrite, without firing row
-- triggers (WAUG write guards), and gives each row its own code.
alter table public.tournament_players add column if not exists pass_code text default upper(substr(md5(gen_random_uuid()::text), 1, 10));
create unique index if not exists tournament_players_pass_code_key on public.tournament_players(pass_code);

-- Eligibility for one player at one match (null match = general standing in the competition).
create or replace function private.pass_verdict(p_tp public.tournament_players, p_match public.matches)
returns jsonb language plpgsql stable security definer set search_path to '' as $function$
declare reasons jsonb := '[]'::jsonb; warnings jsonb := '[]'::jsonb; st text := lower(coalesce(p_tp.status, '')); rs text := lower(coalesce(p_tp.registration_status, ''));
  susp record; lineup_exists boolean; in_lineup boolean; starting boolean;
begin
  if st in ('pending', 'pending_approval', 'submitted', 'rejected', 'declined', 'inactive', 'released', 'transferred_out', 'withdrawn', 'removed')
     or rs in ('pending', 'pending_approval', 'submitted', 'rejected', 'declined') then
    reasons := reasons || jsonb_build_array('Registration not approved (' || coalesce(nullif(st, ''), rs) || ')');
  end if;
  if st = 'suspended' then reasons := reasons || jsonb_build_array('Player is suspended'); end if;
  select d.reason, d.matches_suspended, d.matches_served into susp from public.season_player_discipline d
   where d.tournament_id = p_tp.tournament_id and d.player_profile_id = p_tp.profile_id and lower(d.status) = 'active'
     and coalesce(d.matches_served, 0) < coalesce(d.matches_suspended, 1) and (p_match.id is null or d.source_match_id is distinct from p_match.id)
   order by d.created_at desc limit 1;
  if susp.reason is not null then reasons := reasons || jsonb_build_array('Suspended: ' || susp.reason || ' (' || coalesce(susp.matches_served, 0) || '/' || coalesce(susp.matches_suspended, 1) || ' served)'); end if;
  if p_match.id is not null then
    if p_tp.tournament_id is distinct from p_match.tournament_id then reasons := reasons || jsonb_build_array('Registered for a different competition'); end if;
    if p_tp.team_id is distinct from p_match.home_team_id and p_tp.team_id is distinct from p_match.away_team_id then reasons := reasons || jsonb_build_array('Not registered with either team in this match'); end if;
    select exists (select 1 from public.match_lineup_submissions s where s.match_id = p_match.id and s.team_id = p_tp.team_id and upper(s.status) in ('SUBMITTED', 'APPROVED', 'FINALIZED', 'LOCKED')) into lineup_exists;
    select true, bool_or(coalesce(lp.is_starting, false)) into in_lineup, starting from public.match_lineup_players lp where lp.match_id = p_match.id and lp.tournament_player_id = p_tp.id;
    if lineup_exists and not coalesce(in_lineup, false) then warnings := warnings || jsonb_build_array('Not in the submitted lineup'); end if;
  end if;
  return jsonb_build_object('verdict', case when jsonb_array_length(reasons) > 0 then 'deny' when jsonb_array_length(warnings) > 0 then 'warn' else 'ok' end,
    'reasons', reasons, 'warnings', warnings, 'in_lineup', coalesce(in_lineup, false), 'starting', coalesce(starting, false));
end $function$;

create or replace function private.pass_person(p_tp public.tournament_players)
returns jsonb language sql stable security definer set search_path to '' as $function$
  select jsonb_build_object('id', p_tp.id, 'name', p_tp.display_name, 'photo_url', p_tp.photo_url, 'jersey', p_tp.jersey_number, 'position', p_tp.position,
    'team_id', p_tp.team_id, 'team', t.name, 'team_logo', t.logo_url, 'tournament_id', p_tp.tournament_id, 'competition', tr.name, 'competition_logo', tr.logo_url,
    'competition_slug', tr.slug, 'pass_code', p_tp.pass_code)
  from public.tournaments tr left join public.teams t on t.id = p_tp.team_id where tr.id = p_tp.tournament_id;
$function$;

-- Public verification page behind the QR. Shows only what is already public on SKOR plus the eligibility result.
create or replace function public.skor_player_pass(p_code text)
returns jsonb language plpgsql stable security definer set search_path to '' as $function$
declare tp public.tournament_players; v jsonb; nm public.matches;
begin
  select * into tp from public.tournament_players where pass_code = upper(trim(coalesce(p_code, '')));
  if tp.id is null then return jsonb_build_object('valid', false, 'reason', 'Unknown pass'); end if;
  v := private.pass_verdict(tp, null);
  select * into nm from public.matches m where m.tournament_id = tp.tournament_id and tp.team_id in (m.home_team_id, m.away_team_id)
    and lower(coalesce(m.status, 'scheduled')) in ('scheduled', 'upcoming', 'live', '1st half', '2nd half', 'half time') order by m.match_date nulls last, m.match_time limit 1;
  return jsonb_build_object('valid', v->>'verdict' <> 'deny', 'player', private.pass_person(tp) - 'pass_code', 'eligibility', v,
    'next_match', case when nm.id is not null then jsonb_build_object('id', nm.id, 'home', nm.home_team_name, 'away', nm.away_team_name, 'date', nm.match_date, 'time', nm.match_time) end,
    'checked_at', now());
end $function$;

-- Passes the signed-in player owns (through their claimed SKOR profile).
create or replace function public.skor_my_player_passes()
returns jsonb language sql stable security definer set search_path to '' as $function$
  select coalesce(jsonb_agg(private.pass_person(tp) || jsonb_build_object('profile_id', tp.profile_id, 'eligibility', private.pass_verdict(tp, null)) order by tr.start_date desc nulls last), '[]'::jsonb)
  from public.tournament_players tp join public.profiles p on p.id = tp.profile_id join public.tournaments tr on tr.id = tp.tournament_id
  where auth.uid() is not null and p.user_id = auth.uid()::text and lower(coalesce(tr.status, '')) not in ('completed', 'archived', 'cancelled');
$function$;

-- Printable passes for a team (club manager) or a whole competition (organiser).
create or replace function public.skor_team_passes(p_tournament_id text, p_team_id text default null)
returns jsonb language plpgsql stable security definer set search_path to '' as $function$
begin
  if auth.uid() is null or not (private.can_manage_tournament(p_tournament_id) or (p_team_id is not null and private.can_manage_team(p_team_id))) then
    raise exception 'Organiser or club manager access required' using errcode = '42501';
  end if;
  return (select coalesce(jsonb_agg(private.pass_person(tp) || jsonb_build_object('eligibility', private.pass_verdict(tp, null)) order by t.name, tp.jersey_number nulls last, tp.display_name), '[]'::jsonb)
    from public.tournament_players tp left join public.teams t on t.id = tp.team_id
    where tp.tournament_id = p_tournament_id and (p_team_id is null or tp.team_id = p_team_id)
      and lower(coalesce(tp.status, '')) not in ('rejected', 'removed', 'withdrawn', 'released', 'transferred_out'));
end $function$;

-- Officials who may run the gate: organisers, competition moderators and match managers.
create or replace function private.can_run_gate(p_match public.matches)
returns boolean language sql stable security definer set search_path to '' as $function$
  select auth.uid() is not null and (private.can_manage_tournament(p_match.tournament_id) or private.can_manage_match(p_match.id) or exists (
    select 1 from public.tournament_moderators m where m.tournament_id = p_match.tournament_id and m.user_id = auth.uid()::text
      and lower(coalesce(m.status, 'active')) in ('active', 'accepted', 'approved')));
$function$;

-- Scan at the gate: accepts the pass URL, the bare code, or the old JSON QR (by player id).
create or replace function public.skor_gate_scan(p_match text, p_scan text, p_record boolean default true, p_override boolean default false)
returns jsonb language plpgsql security definer set search_path to '' as $function$
declare m public.matches; tp public.tournament_players; code text; v jsonb; prior record; status text;
begin
  select * into m from public.matches where id = p_match;
  if m.id is null then raise exception 'Match not found'; end if;
  if not private.can_run_gate(m) then raise exception 'Gate access is for competition officials' using errcode = '42501'; end if;
  code := upper(coalesce(substring(p_scan from '(?i)/pass/([A-Z0-9]{6,16})'), substring(trim(p_scan) from '^([A-Za-z0-9]{6,16})$')));
  if code is not null then select * into tp from public.tournament_players where pass_code = code; end if;
  if tp.id is null and p_scan ~ '^\s*\{' then
    begin select * into tp from public.tournament_players where id = (p_scan::jsonb->>'player_id'); exception when others then null; end;
  end if;
  if tp.id is null then return jsonb_build_object('verdict', 'deny', 'reasons', jsonb_build_array('Pass not recognised'), 'player', null); end if;
  v := private.pass_verdict(tp, m);
  select c.entry_status, c.checked_in_at into prior from public.match_checkins c where c.match_id = m.id and c.player_id = tp.id;
  if p_record then
    -- Denied scans are recorded too, so the match file shows who was turned away and why.
    status := case when v->>'verdict' = 'deny' and not p_override then 'denied' else 'entered' end;
    if exists (select 1 from public.match_checkins where match_id = m.id and player_id = tp.id) then
      update public.match_checkins set entry_status = status, checked_in_by = auth.uid()::text, checked_in_at = now()::text,
        denial_reason = case when status = 'denied' then (select string_agg(x, '; ') from jsonb_array_elements_text(v->'reasons') x) end,
        starting_xi = (v->>'starting')::boolean,
        description = case when p_override and v->>'verdict' = 'deny' then 'Entry allowed by official override' end, updated_at = now()
      where match_id = m.id and player_id = tp.id;
    else
      insert into public.match_checkins (match_id, tournament_id, team_id, player_id, player_name, checked_in_by, checked_in_at, entry_status, denial_reason, starting_xi, jersey_number_worn, created_by, description)
      values (m.id, m.tournament_id, tp.team_id, tp.id, tp.display_name, auth.uid()::text, now()::text, status,
        case when status = 'denied' then (select string_agg(x, '; ') from jsonb_array_elements_text(v->'reasons') x) end,
        (v->>'starting')::boolean, tp.jersey_number, auth.uid(), case when p_override and v->>'verdict' = 'deny' then 'Entry allowed by official override' end);
    end if;
  end if;
  return v || jsonb_build_object('player', private.pass_person(tp) - 'pass_code', 'side', case when tp.team_id = m.home_team_id then 'home' when tp.team_id = m.away_team_id then 'away' end,
    'already', case when prior.entry_status is not null then jsonb_build_object('status', prior.entry_status, 'at', prior.checked_in_at) end,
    'recorded', case when p_record then status end);
end $function$;

-- Manual marking from the squad list (no QR): entered, absent or denied.
create or replace function public.skor_gate_mark(p_match text, p_player text, p_status text, p_reason text default null)
returns jsonb language plpgsql security definer set search_path to '' as $function$
declare m public.matches; tp public.tournament_players;
begin
  select * into m from public.matches where id = p_match;
  if m.id is null then raise exception 'Match not found'; end if;
  if not private.can_run_gate(m) then raise exception 'Gate access is for competition officials' using errcode = '42501'; end if;
  if p_status not in ('entered', 'absent', 'denied', 'pending') then raise exception 'Unknown status'; end if;
  select * into tp from public.tournament_players where id = p_player and team_id in (m.home_team_id, m.away_team_id) and tournament_id = m.tournament_id;
  if tp.id is null then raise exception 'Player is not in either squad'; end if;
  if exists (select 1 from public.match_checkins where match_id = m.id and player_id = tp.id) then
    update public.match_checkins set entry_status = p_status, denial_reason = case when p_status = 'denied' then left(p_reason, 200) end,
      checked_in_by = auth.uid()::text, checked_in_at = now()::text, updated_at = now() where match_id = m.id and player_id = tp.id;
  else
    insert into public.match_checkins (match_id, tournament_id, team_id, player_id, player_name, checked_in_by, checked_in_at, entry_status, denial_reason, jersey_number_worn, created_by)
    values (m.id, m.tournament_id, tp.team_id, tp.id, tp.display_name, auth.uid()::text, now()::text, p_status, case when p_status = 'denied' then left(p_reason, 200) end, tp.jersey_number, auth.uid());
  end if;
  return public.skor_gate_board(m.id);
end $function$;

-- ---------- Fan check-in ----------
-- Filled for every existing match during the column add (no UPDATE, so WAUG-linked matches are untouched by guards).
alter table public.matches add column if not exists fan_checkin_key text default upper(substr(md5(gen_random_uuid()::text), 1, 8));

create table if not exists public.fan_match_checkins (
  id bigint generated always as identity primary key,
  match_id text not null references public.matches(id) on delete cascade,
  tournament_id text,
  user_id uuid,
  session_id text,
  side text check (side in ('home', 'away')),
  created_at timestamptz not null default now()
);
create unique index if not exists fan_match_checkins_user_once on public.fan_match_checkins(match_id, user_id) where user_id is not null;
create unique index if not exists fan_match_checkins_guest_once on public.fan_match_checkins(match_id, session_id) where user_id is null;
create index if not exists fan_match_checkins_tournament_idx on public.fan_match_checkins(tournament_id, match_id);
alter table public.fan_match_checkins enable row level security;

-- Check-in opens 3 hours before kickoff and closes 4 hours after.
create or replace function public.skor_fan_checkin(p_match text, p_key text, p_session text default null, p_side text default null)
returns jsonb language plpgsql security definer set search_path to '' as $function$
declare m public.matches; k timestamptz; n int;
begin
  select * into m from public.matches where id = p_match;
  if m.id is null then raise exception 'Match not found'; end if;
  if upper(coalesce(p_key, '')) <> m.fan_checkin_key then raise exception 'This check-in code is not valid. Scan the QR at the venue.'; end if;
  k := private.match_kickoff_at(m);
  if k is not null and (now() < k - interval '3 hours' or now() > k + interval '4 hours') then raise exception 'Check-in is open from 3 hours before kickoff until 4 hours after'; end if;
  if lower(coalesce(m.status, '')) in ('cancelled', 'postponed') then raise exception 'This match is not being played'; end if;
  if auth.uid() is null and coalesce(p_session, '') = '' then raise exception 'Sign in to check in'; end if;
  if auth.uid() is not null then
    insert into public.fan_match_checkins (match_id, tournament_id, user_id, session_id, side) values (m.id, m.tournament_id, auth.uid(), left(p_session, 80), case when p_side in ('home', 'away') then p_side end)
    on conflict (match_id, user_id) where user_id is not null do update set side = coalesce(excluded.side, fan_match_checkins.side);
    select count(*) into n from public.fan_match_checkins where user_id = auth.uid();
  else
    insert into public.fan_match_checkins (match_id, tournament_id, user_id, session_id, side) values (m.id, m.tournament_id, null, left(p_session, 80), case when p_side in ('home', 'away') then p_side end)
    on conflict (match_id, session_id) where user_id is null do nothing;
    select count(*) into n from public.fan_match_checkins where user_id is null and session_id = p_session;
  end if;
  return jsonb_build_object('ok', true, 'signed_in', auth.uid() is not null, 'matches_attended', n,
    'match', jsonb_build_object('id', m.id, 'home', m.home_team_name, 'away', m.away_team_name, 'tournament_id', m.tournament_id, 'date', m.match_date),
    'fans_here', (select count(*) from public.fan_match_checkins where match_id = m.id));
end $function$;

-- Gate dashboard for one match: both squads with eligibility and entry status, fans checked in, and the fan QR key.
create or replace function public.skor_gate_board(p_match text)
returns jsonb language plpgsql stable security definer set search_path to '' as $function$
declare m public.matches;
begin
  select * into m from public.matches where id = p_match;
  if m.id is null then raise exception 'Match not found'; end if;
  if not private.can_run_gate(m) then raise exception 'Gate access is for competition officials' using errcode = '42501'; end if;
  return jsonb_build_object(
    'match', jsonb_build_object('id', m.id, 'home', m.home_team_name, 'away', m.away_team_name, 'home_team_id', m.home_team_id, 'away_team_id', m.away_team_id,
      'date', m.match_date, 'time', m.match_time, 'status', m.status, 'venue', m.venue, 'tournament_id', m.tournament_id),
    'fan_key', m.fan_checkin_key,
    'fans', jsonb_build_object('total', (select count(*) from public.fan_match_checkins where match_id = m.id),
      'home', (select count(*) from public.fan_match_checkins where match_id = m.id and side = 'home'),
      'away', (select count(*) from public.fan_match_checkins where match_id = m.id and side = 'away'),
      'signed_in', (select count(*) from public.fan_match_checkins where match_id = m.id and user_id is not null)),
    'players', coalesce((select jsonb_agg(private.pass_person(tp) - 'pass_code' || jsonb_build_object(
        'side', case when tp.team_id = m.home_team_id then 'home' else 'away' end,
        'eligibility', private.pass_verdict(tp, m),
        'entry', (select jsonb_build_object('status', c.entry_status, 'at', c.checked_in_at, 'reason', c.denial_reason, 'note', c.description)
                  from public.match_checkins c where c.match_id = m.id and c.player_id = tp.id order by c.updated_at desc nulls last limit 1))
        order by (tp.team_id = m.home_team_id) desc, tp.jersey_number nulls last, tp.display_name)
      from public.tournament_players tp where tp.tournament_id = m.tournament_id and tp.team_id in (m.home_team_id, m.away_team_id)
        and lower(coalesce(tp.status, '')) not in ('rejected', 'removed', 'withdrawn', 'released', 'transferred_out')), '[]'::jsonb));
end $function$;

-- Organiser attendance report for a competition.
create or replace function public.skor_attendance_report(p_tournament_id text)
returns jsonb language plpgsql stable security definer set search_path to '' as $function$
begin
  if auth.uid() is null or not private.can_manage_tournament(p_tournament_id) then raise exception 'Organiser access required' using errcode = '42501'; end if;
  return jsonb_build_object(
    'fans_total', (select count(*) from public.fan_match_checkins where tournament_id = p_tournament_id),
    'unique_fans', (select count(distinct coalesce(user_id::text, session_id)) from public.fan_match_checkins where tournament_id = p_tournament_id),
    'returning_fans', (select count(*) from (select coalesce(user_id::text, session_id) k from public.fan_match_checkins where tournament_id = p_tournament_id group by 1 having count(*) > 1) z),
    'players_entered', (select count(*) from public.match_checkins where tournament_id = p_tournament_id and entry_status = 'entered'),
    'players_denied', (select count(*) from public.match_checkins where tournament_id = p_tournament_id and entry_status = 'denied'),
    'fan_motm_votes', (select count(*) from public.fan_motm_votes v join public.matches m on m.id = v.match_id where m.tournament_id = p_tournament_id),
    'matches', coalesce((select jsonb_agg(x order by x->>'date' desc nulls last, x->>'time' desc nulls last) from (
      select jsonb_build_object('id', m.id, 'home', m.home_team_name, 'away', m.away_team_name, 'date', m.match_date, 'time', m.match_time, 'status', m.status,
        'fans', (select count(*) from public.fan_match_checkins f where f.match_id = m.id),
        'players_entered', (select count(*) from public.match_checkins c where c.match_id = m.id and c.entry_status = 'entered'),
        'players_denied', (select count(*) from public.match_checkins c where c.match_id = m.id and c.entry_status = 'denied'),
        'motm_votes', (select count(*) from public.fan_motm_votes v where v.match_id = m.id),
        'fan_motm', (select tp.display_name from (select v.player_id, count(*) n from public.fan_motm_votes v where v.match_id = m.id group by 1 order by 2 desc limit 1) z join public.tournament_players tp on tp.id = z.player_id),
        'official_motm', m.man_of_match_name) x
      from public.matches m where m.tournament_id = p_tournament_id and m.match_date between current_date - 120 and current_date + 14) z), '[]'::jsonb));
end $function$;

create or replace function public.skor_set_fan_motm_enabled(p_tournament_id text, p_enabled boolean)
returns void language plpgsql security definer set search_path to '' as $function$
begin
  if auth.uid() is null or not private.can_manage_tournament(p_tournament_id) then raise exception 'Organiser access required' using errcode = '42501'; end if;
  update public.tournaments set fan_motm_enabled = coalesce(p_enabled, true) where id = p_tournament_id;
end $function$;

-- Store the fan winner once voting closes (used for history and notifications).
create or replace function private.fan_motm_tick()
returns int language plpgsql security definer set search_path to '' as $function$
declare x record; n int := 0;
begin
  for x in select m.id, (select v.player_id from public.fan_motm_votes v where v.match_id = m.id group by 1 order by count(*) desc, min(v.created_at) limit 1) winner
           from public.matches m
           where m.fan_motm_closes_at <= now() and m.fan_motm_closes_at > now() - interval '7 days' and m.fan_motm_player_id is null
             and m.waug_event_id is null and exists (select 1 from public.fan_motm_votes v where v.match_id = m.id)
  loop
    begin
      update public.matches set fan_motm_player_id = x.winner where id = x.id;
      n := n + 1;
    exception when others then null; -- a protected (e.g. WAUG-linked) match is skipped, never blocks the others
    end;
  end loop;
  return n;
end $function$;

revoke all on function private.fan_motm_candidates(text), private.pass_verdict(public.tournament_players, public.matches), private.pass_person(public.tournament_players),
  private.can_run_gate(public.matches), private.fan_motm_tick() from public, anon, authenticated;
grant execute on function public.skor_fan_motm(text, text), public.skor_fan_motm_vote(text, text, text, text), public.skor_player_pass(text),
  public.skor_fan_checkin(text, text, text, text) to anon, authenticated;
grant execute on function public.skor_fan_motm_control(text, int, boolean), public.skor_my_player_passes(), public.skor_team_passes(text, text),
  public.skor_gate_scan(text, text, boolean, boolean), public.skor_gate_mark(text, text, text, text), public.skor_gate_board(text),
  public.skor_attendance_report(text), public.skor_set_fan_motm_enabled(text, boolean) to authenticated;
revoke execute on function public.skor_fan_motm_control(text, int, boolean), public.skor_my_player_passes(), public.skor_team_passes(text, text),
  public.skor_gate_scan(text, text, boolean, boolean), public.skor_gate_mark(text, text, text, text), public.skor_gate_board(text),
  public.skor_attendance_report(text), public.skor_set_fan_motm_enabled(text, boolean) from anon;

do $$ begin
  if exists (select 1 from cron.job where jobname = 'skor-fan-motm-10m') then perform cron.unschedule('skor-fan-motm-10m'); end if;
  perform cron.schedule('skor-fan-motm-10m', '6,16,26,36,46,56 * * * *', 'select private.fan_motm_tick()');
end $$;
