-- Fans League, phase 1 (v288)
--  1. One prediction per fan per match: public.fan_predictions is the only prediction store. Fan Leagues score it for
--     their members (matches that kick off after the fan joined); fan_league_predictions takes no new writes.
--  2. Settlement on the regulation-time score (90' + stoppage; extra time and penalties excluded), only when the result
--     is final and not under review or protest. Optional per league: wait for the organiser's result confirmation.
--     Corrections, reopened matches and reviews reverse and re-score. Cancelled / abandoned: void.
--  3. Check-in: the organiser picks "location" (inside the venue radius) or "location_code" (inside the radius + a
--     4-digit code that changes every minute, shown to the organiser and the match officials). Weak or missing GPS goes
--     to an approval queue (no points until approved); clearly outside the radius is refused; one match at a time.
--  4. Fan League points (except predictions, which already feed it) also build lifetime fan XP; reversals mirror.
--  5. Scoring rules are versioned. Matches are scored with the rules in force at kick-off; mid-season changes are logged.
--  6. Weekly award run: close week -> provisional winners (hidden) -> review -> publish. Winners lock once announced.
--  7. Leaderboards: rank movement, points per active supporter, suspended fans excluded, published tie-breaks.
--  8. Matchday streaks (consecutive matchdays with a check-in or prediction; days without matches never break them).
--  9. IHFL groups are labelled "Hostel".

-- ---------- schema ----------
alter table public.fan_leagues add column if not exists settle_on text not null default 'final';
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'fan_leagues_settle_on_check') then
    alter table public.fan_leagues add constraint fan_leagues_settle_on_check check (settle_on in ('final', 'confirmed'));
  end if;
end $$;

alter table public.fan_league_points add column if not exists meta jsonb not null default '{}'::jsonb;
alter table public.fan_league_points add column if not exists rules_version int;

alter table public.fan_league_checkins add column if not exists status text not null default 'approved';
alter table public.fan_league_checkins add column if not exists distance_m double precision;
alter table public.fan_league_checkins add column if not exists code_ok boolean;
alter table public.fan_league_checkins add column if not exists reviewed_by uuid;
alter table public.fan_league_checkins add column if not exists reviewed_at timestamptz;
alter table public.fan_league_checkins add column if not exists review_note text;
alter table public.fan_league_checkins drop constraint if exists fan_league_checkins_method_check;
alter table public.fan_league_checkins add constraint fan_league_checkins_method_check check (method in ('qr', 'staff', 'location', 'location_code'));
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'fan_league_checkins_status_check') then
    alter table public.fan_league_checkins add constraint fan_league_checkins_status_check check (status in ('approved', 'pending', 'rejected'));
  end if;
end $$;
create index if not exists fan_league_checkins_review_idx on public.fan_league_checkins (league_id, status, created_at desc);

alter table public.fan_league_awards drop constraint if exists fan_league_awards_status_check;
alter table public.fan_league_awards add constraint fan_league_awards_status_check check (status in ('pending', 'provisional', 'announced', 'contacted', 'claimed', 'redeemed', 'unclaimed'));

create table if not exists public.fan_league_rule_versions (
  id uuid primary key default gen_random_uuid(),
  league_id uuid not null references public.fan_leagues(id) on delete cascade,
  version int not null,
  points jsonb not null, checkin jsonb not null, features jsonb not null, settle_on text not null,
  effective_from timestamptz not null,
  mid_season boolean not null default false,
  created_by uuid, created_at timestamptz not null default now(),
  unique (league_id, version)
);
alter table public.fan_league_rule_versions enable row level security;

-- Per-league secret for the rotating check-in code (never leaves the database).
create table if not exists private.fl_secrets (league_id uuid primary key references public.fan_leagues(id) on delete cascade, secret text not null);
create table if not exists private.fl_code_attempts (league_id uuid, match_id text, user_id uuid, wrong int not null default 0, last_at timestamptz not null default now(), primary key (league_id, match_id, user_id));

insert into private.fl_secrets (league_id, secret) select id, replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '') from public.fan_leagues on conflict do nothing;

-- Rule version 1 for existing leagues applies to every match so far.
insert into public.fan_league_rule_versions (league_id, version, points, checkin, features, settle_on, effective_from, created_by)
select id, 1, points, checkin, features, settle_on, '-infinity', created_by from public.fan_leagues l
where not exists (select 1 from public.fan_league_rule_versions v where v.league_id = l.id);

-- IHFL: fans support hostels; check-in uses the venue radius (organiser can switch to location + code).
update public.fan_leagues set group_label = 'Hostel',
  checkin = checkin || jsonb_build_object('method', coalesce(checkin->>'method', 'location'), 'max_accuracy_m', coalesce((checkin->>'max_accuracy_m')::int, 150))
where slug = 'ihfl6';
update public.fan_leagues set checkin = checkin || jsonb_build_object('method', 'location') where not (checkin ? 'method');

-- ---------- helpers ----------
-- Regulation-time score: 90 minutes + stoppage. home_score_90 is recorded when a match goes to extra time.
create or replace function private.fl_reg_score(m public.matches) returns int[]
language sql immutable set search_path to '' as $$
  select array[coalesce(m.home_score_90, m.home_score), coalesce(m.away_score_90, m.away_score)];
$$;

create or replace function private.fl_pred_result(ph int, pa int, rh int, ra int) returns text
language sql immutable set search_path to '' as $$
  select case when ph is null or pa is null or rh is null or ra is null then null
              when ph = rh and pa = ra then 'exact'
              when sign(ph - pa) = sign(rh - ra) then 'outcome' else 'wrong' end;
$$;

-- Final enough to score: completed, both scores in, not under review or protest, and (if the league asks) confirmed.
create or replace function private.fl_result_final(m public.matches, p_settle_on text) returns boolean
language sql immutable set search_path to '' as $$
  select private.fl_is_final(m) and m.home_score is not null and m.away_score is not null
    and not coalesce(m.result_under_review, false)
    and lower(coalesce(m.protest_status, 'none')) in ('none', '', 'resolved', 'rejected', 'dismissed', 'withdrawn', 'closed')
    and (coalesce(p_settle_on, 'final') = 'final' or upper(coalesce(m.final_score_confirmation_status, '')) in ('CONFIRMED', 'PUBLISHED'));
$$;

-- Points rules in force at a moment (kick-off for predictions).
create or replace function private.fl_rules_at(p_league uuid, p_at timestamptz) returns public.fan_league_rule_versions
language sql stable security definer set search_path to '' as $$
  select * from public.fan_league_rule_versions where league_id = p_league and effective_from <= coalesce(p_at, now())
  order by effective_from desc, version desc limit 1;
$$;

create or replace function private.fl_dist_m(lat1 float8, lng1 float8, lat2 float8, lng2 float8) returns float8
language sql immutable set search_path to '' as $$
  select 6371000 * 2 * asin(sqrt(power(sin(radians(lat2 - lat1) / 2), 2) + cos(radians(lat1)) * cos(radians(lat2)) * power(sin(radians(lng2 - lng1) / 2), 2)));
$$;

-- 4-digit code for a league + match + minute bucket.
create or replace function private.fl_code(p_league uuid, p_match text, p_bucket bigint) returns text
language sql stable security definer set search_path to '' as $$
  select lpad(((('x' || substr(encode(sha256(convert_to(s.secret || ':' || p_match || ':' || p_bucket, 'UTF8')), 'hex'), 1, 7))::bit(28)::int) % 10000)::text, 4, '0')
  from private.fl_secrets s where s.league_id = p_league;
$$;
create or replace function private.fl_bucket() returns bigint language sql stable set search_path to '' as $$ select floor(extract(epoch from now()) / 60)::bigint; $$;

-- Award with an explicit status (pending check-ins), result details and the rule version used.
create or replace function private.fl_award_x(p_league uuid, p_user uuid, p_activity text, p_ref text, p_points int, p_desc text, p_verif text, p_by uuid,
  p_status text default 'approved', p_meta jsonb default '{}'::jsonb, p_version int default null)
returns uuid language plpgsql security definer set search_path to '' as $$
declare grp text; nid uuid;
begin
  if coalesce(p_points, 0) = 0 then return null; end if;
  select group_team_id into grp from public.fan_league_members where league_id = p_league and user_id = p_user;
  insert into public.fan_league_points (league_id, user_id, activity, ref_id, points, group_team_id, description, verification, verified_by, status, meta, rules_version)
  values (p_league, p_user, p_activity, p_ref, p_points, grp, p_desc, p_verif, p_by, coalesce(p_status, 'approved'), coalesce(p_meta, '{}'::jsonb), p_version)
  on conflict do nothing returning id into nid;
  if nid is not null then
    update public.fan_league_members set group_locked_at = coalesce(group_locked_at, now()) where league_id = p_league and user_id = p_user and group_team_id is not null;
  end if;
  return nid;
end $$;

create or replace function private.fl_award(p_league uuid, p_user uuid, p_activity text, p_ref text, p_points int, p_desc text, p_verif text, p_by uuid)
returns uuid language sql security definer set search_path to '' as $$
  select private.fl_award_x(p_league, p_user, p_activity, p_ref, p_points, p_desc, p_verif, p_by, 'approved', '{}'::jsonb, null);
$$;

-- ---------- 1+2. unified predictions and settlement ----------
-- Copy any Fan-League-only predictions into the shared store (fans keep them), bypassing the kick-off guard.
do $$
declare r record;
begin
  perform set_config('skor.football_settle', 'on', true);
  for r in select p.*, m.tournament_id t from public.fan_league_predictions p join public.matches m on m.id = p.match_id
           where not exists (select 1 from public.fan_predictions f where f.user_id = p.user_id::text and f.match_id = p.match_id) loop
    insert into public.fan_predictions (user_id, created_by, match_id, tournament_id, predicted_home_score, predicted_away_score, predicted_outcome, extras, confidence_level, confidence_multiplier, combo_size, prediction_type, created_at)
    values (r.user_id::text, r.user_id, r.match_id, r.t, r.home_score, r.away_score,
      case when r.home_score > r.away_score then 'home' when r.away_score > r.home_score then 'away' else 'draw' end, '{}'::jsonb, 'normal', 1, 0, 'match_winner', r.created_at)
    on conflict do nothing;
  end loop;
  perform set_config('skor.football_settle', '', true);
end $$;
comment on table public.fan_league_predictions is 'Retired in v288: Fan Leagues score public.fan_predictions. Kept for history; no new writes.';

-- Predicting in a Fan League saves the fan's one shared prediction (keeping any extras and confidence they set elsewhere).
create or replace function public.skor_fl_predict(p_league uuid, p_match text, p_home int, p_away int) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare l public.fan_leagues; m public.matches; me public.fan_league_members; cur public.fan_predictions;
begin
  if auth.uid() is null then raise exception 'Sign in to predict' using errcode = '42501'; end if;
  select * into l from public.fan_leagues where id = p_league;
  if l.id is null or l.status <> 'published' or not coalesce((l.features->>'predictions')::boolean, true) then raise exception 'Predictions are not open'; end if;
  me := private.fl_member(l.id);
  if me.id is null then raise exception 'Join the Fan League first'; end if;
  if me.status <> 'active' then raise exception 'Your Fan League account is suspended'; end if;
  select * into m from public.matches where id = p_match and tournament_id = l.tournament_id;
  if m.id is null then raise exception 'Match not found in this competition'; end if;
  select * into cur from public.fan_predictions where user_id = auth.uid()::text and match_id = m.id and pick_format is null;
  perform public.skor_save_match_prediction(m.id, p_home, p_away, coalesce(cur.extras, '{}'::jsonb), coalesce(cur.confidence_level, 'normal'), null);
  return jsonb_build_object('ok', true, 'home', p_home, 'away', p_away);
end $$;

-- Score (or re-score, reverse, void) every member's prediction for a match, in every Fan League of its competition.
create or replace function private.fl_score_match(p_match text) returns int
language plpgsql security definer set search_path to '' as $$
declare m public.matches; l public.fan_leagues; fp record; res text; pts int; cur public.fan_league_points; n int := 0; reg int[]; ko timestamptz;
  rv public.fan_league_rule_versions; final boolean; voided boolean;
begin
  select * into m from public.matches where id = p_match;
  if m.id is null then return 0; end if;
  reg := private.fl_reg_score(m); ko := private.match_kickoff_at(m);
  voided := lower(coalesce(m.status, '')) in ('cancelled', 'abandoned');
  for l in select * from public.fan_leagues where tournament_id = m.tournament_id loop
    final := private.fl_result_final(m, l.settle_on);
    rv := private.fl_rules_at(l.id, ko);
    for fp in select f.predicted_home_score ph, f.predicted_away_score pa, mb.user_id
              from public.fan_predictions f join public.fan_league_members mb on mb.league_id = l.id and mb.user_id::text = f.user_id
              where f.match_id = m.id and f.pick_format is null and (ko is null or mb.joined_at <= ko) loop
      select * into cur from public.fan_league_points where league_id = l.id and user_id = fp.user_id and activity = 'prediction' and ref_id = m.id and reversal_of is null and reversed_at is null;
      if voided or not final then
        -- Void, reopened, under review or protest: take back any points until the result is final again.
        if cur.id is not null then perform private.fl_reverse(cur.id, case when voided then 'Match ' || lower(m.status) || ': prediction void' else 'Result under review: points held' end, null); end if;
        n := n + 1; continue;
      end if;
      res := private.fl_pred_result(fp.ph, fp.pa, reg[1], reg[2]);
      pts := case res when 'exact' then coalesce((coalesce(rv.points, l.points)->>'exact')::int, 10)
                      when 'outcome' then coalesce((coalesce(rv.points, l.points)->>'outcome')::int, 5) else 0 end;
      if cur.id is not null and (cur.points <> pts or coalesce(cur.meta->>'result', '') <> res) then
        perform private.fl_reverse(cur.id, 'Result changed: prediction re-scored', null); cur := null;
      end if;
      if cur.id is null and pts > 0 then
        perform private.fl_award_x(l.id, fp.user_id, 'prediction', m.id, pts,
          initcap(res) || ' · ' || m.home_team_name || ' ' || reg[1] || '-' || reg[2] || ' ' || m.away_team_name, 'result', null, 'approved',
          jsonb_build_object('result', res, 'pick', fp.ph || '-' || fp.pa, 'score', reg[1] || '-' || reg[2]), rv.version);
      end if;
      n := n + 1;
    end loop;
  end loop;
  return n;
exception when others then
  raise warning 'fl_score_match %: %', p_match, sqlerrm; return 0;
end $$;

create or replace function private.trg_fl_match() returns trigger
language plpgsql security definer set search_path to '' as $$
begin
  if not exists (select 1 from public.fan_leagues where tournament_id = new.tournament_id) then return null; end if;
  if upper(replace(coalesce(new.match_period, ''), ' ', '_')) = 'SECOND_HALF' and upper(replace(coalesce(old.match_period, ''), ' ', '_')) is distinct from 'SECOND_HALF' then
    insert into private.fl_match_phase (match_id, second_half_at) values (new.id, now()) on conflict (match_id) do nothing;
  end if;
  if (new.status, new.home_score, new.away_score, new.home_score_90, new.away_score_90, new.result_under_review, new.protest_status, new.final_score_confirmation_status)
     is distinct from (old.status, old.home_score, old.away_score, old.home_score_90, old.away_score_90, old.result_under_review, old.protest_status, old.final_score_confirmation_status)
     and (private.fl_is_final(new) or private.fl_is_final(old) or lower(coalesce(new.status, '')) in ('cancelled', 'abandoned')) then
    perform private.fl_score_match(new.id);
  end if;
  return null;
end $$;
drop trigger if exists zz_fan_league_match on public.matches;
create trigger zz_fan_league_match after update of status, home_score, away_score, match_period, home_score_90, away_score_90, result_under_review, protest_status, final_score_confirmation_status
  on public.matches for each row execute function private.trg_fl_match();

-- Shared predictions (SKOR-wide fan XP) also settle on the regulation-time score.
create or replace function private.settle_football_predictions(p_match_id text)
returns integer language plpgsql security definer set search_path to '' as $$
declare m public.matches; fp public.fan_predictions; first_scorer text; r jsonb; n int := 0; st text; flag text; reg int[];
begin
  select * into m from public.matches where id = p_match_id;
  if m.id is null or m.waug_event_id is not null or lower(coalesce(m.sport, 'football')) <> 'football' then return 0; end if;
  st := lower(coalesce(m.status, ''));
  reg := private.fl_reg_score(m);
  select e.player_name into first_scorer from public.match_events e
   where e.match_id = m.id and lower(e.event_type) in ('goal', 'penalty_goal')
     and lower(coalesce(e.status, 'confirmed')) not in ('rejected', 'deleted', 'void', 'voided', 'cancelled')
     and coalesce(trim(e.player_name), '') <> ''
   order by e.minute nulls last, e.created_at limit 1;
  flag := coalesce(current_setting('skor.football_settle', true), '');
  perform set_config('skor.football_settle', 'on', true);
  for fp in select * from public.fan_predictions where match_id = m.id and pick_format is null for update loop
    if st in ('cancelled', 'postponed', 'abandoned') then
      update public.fan_predictions set is_settled = true, points_awarded = 0, actual_outcome = 'void', scored_at = now(),
        actual_payload = jsonb_build_object('void', true, 'reason', st) where id = fp.id and (not coalesce(is_settled, false) or actual_outcome is distinct from 'void');
    elsif st in ('completed', 'ft', 'finished', 'ended', 'full_time', 'full time') and reg[1] is not null and reg[2] is not null then
      r := private.football_pick_points(fp.predicted_home_score, fp.predicted_away_score, coalesce(fp.extras, '{}'::jsonb), fp.confidence_level,
                                        reg[1], reg[2], first_scorer, nullif(trim(m.man_of_match_name), ''));
      r := r || jsonb_build_object('home', reg[1], 'away', reg[2], 'first_scorer', first_scorer, 'motm', nullif(trim(m.man_of_match_name), ''));
      update public.fan_predictions set is_settled = true, points_awarded = (r->>'points')::int, actual_outcome = r->>'outcome',
        actual_payload = r, scored_at = coalesce(scored_at, now())
       where id = fp.id and (not coalesce(is_settled, false) or points_awarded is distinct from (r->>'points')::int or actual_payload is distinct from r);
    elsif coalesce(fp.is_settled, false) then
      update public.fan_predictions set is_settled = false, points_awarded = 0, actual_outcome = null, actual_payload = null, scored_at = null where id = fp.id;
    end if;
    n := n + 1;
  end loop;
  perform set_config('skor.football_settle', flag, true);
  return n;
end $$;

-- A league's view of a fan's prediction for a match (null when the fan has none or it doesn't count here).
create or replace function private.fl_pick(p_league uuid, p_match text, p_user uuid) returns public.fan_predictions
language sql stable security definer set search_path to '' as $$
  select f.* from public.fan_predictions f where f.user_id = p_user::text and f.match_id = p_match and f.pick_format is null;
$$;

create or replace function public.skor_fl_fixtures(p_league uuid) returns jsonb
language plpgsql stable security definer set search_path to '' as $$
declare l public.fan_leagues;
begin
  select * into l from public.fan_leagues where id = p_league;
  if l.id is null then raise exception 'Fan League not found'; end if;
  return jsonb_build_object(
    'upcoming', coalesce((select jsonb_agg(f order by f->>'date', f->>'time') from (
        select jsonb_build_object('id', m.id, 'home', m.home_team_name, 'away', m.away_team_name, 'home_id', m.home_team_id, 'away_id', m.away_team_id,
          'home_logo', (select x.logo_url from public.teams x where x.id = m.home_team_id), 'away_logo', (select x.logo_url from public.teams x where x.id = m.away_team_id),
          'date', m.match_date, 'time', m.match_time, 'venue', m.venue, 'round', m.round_name, 'kickoff', private.match_kickoff_at(m),
          'open', lower(coalesce(m.status, 'scheduled')) in ('scheduled', 'upcoming', 'not started', 'not_started') and (private.match_kickoff_at(m) is null or now() < private.match_kickoff_at(m)),
          'mine', (select jsonb_build_object('home', p.predicted_home_score, 'away', p.predicted_away_score) from private.fl_pick(l.id, m.id, auth.uid()) p where p.id is not null),
          'count', (select count(*) from public.fan_predictions p join public.fan_league_members mb on mb.league_id = l.id and mb.user_id::text = p.user_id where p.match_id = m.id and p.pick_format is null)) f
        from public.matches m where m.tournament_id = l.tournament_id and not private.fl_is_final(m)
          and lower(coalesce(m.status, '')) not in ('cancelled', 'postponed', 'abandoned')
        order by m.match_date nulls last, m.match_time limit 30) z), '[]'::jsonb),
    'recent', coalesce((select jsonb_agg(f order by f->>'date' desc) from (
        select jsonb_build_object('id', m.id, 'home', m.home_team_name, 'away', m.away_team_name, 'date', m.match_date,
          'home_score', (private.fl_reg_score(m))[1], 'away_score', (private.fl_reg_score(m))[2], 'pens', case when m.went_to_pens then m.home_score_pens || '-' || m.away_score_pens end,
          'mine', (select jsonb_build_object('home', p.predicted_home_score, 'away', p.predicted_away_score,
              'result', case when private.fl_result_final(m, l.settle_on) then private.fl_pred_result(p.predicted_home_score, p.predicted_away_score, (private.fl_reg_score(m))[1], (private.fl_reg_score(m))[2]) end,
              'points', (select x.points from public.fan_league_points x where x.league_id = l.id and x.user_id = auth.uid() and x.activity = 'prediction' and x.ref_id = m.id and x.reversal_of is null and x.reversed_at is null),
              'status', case when lower(coalesce(m.status, '')) in ('cancelled', 'abandoned') then 'void' when private.fl_result_final(m, l.settle_on) then 'scored' when private.fl_is_final(m) then 'review' else 'open' end,
              'counts', exists (select 1 from public.fan_league_members mb where mb.league_id = l.id and mb.user_id = auth.uid() and (private.match_kickoff_at(m) is null or mb.joined_at <= private.match_kickoff_at(m))))
            from private.fl_pick(l.id, m.id, auth.uid()) p where p.id is not null)) f
        from public.matches m where m.tournament_id = l.tournament_id and (private.fl_is_final(m) or private.fl_is_live(m))
        order by m.match_date desc nulls last, m.match_time desc limit 12) z), '[]'::jsonb));
end $$;

-- ---------- 3. check-in ----------
drop function if exists public.skor_fl_checkin(uuid, text, double precision, double precision, double precision);
create or replace function public.skor_fl_checkin(p_league uuid, p_match text, p_lat double precision default null, p_lng double precision default null,
  p_acc double precision default null, p_code text default null)
returns jsonb language plpgsql security definer set search_path to '' as $$
declare l public.fan_leagues; m public.matches; me public.fan_league_members; c public.fan_league_checkins; other record;
  method text; vlat float8; vlng float8; radius float8; maxacc float8; dist float8; st text := 'approved'; reason text; code_ok boolean; att_wrong int; pts int; b bigint;
begin
  if auth.uid() is null then raise exception 'Sign in to check in' using errcode = '42501'; end if;
  select * into l from public.fan_leagues where id = p_league;
  if l.id is null or l.status <> 'published' or not coalesce((l.features->>'attendance')::boolean, true) then raise exception 'Check-in is not open for this Fan League'; end if;
  me := private.fl_member(l.id);
  if me.id is null then raise exception 'Join the Fan League first'; end if;
  if me.status <> 'active' then raise exception 'Your Fan League account is suspended'; end if;
  select * into m from public.matches where id = p_match and tournament_id = l.tournament_id;
  if m.id is null then raise exception 'Match not found in this competition'; end if;
  select * into c from public.fan_league_checkins where league_id = l.id and match_id = m.id and user_id = auth.uid();
  if c.id is not null then return jsonb_build_object('ok', true, 'already', true, 'points', 0, 'status', c.status, 'match', m.home_team_name || ' vs ' || m.away_team_name); end if;
  if not private.fl_checkin_open(m, coalesce((l.checkin->>'second_half_minutes')::int, 15)) then raise exception 'Check-in for this match is closed'; end if;
  -- One match at a time: a fan can't be at two grounds within the same 100 minutes.
  select x.match_id, mm.home_team_name || ' vs ' || mm.away_team_name nm into other from public.fan_league_checkins x join public.matches mm on mm.id = x.match_id
  where x.league_id = l.id and x.user_id = auth.uid() and x.status <> 'rejected' and x.match_id <> m.id and x.created_at > now() - interval '100 minutes' limit 1;
  if other.match_id is not null then raise exception 'You already checked in at % in the last 100 minutes. One match at a time.', other.nm; end if;

  method := coalesce(nullif(l.checkin->>'method', ''), 'location');
  vlat := (l.checkin->>'lat')::float8; vlng := (l.checkin->>'lng')::float8;
  radius := least(2000, greatest(30, coalesce((l.checkin->>'radius_m')::float8, 150)));
  maxacc := least(500, greatest(20, coalesce((l.checkin->>'max_accuracy_m')::float8, 150)));

  if method = 'location_code' then
    select wrong into att_wrong from private.fl_code_attempts where league_id = l.id and match_id = m.id and user_id = auth.uid();
    if coalesce(att_wrong, 0) >= 5 then raise exception 'Too many wrong codes. Ask the organiser or a match official to check you in.'; end if;
    b := private.fl_bucket();
    code_ok := coalesce(regexp_replace(p_code, '\D', '', 'g') in (private.fl_code(l.id, m.id, b), private.fl_code(l.id, m.id, b - 1)), false);
    if not code_ok then
      insert into private.fl_code_attempts (league_id, match_id, user_id, wrong) values (l.id, m.id, auth.uid(), 1)
      on conflict (league_id, match_id, user_id) do update set wrong = private.fl_code_attempts.wrong + 1, last_at = now();
      -- Returned, not raised, so the attempt count is kept.
      return jsonb_build_object('ok', false, 'code_required', true, 'attempts_left', greatest(0, 4 - coalesce(att_wrong, 0)),
        'error', case when nullif(p_code, '') is null then 'Enter the matchday code shown by the organiser or a match official' else 'That code is wrong or has expired. Codes change every minute.' end);
    end if;
  end if;

  if vlat is null or vlng is null then
    if code_ok then st := 'approved'; else st := 'pending'; reason := 'Venue location not set by the organiser'; end if;
  elsif p_lat is null or p_lng is null then
    st := 'pending'; reason := 'No location shared';
  else
    dist := private.fl_dist_m(vlat, vlng, p_lat, p_lng);
    if coalesce(p_acc, 9999) > maxacc then
      if dist - coalesce(p_acc, 0) > radius + 1000 then
        raise exception 'You seem to be about % km from the venue. Check in at the ground.', round((dist / 1000.0)::numeric, 1);
      end if;
      st := 'pending'; reason := 'Weak GPS signal (±' || round(coalesce(p_acc, 0)) || ' m)';
    elsif dist <= radius then st := 'approved';
    elsif dist - coalesce(p_acc, 0) > radius then
      raise exception 'You seem to be about % from the venue. Check in at the ground.', case when dist >= 1000 then round((dist / 1000.0)::numeric, 1) || ' km' else round(dist) || ' m' end;
    else st := 'pending'; reason := 'At the edge of the venue area (' || round(dist) || ' m)';
    end if;
  end if;

  insert into public.fan_league_checkins (league_id, match_id, user_id, method, lat, lng, accuracy_m, flagged, flag_reason, status, distance_m, code_ok)
  values (l.id, m.id, auth.uid(), method, p_lat, p_lng, p_acc, st <> 'approved', reason, st, dist, code_ok) on conflict do nothing;
  pts := coalesce((l.points->>'attendance')::int, 10);
  perform private.fl_award_x(l.id, auth.uid(), 'attendance', m.id, pts, m.home_team_name || ' vs ' || m.away_team_name, method, null, st,
    jsonb_build_object('distance_m', round(dist), 'code', code_ok), (select max(version) from public.fan_league_rule_versions where league_id = l.id));
  return jsonb_build_object('ok', true, 'already', false, 'points', pts, 'status', st, 'reason', reason, 'flagged', st <> 'approved', 'match', m.home_team_name || ' vs ' || m.away_team_name);
end $$;

create or replace function public.skor_fl_checkin_options(p_league uuid) returns jsonb
language plpgsql stable security definer set search_path to '' as $$
declare l public.fan_leagues; mins int;
begin
  select * into l from public.fan_leagues where id = p_league;
  if l.id is null then raise exception 'Fan League not found'; end if;
  mins := coalesce((l.checkin->>'second_half_minutes')::int, 15);
  return jsonb_build_object('enabled', coalesce((l.features->>'attendance')::boolean, true) and l.status = 'published',
    'points', coalesce((l.points->>'attendance')::int, 10), 'second_half_minutes', mins,
    'method', coalesce(nullif(l.checkin->>'method', ''), 'location'), 'needs_code', l.checkin->>'method' = 'location_code',
    'venue_set', (l.checkin->>'lat') is not null, 'radius_m', coalesce((l.checkin->>'radius_m')::int, 150),
    'live', coalesce((select jsonb_agg(jsonb_build_object('id', m.id, 'home', m.home_team_name, 'away', m.away_team_name, 'venue', m.venue,
               'status', m.status, 'period', m.match_period, 'home_score', m.home_score, 'away_score', m.away_score,
               'open', private.fl_checkin_open(m, mins),
               'checked_in', exists (select 1 from public.fan_league_checkins c where c.league_id = l.id and c.match_id = m.id and c.user_id = auth.uid() and c.status <> 'rejected'),
               'checkin_status', (select c.status from public.fan_league_checkins c where c.league_id = l.id and c.match_id = m.id and c.user_id = auth.uid())) order by m.match_time)
             from public.matches m where m.tournament_id = l.tournament_id and private.fl_is_live(m)), '[]'::jsonb),
    'next', (select jsonb_build_object('id', m.id, 'home', m.home_team_name, 'away', m.away_team_name, 'date', m.match_date, 'time', m.match_time, 'venue', m.venue)
             from public.matches m where m.tournament_id = l.tournament_id and lower(coalesce(m.status, '')) in ('scheduled', 'upcoming', 'not started')
             and m.match_date >= (now() at time zone 'Africa/Lagos')::date order by m.match_date, m.match_time limit 1));
end $$;

-- Current codes for live matches: organisers see every live match; accepted match officials see their own matches.
create or replace function public.skor_fl_codes(p_league uuid) returns jsonb
language plpgsql stable security definer set search_path to '' as $$
declare l public.fan_leagues; manage boolean; b bigint := private.fl_bucket(); mins int;
begin
  select * into l from public.fan_leagues where id = p_league;
  if l.id is null then raise exception 'Fan League not found'; end if;
  manage := private.fl_can_manage(l.id);
  mins := coalesce((l.checkin->>'second_half_minutes')::int, 15);
  return jsonb_build_object('method', coalesce(nullif(l.checkin->>'method', ''), 'location'), 'seconds_left', 60 - (extract(epoch from now())::bigint % 60), 'can_manage', manage,
    'matches', coalesce((select jsonb_agg(jsonb_build_object('id', m.id, 'home', m.home_team_name, 'away', m.away_team_name, 'open', private.fl_checkin_open(m, mins),
        'code', private.fl_code(l.id, m.id, b),
        'checked_in', (select count(*) from public.fan_league_checkins c where c.league_id = l.id and c.match_id = m.id and c.status = 'approved'),
        'pending', (select count(*) from public.fan_league_checkins c where c.league_id = l.id and c.match_id = m.id and c.status = 'pending')) order by m.match_time)
      from public.matches m where m.tournament_id = l.tournament_id and private.fl_is_live(m)
        and (manage or exists (select 1 from public.match_assignments a where a.match_id = m.id and private.skor_ref_is_mine(a) and lower(coalesce(a.status, '')) in ('accepted', 'active')))), '[]'::jsonb));
end $$;

-- Organiser approval queue for check-ins that couldn't be verified automatically.
create or replace function public.skor_fl_checkin_review(p_league uuid, p_ids uuid[], p_approve boolean, p_note text default null) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare c public.fan_league_checkins; n int := 0;
begin
  if not private.fl_can_manage(p_league) then raise exception 'Organiser access required' using errcode = '42501'; end if;
  if not p_approve and length(trim(coalesce(p_note, ''))) < 3 then raise exception 'Add a short reason for rejecting'; end if;
  for c in select * from public.fan_league_checkins where league_id = p_league and id = any(p_ids) and status = 'pending' for update loop
    update public.fan_league_checkins set status = case when p_approve then 'approved' else 'rejected' end, reviewed_by = auth.uid(), reviewed_at = now(),
      review_note = nullif(trim(coalesce(p_note, '')), '') where id = c.id;
    update public.fan_league_points set status = case when p_approve then 'approved' else 'rejected' end, verified_by = auth.uid()
    where league_id = p_league and user_id = c.user_id and activity = 'attendance' and ref_id = c.match_id and status = 'pending' and reversal_of is null;
    insert into public.fan_league_audit (league_id, actor, action, target_user, details)
    values (p_league, auth.uid(), case when p_approve then 'checkin_approved' else 'checkin_rejected' end, c.user_id, jsonb_build_object('match_id', c.match_id, 'note', p_note, 'reason', c.flag_reason));
    n := n + 1;
  end loop;
  return jsonb_build_object('ok', true, 'updated', n);
end $$;

create or replace function public.skor_fl_attendance(p_league uuid, p_match text default null) returns jsonb
language plpgsql stable security definer set search_path to '' as $$
begin
  if not private.fl_can_manage(p_league) then raise exception 'Organiser access required' using errcode = '42501'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'match_id', c.match_id, 'match', m.home_team_name || ' vs ' || m.away_team_name, 'date', m.match_date,
      'fan', mb.display_name, 'group', t.name, 'at', c.created_at, 'method', c.method, 'flagged', c.flagged, 'flag_reason', c.flag_reason,
      'status', c.status, 'distance_m', round(c.distance_m), 'accuracy_m', round(c.accuracy_m), 'review_note', c.review_note) order by (c.status = 'pending') desc, c.created_at desc)
    from public.fan_league_checkins c join public.fan_league_members mb on mb.league_id = c.league_id and mb.user_id = c.user_id
    left join public.teams t on t.id = mb.group_team_id left join public.matches m on m.id = c.match_id
    where c.league_id = p_league and (p_match is null or c.match_id = p_match)), '[]'::jsonb);
end $$;

-- ---------- 4. Fan League points build lifetime fan XP ----------
create or replace function private.trg_fl_points_xp() returns trigger
language plpgsql security definer set search_path to '' as $$
declare t text; live boolean; was boolean;
begin
  if new.activity in ('prediction', 'reversal') then return null; end if;   -- predictions already give XP through the shared prediction
  select tournament_id into t from public.fan_leagues where id = new.league_id;
  live := new.status = 'approved' and new.reversed_at is null;
  was := tg_op = 'UPDATE' and old.status = 'approved' and old.reversed_at is null;
  if live and not was and (new.points > 0 or new.activity = 'adjustment') then
    perform private.fan_award(new.user_id, 'fan_league', new.id::text, new.points, t, jsonb_build_object('league_id', new.league_id, 'activity', new.activity));
  elsif was and not live and exists (select 1 from public.fan_xp_ledger x where x.user_id = new.user_id and x.source_type = 'fan_league' and x.source_id = new.id::text) then
    perform private.fan_award(new.user_id, 'fan_league_reversal', new.id::text, -new.points, t, jsonb_build_object('league_id', new.league_id, 'activity', new.activity));
  end if;
  return null;
end $$;
drop trigger if exists zz_fl_points_xp on public.fan_league_points;
create trigger zz_fl_points_xp after insert or update of status, reversed_at on public.fan_league_points for each row execute function private.trg_fl_points_xp();

do $$ declare r record; begin
  for r in select x.*, l.tournament_id t from public.fan_league_points x join public.fan_leagues l on l.id = x.league_id
           where x.activity not in ('prediction', 'reversal') and x.status = 'approved' and x.reversed_at is null and x.points > 0 loop
    perform private.fan_award(r.user_id, 'fan_league', r.id::text, r.points, r.t, jsonb_build_object('league_id', r.league_id, 'activity', r.activity));
  end loop;
end $$;

-- ---------- 5. organiser save with rule versions ----------
create or replace function public.skor_fl_save(p_tournament text, p_patch jsonb default '{}'::jsonb) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare t public.tournaments; l public.fan_leagues; before public.fan_leagues; base text; s text; n int := 1; p jsonb := coalesce(p_patch, '{}'::jsonb); started boolean; v_ver int; ck jsonb;
begin
  if auth.uid() is null then raise exception 'Sign in as the organiser' using errcode = '42501'; end if;
  select * into t from public.tournaments where id = p_tournament;
  if t.id is null then raise exception 'Competition not found'; end if;
  if not (private.can_manage_tournament(t.id) or private.current_user_is_admin()) then raise exception 'Organiser access required' using errcode = '42501'; end if;
  select * into l from public.fan_leagues where tournament_id = t.id for update;
  if l.id is null then
    base := trim(both '-' from regexp_replace(lower(coalesce(nullif(p->>'slug', ''), t.name)), '[^a-z0-9]+', '-', 'g'));
    base := left(coalesce(nullif(base, ''), 'fan-league'), 60); s := base;
    while exists (select 1 from public.fan_leagues where slug = s or s = any(previous_slugs)) loop n := n + 1; s := base || '-' || n; end loop;
    insert into public.fan_leagues (tournament_id, competition_id, slug, name, logo_url, created_by, checkin)
    values (t.id, t.competition_id, s, coalesce(nullif(p->>'name', ''), t.name || ' Fan League'), t.logo_url, auth.uid(), '{"second_half_minutes": 15, "method": "location", "radius_m": 150, "max_accuracy_m": 150}')
    returning * into l;
    insert into private.fl_secrets (league_id, secret) values (l.id, replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '')) on conflict do nothing;
    insert into public.fan_league_audit (league_id, actor, action) values (l.id, auth.uid(), 'created');
  end if;
  before := l;
  ck := case when jsonb_typeof(p->'checkin') = 'object' then p->'checkin' else '{}'::jsonb end;
  if ck ? 'method' and ck->>'method' not in ('location', 'location_code') then raise exception 'Choose a check-in method'; end if;
  if ck ? 'radius_m' then ck := ck || jsonb_build_object('radius_m', least(2000, greatest(30, (ck->>'radius_m')::int))); end if;
  if ck ? 'max_accuracy_m' then ck := ck || jsonb_build_object('max_accuracy_m', least(500, greatest(20, (ck->>'max_accuracy_m')::int))); end if;
  update public.fan_leagues set
    name = coalesce(nullif(p->>'name', ''), name),
    description = case when p ? 'description' then nullif(p->>'description', '') else description end,
    logo_url = case when p ? 'logo_url' then nullif(p->>'logo_url', '') else logo_url end,
    cover_url = case when p ? 'cover_url' then nullif(p->>'cover_url', '') else cover_url end,
    registration = coalesce(nullif(p->>'registration', ''), registration),
    group_label = coalesce(nullif(left(trim(p->>'group_label'), 30), ''), group_label),
    group_required = coalesce((p->>'group_required')::boolean, group_required),
    settle_on = case when p->>'settle_on' in ('final', 'confirmed') then p->>'settle_on' else settle_on end,
    features = case when jsonb_typeof(p->'features') = 'object' then features || (p->'features') else features end,
    points = case when jsonb_typeof(p->'points') = 'object' then points || (select coalesce(jsonb_object_agg(k, greatest(0, least(1000, (v #>> '{}')::int))), '{}'::jsonb) from jsonb_each(p->'points') x(k, v) where (v #>> '{}') ~ '^\d+$') else points end,
    checkin = checkin || ck,
    awards = case when jsonb_typeof(p->'awards') = 'array' then p->'awards' else awards end,
    status = coalesce(nullif(p->>'status', ''), status),
    published_at = case when p->>'status' = 'published' and published_at is null then now() else published_at end,
    updated_at = now()
  where id = l.id returning * into l;
  -- New rule version when anything that affects points changes. After the first kick-off it is marked mid-season.
  if not exists (select 1 from public.fan_league_rule_versions where league_id = l.id)
     or (l.points, l.checkin, l.features, l.settle_on) is distinct from (before.points, before.checkin, before.features, before.settle_on) then
    started := exists (select 1 from public.matches m where m.tournament_id = l.tournament_id and (private.fl_is_live(m) or private.fl_is_final(m)));
    select coalesce(max(version), 0) + 1 into v_ver from public.fan_league_rule_versions where league_id = l.id;
    insert into public.fan_league_rule_versions (league_id, version, points, checkin, features, settle_on, effective_from, mid_season, created_by)
    values (l.id, v_ver, l.points, l.checkin, l.features, l.settle_on, case when v_ver = 1 then '-infinity'::timestamptz else now() end, started and v_ver > 1, auth.uid());
    if started and v_ver > 1 then insert into public.fan_league_audit (league_id, actor, action, details) values (l.id, auth.uid(), 'rules_changed_mid_season', jsonb_build_object('version', v_ver, 'points', l.points, 'previous', before.points)); end if;
  end if;
  if p ? 'status' then insert into public.fan_league_audit (league_id, actor, action, details) values (l.id, auth.uid(), 'status', jsonb_build_object('status', l.status)); end if;
  if p ? 'points' then insert into public.fan_league_audit (league_id, actor, action, details) values (l.id, auth.uid(), 'points_rules', l.points); end if;
  return to_jsonb(l);
end $$;

-- ---------- public page, members, admin (shared predictions, pending check-ins, streaks) ----------
create or replace function private.fl_streak(p_league uuid, p_user uuid) returns jsonb
language plpgsql stable security definer set search_path to '' as $$
declare l public.fan_leagues; mb public.fan_league_members; d date; cur int := 0; best int := 0; run int := 0; counting boolean := true; act boolean;
begin
  select * into l from public.fan_leagues where id = p_league;
  select * into mb from public.fan_league_members where league_id = p_league and user_id = p_user;
  if mb.id is null then return jsonb_build_object('current', 0, 'best', 0); end if;
  -- Matchdays = dates with a played or live match since the fan joined, oldest first for "best", newest first for "current".
  for d in select distinct m.match_date from public.matches m where m.tournament_id = l.tournament_id and m.match_date is not null
           and (private.fl_is_final(m) or private.fl_is_live(m)) and m.match_date >= (mb.joined_at at time zone 'Africa/Lagos')::date order by 1 loop
    act := exists (select 1 from public.fan_league_checkins c join public.matches m on m.id = c.match_id where c.league_id = p_league and c.user_id = p_user and c.status = 'approved' and m.match_date = d)
        or exists (select 1 from public.fan_predictions f join public.matches m on m.id = f.match_id where f.user_id = p_user::text and f.pick_format is null and m.tournament_id = l.tournament_id and m.match_date = d);
    if act then run := run + 1; best := greatest(best, run); else run := 0; end if;
  end loop;
  cur := run;
  return jsonb_build_object('current', cur, 'best', best);
end $$;

create or replace function public.skor_fl_get(p_ref text) returns jsonb
language plpgsql stable security definer set search_path to '' as $$
declare l public.fan_leagues; t public.tournaments; me public.fan_league_members; manage boolean; my_points int; my_rank int; my_pending int;
begin
  select * into l from public.fan_leagues where slug = p_ref or id::text = p_ref or tournament_id = p_ref or p_ref = any(coalesce(previous_slugs, array[]::text[])) limit 1;
  if l.id is null then return jsonb_build_object('found', false); end if;
  manage := private.fl_can_manage(l.id);
  if l.status = 'draft' and not manage then return jsonb_build_object('found', false); end if;
  select * into t from public.tournaments where id = l.tournament_id;
  me := private.fl_member(l.id);
  if me.id is not null then
    select coalesce(sum(points) filter (where status = 'approved'), 0), coalesce(sum(points) filter (where status = 'pending'), 0) into my_points, my_pending
    from public.fan_league_points where league_id = l.id and user_id = me.user_id;
    select count(*) + 1 into my_rank from (select x.user_id, sum(x.points) s from public.fan_league_points x join public.fan_league_members mm on mm.league_id = x.league_id and mm.user_id = x.user_id and mm.status = 'active'
      where x.league_id = l.id and x.status = 'approved' group by x.user_id) z where z.s > my_points;
  end if;
  return jsonb_build_object('found', true, 'can_manage', manage,
    'league', to_jsonb(l) - 'created_by',
    'competition', jsonb_build_object('name', t.name, 'logo', t.logo_url, 'competition_id', t.competition_id, 'slug', t.slug),
    'groups', coalesce((select jsonb_agg(jsonb_build_object('id', x.id, 'name', x.name, 'logo', x.logo_url) order by x.name) from public.teams x
                        where x.tournament_id = l.tournament_id and lower(coalesce(x.registration_status, '')) in ('approved', 'confirmed', 'registered')), '[]'::jsonb),
    'stats', jsonb_build_object('fans', (select count(*) from public.fan_league_members where league_id = l.id),
      'checkins', (select count(*) from public.fan_league_checkins where league_id = l.id and status = 'approved'),
      'predictions', (select count(*) from public.fan_predictions f join public.matches m on m.id = f.match_id join public.fan_league_members mb on mb.league_id = l.id and mb.user_id::text = f.user_id
                      where m.tournament_id = l.tournament_id and f.pick_format is null)),
    'me', case when me.id is null then null else jsonb_build_object('display_name', me.display_name, 'group_team_id', me.group_team_id,
      'group_locked', me.group_locked_at is not null, 'status', me.status, 'points', my_points, 'pending_points', my_pending, 'rank', my_rank,
      'attended', (select count(*) from public.fan_league_checkins where league_id = l.id and user_id = me.user_id and status = 'approved'),
      'exact', (select count(*) from public.fan_league_points where league_id = l.id and user_id = me.user_id and activity = 'prediction' and meta->>'result' = 'exact' and reversal_of is null and reversed_at is null),
      'streak', private.fl_streak(l.id, me.user_id)) end);
end $$;

create or replace function public.skor_fl_members(p_league uuid, p_q text default null) returns jsonb
language plpgsql stable security definer set search_path to '' as $$
begin
  if not private.fl_can_manage(p_league) then raise exception 'Organiser access required' using errcode = '42501'; end if;
  return coalesce((select jsonb_agg(r order by (r->>'points')::int desc, r->>'display_name') from (
    select jsonb_build_object('user_id', mb.user_id, 'display_name', mb.display_name, 'group', t.name, 'group_id', mb.group_team_id, 'group_locked', mb.group_locked_at is not null,
      'status', mb.status, 'joined_at', mb.joined_at,
      'points', (select coalesce(sum(x.points), 0) from public.fan_league_points x where x.league_id = mb.league_id and x.user_id = mb.user_id and x.status = 'approved'),
      'attended', (select count(*) from public.fan_league_checkins c where c.league_id = mb.league_id and c.user_id = mb.user_id and c.status = 'approved'),
      'predictions', (select count(*) from public.fan_predictions f join public.matches m on m.id = f.match_id join public.fan_leagues fl on fl.id = mb.league_id
                      where f.user_id = mb.user_id::text and f.pick_format is null and m.tournament_id = fl.tournament_id)) r
    from public.fan_league_members mb left join public.teams t on t.id = mb.group_team_id
    where mb.league_id = p_league and (nullif(trim(coalesce(p_q, '')), '') is null or mb.display_name ilike '%' || trim(p_q) || '%')
    limit 300) z), '[]'::jsonb);
end $$;

create or replace function public.skor_fl_admin(p_league uuid) returns jsonb
language plpgsql stable security definer set search_path to '' as $$
declare l public.fan_leagues;
begin
  select * into l from public.fan_leagues where id = p_league;
  if l.id is null or not private.fl_can_manage(l.id) then raise exception 'Organiser access required' using errcode = '42501'; end if;
  return jsonb_build_object('league', to_jsonb(l),
    'stats', jsonb_build_object(
      'fans', (select count(*) from public.fan_league_members where league_id = l.id),
      'fans_with_group', (select count(*) from public.fan_league_members where league_id = l.id and group_team_id is not null),
      'checkins', (select count(*) from public.fan_league_checkins where league_id = l.id and status = 'approved'),
      'pending_checkins', (select count(*) from public.fan_league_checkins where league_id = l.id and status = 'pending'),
      'unique_attendees', (select count(distinct user_id) from public.fan_league_checkins where league_id = l.id and status = 'approved'),
      'repeat_attendees', (select count(*) from (select user_id from public.fan_league_checkins where league_id = l.id and status = 'approved' group by user_id having count(*) > 1) z),
      'flagged', (select count(*) from public.fan_league_checkins where league_id = l.id and status = 'pending'),
      'predictions', (select count(*) from public.fan_predictions f join public.matches m on m.id = f.match_id join public.fan_league_members mb on mb.league_id = l.id and mb.user_id::text = f.user_id
                      where m.tournament_id = l.tournament_id and f.pick_format is null),
      'points', (select coalesce(sum(points), 0) from public.fan_league_points where league_id = l.id and status = 'approved')),
    'rule_versions', coalesce((select jsonb_agg(jsonb_build_object('version', v.version, 'points', v.points, 'settle_on', v.settle_on, 'method', v.checkin->>'method',
        'effective_from', case when v.effective_from = '-infinity' then null else v.effective_from end, 'mid_season', v.mid_season) order by v.version desc)
      from public.fan_league_rule_versions v where v.league_id = l.id), '[]'::jsonb),
    'matches', coalesce((select jsonb_agg(jsonb_build_object('id', m.id, 'home', m.home_team_name, 'away', m.away_team_name, 'date', m.match_date, 'time', m.match_time,
        'status', m.status, 'live', private.fl_is_live(m), 'open', private.fl_checkin_open(m, coalesce((l.checkin->>'second_half_minutes')::int, 15)),
        'held', private.fl_is_final(m) and not private.fl_result_final(m, l.settle_on),
        'checkins', (select count(*) from public.fan_league_checkins c where c.league_id = l.id and c.match_id = m.id and c.status = 'approved'),
        'flagged', (select count(*) from public.fan_league_checkins c where c.league_id = l.id and c.match_id = m.id and c.status = 'pending'),
        'predictions', (select count(*) from public.fan_predictions f join public.fan_league_members mb on mb.league_id = l.id and mb.user_id::text = f.user_id where f.match_id = m.id and f.pick_format is null))
        order by m.match_date nulls last, m.match_time) from public.matches m where m.tournament_id = l.tournament_id), '[]'::jsonb));
end $$;

-- Staff check-in from the admin actions stays "approved"; it now records the new columns too.
create or replace function public.skor_fl_my_points(p_league uuid) returns jsonb
language sql stable security definer set search_path to '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('activity', activity, 'points', points, 'description', description, 'at', created_at, 'reversed', reversed_at is not null,
      'status', status, 'result', meta->>'result') order by created_at desc), '[]'::jsonb)
  from (select * from public.fan_league_points where league_id = p_league and user_id = auth.uid() and status in ('approved', 'pending') order by created_at desc limit 100) z;
$$;

-- ---------- 7. leaderboards ----------
create or replace function public.skor_fl_leaderboard(p_league uuid, p_scope text default 'season', p_week date default null) returns jsonb
language plpgsql stable security definer set search_path to '' as $$
declare l public.fan_leagues; wk date; ws timestamptz; we timestamptz; prev_end timestamptz;
begin
  select * into l from public.fan_leagues where id = p_league;
  if l.id is null then raise exception 'Fan League not found'; end if;
  wk := date_trunc('week', coalesce(p_week, (now() at time zone 'Africa/Lagos')::date))::date;   -- Monday
  ws := case when p_scope = 'week' then (wk::timestamp at time zone 'Africa/Lagos') end;
  we := case when p_scope = 'week' then ((wk + 7)::timestamp at time zone 'Africa/Lagos') end;
  prev_end := wk::timestamp at time zone 'Africa/Lagos';   -- season movement: rank change since this week started
  return jsonb_build_object('scope', p_scope, 'week_start', wk, 'week_end', wk + 6,
    'tie_breaks', jsonb_build_array('Points', 'Exact-score predictions', 'Matches attended', 'Reached the total first'),
    'fans', coalesce((select jsonb_agg(r order by (r->>'rank')::int) from (
      select jsonb_build_object('rank', s.rnk, 'display_name', mb.display_name, 'group', t.name, 'group_id', mb.group_team_id, 'points', s.pts, 'exact', s.exact, 'attended', s.att,
        'me', mb.user_id = auth.uid(), 'movement', case when p_scope = 'season' and pr.prnk is not null then pr.prnk - s.rnk end, 'new', p_scope = 'season' and pr.prnk is null) r
      from (select z.*, row_number() over (order by z.pts desc, z.exact desc, z.att desc, z.last_at asc) rnk from (
              select x.user_id, sum(x.points) pts, max(x.created_at) last_at,
                count(*) filter (where x.activity = 'prediction' and x.meta->>'result' = 'exact' and x.reversed_at is null and x.reversal_of is null) exact,
                count(*) filter (where x.activity = 'attendance' and x.reversed_at is null and x.reversal_of is null) att
              from public.fan_league_points x join public.fan_league_members m2 on m2.league_id = x.league_id and m2.user_id = x.user_id and m2.status = 'active'
              where x.league_id = l.id and x.status = 'approved' and (ws is null or (x.created_at >= ws and x.created_at < we)) group by x.user_id having sum(x.points) > 0) z) s
      join public.fan_league_members mb on mb.league_id = l.id and mb.user_id = s.user_id
      left join public.teams t on t.id = mb.group_team_id
      left join (select q.user_id, row_number() over (order by q.pts desc, q.last_at asc) prnk from (
              select x.user_id, sum(x.points) pts, max(x.created_at) last_at from public.fan_league_points x
              join public.fan_league_members m3 on m3.league_id = x.league_id and m3.user_id = x.user_id and m3.status = 'active'
              where x.league_id = l.id and x.status = 'approved' and x.created_at < prev_end group by x.user_id having sum(x.points) > 0) q) pr on pr.user_id = s.user_id
      where s.rnk <= 100 or mb.user_id = auth.uid()) z), '[]'::jsonb),
    'groups', coalesce((select jsonb_agg(r order by (r->>'rank')::int) from (
      select jsonb_build_object('rank', row_number() over (order by g.pts desc, g.fans desc, g.att desc), 'id', t.id, 'name', t.name, 'logo', t.logo_url,
        'points', g.pts, 'supporters', g.fans, 'attended', g.att, 'per_fan', round(g.pts::numeric / greatest(g.fans, 1), 1),
        'fair_rank', case when g.fans >= 3 then rank() over (order by case when g.fans >= 3 then g.pts::numeric / g.fans end desc nulls last) end) r
      from (select x.group_team_id, sum(x.points) pts, count(distinct x.user_id) fans, count(*) filter (where x.activity = 'attendance' and x.reversed_at is null and x.reversal_of is null) att
            from public.fan_league_points x join public.fan_league_members m4 on m4.league_id = x.league_id and m4.user_id = x.user_id and m4.status = 'active'
            where x.league_id = l.id and x.status = 'approved' and x.group_team_id is not null
              and (ws is null or (x.created_at >= ws and x.created_at < we)) group by x.group_team_id) g
      join public.teams t on t.id = g.group_team_id) z), '[]'::jsonb));
end $$;

-- ---------- 6. weekly award run ----------
-- Candidates: active members only, approved points only (pending check-ins don't count until approved).
create or replace function public.skor_fl_award_candidates(p_league uuid, p_week date default null) returns jsonb
language plpgsql stable security definer set search_path to '' as $$
declare l public.fan_leagues; wk date; ws timestamptz; we timestamptz;
begin
  select * into l from public.fan_leagues where id = p_league;
  if l.id is null or not private.fl_can_manage(l.id) then raise exception 'Organiser access required' using errcode = '42501'; end if;
  wk := date_trunc('week', coalesce(p_week, (now() at time zone 'Africa/Lagos')::date))::date;
  ws := wk::timestamp at time zone 'Africa/Lagos'; we := (wk + 7)::timestamp at time zone 'Africa/Lagos';
  return jsonb_build_object('week_start', wk, 'week_end', wk + 6, 'closed', now() >= we,
    'pending_checkins', (select count(*) from public.fan_league_checkins where league_id = l.id and status = 'pending' and created_at >= ws and created_at < we),
    'held_matches', (select count(*) from public.matches m where m.tournament_id = l.tournament_id and m.match_date between wk and wk + 6 and private.fl_is_final(m) and not private.fl_result_final(m, l.settle_on)),
    'fan_of_week', coalesce((select jsonb_agg(jsonb_build_object('user_id', z.user_id, 'label', mb.display_name, 'team', t.name, 'score', z.s, 'detail', z.s || ' pts') order by z.s desc, z.ex desc, z.att desc, z.last_at) from (
        select x.user_id, sum(x.points) s, count(*) filter (where x.meta->>'result' = 'exact' and x.reversed_at is null) ex, count(*) filter (where x.activity = 'attendance' and x.reversed_at is null) att, max(x.created_at) last_at
        from public.fan_league_points x where x.league_id = l.id and x.status = 'approved' and x.created_at >= ws and x.created_at < we group by x.user_id having sum(x.points) > 0 order by 2 desc, 3 desc, 4 desc, 5 limit 5) z
        join public.fan_league_members mb on mb.league_id = l.id and mb.user_id = z.user_id and mb.status = 'active' left join public.teams t on t.id = mb.group_team_id), '[]'::jsonb),
    'prediction_champion', coalesce((select jsonb_agg(jsonb_build_object('user_id', z.user_id, 'label', mb.display_name, 'team', t.name, 'score', z.s, 'detail', z.s || ' pts · ' || z.ex || ' exact') order by z.s desc, z.ex desc, z.first_at) from (
        select x.user_id, sum(x.points) s, count(*) filter (where x.meta->>'result' = 'exact') ex, min(x.created_at) first_at
        from public.fan_league_points x join public.matches m on m.id = x.ref_id
        where x.league_id = l.id and x.activity = 'prediction' and x.status = 'approved' and x.reversal_of is null and x.reversed_at is null and m.match_date between wk and wk + 6
        group by x.user_id having sum(x.points) > 0 order by 2 desc, 3 desc, 4 limit 5) z
        join public.fan_league_members mb on mb.league_id = l.id and mb.user_id = z.user_id and mb.status = 'active' left join public.teams t on t.id = mb.group_team_id), '[]'::jsonb),
    'most_active', coalesce((select jsonb_agg(jsonb_build_object('user_id', z.user_id, 'label', mb.display_name, 'team', t.name, 'score', z.n, 'detail', z.n || ' verified activities') order by z.n desc, z.first_at) from (
        select user_id, count(*) n, min(created_at) first_at from public.fan_league_points where league_id = l.id and status = 'approved' and points > 0 and reversed_at is null and reversal_of is null and activity <> 'adjustment'
          and created_at >= ws and created_at < we group by user_id order by 2 desc, 3 limit 5) z
        join public.fan_league_members mb on mb.league_id = l.id and mb.user_id = z.user_id and mb.status = 'active' left join public.teams t on t.id = mb.group_team_id), '[]'::jsonb),
    'creator_of_week', coalesce((select jsonb_agg(jsonb_build_object('user_id', z.user_id, 'label', mb.display_name, 'team', t.name, 'score', z.s, 'detail', z.n || ' posts · ' || z.s || ' engagement') order by z.s desc, z.n desc) from (
        select user_id, count(*) n, sum(likes_count * 2 + comments_count) s from public.fan_league_posts where league_id = l.id and status = 'published' and kind in ('photo', 'video', 'report')
          and created_at >= ws and created_at < we group by user_id order by 3 desc, 2 desc limit 5) z
        join public.fan_league_members mb on mb.league_id = l.id and mb.user_id = z.user_id and mb.status = 'active' left join public.teams t on t.id = mb.group_team_id), '[]'::jsonb),
    'best_group', coalesce((select jsonb_agg(jsonb_build_object('team_id', z.group_team_id, 'label', t.name, 'score', z.s, 'detail', z.s || ' pts · ' || z.f || ' supporters') order by z.s desc, z.f desc) from (
        select x.group_team_id, sum(x.points) s, count(distinct x.user_id) f from public.fan_league_points x
        join public.fan_league_members mb on mb.league_id = x.league_id and mb.user_id = x.user_id and mb.status = 'active'
        where x.league_id = l.id and x.status = 'approved' and x.group_team_id is not null and x.created_at >= ws and x.created_at < we group by x.group_team_id order by 2 desc, 3 desc limit 5) z join public.teams t on t.id = z.group_team_id), '[]'::jsonb),
    'saved', coalesce((select jsonb_agg(to_jsonb(a) - 'updated_by') from public.fan_league_awards a where a.league_id = l.id and a.week_start = wk), '[]'::jsonb));
end $$;

-- Save one award. Provisional winners are private; once announced, the winner can't change (prize tracking still can).
create or replace function public.skor_fl_award_save(p_league uuid, p jsonb) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare l public.fan_leagues; a public.fan_league_awards; cur public.fan_league_awards; wk date; cat text := p->>'category'; st text := coalesce(nullif(p->>'status', ''), 'pending'); lbl text; locked boolean;
  win_u uuid; win_t text;
begin
  select * into l from public.fan_leagues where id = p_league;
  if l.id is null or not private.fl_can_manage(l.id) then raise exception 'Organiser access required' using errcode = '42501'; end if;
  if cat not in ('fan_of_week', 'prediction_champion', 'most_active', 'creator_of_week', 'best_group') then raise exception 'Unknown award'; end if;
  if st not in ('pending', 'provisional', 'announced', 'contacted', 'claimed', 'redeemed', 'unclaimed') then raise exception 'Unknown status'; end if;
  wk := date_trunc('week', (p->>'week_start')::date)::date;
  select * into cur from public.fan_league_awards where league_id = l.id and week_start = wk and category = cat;
  locked := cur.status in ('announced', 'contacted', 'claimed', 'redeemed', 'unclaimed');
  if locked and st in ('pending', 'provisional') then raise exception 'This award has been announced and cannot be withdrawn'; end if;
  win_u := case when locked then cur.winner_user_id when cat = 'best_group' then null else nullif(p->>'winner_user_id', '')::uuid end;
  win_t := case when locked then cur.winner_team_id when cat = 'best_group' then nullif(p->>'winner_team_id', '') else null end;
  if locked and ((cat = 'best_group' and nullif(p->>'winner_team_id', '') is distinct from cur.winner_team_id and p ? 'winner_team_id')
              or (cat <> 'best_group' and nullif(p->>'winner_user_id', '')::uuid is distinct from cur.winner_user_id and p ? 'winner_user_id')) then
    raise exception 'The winner is locked once announced';
  end if;
  if cat = 'best_group' then select name into lbl from public.teams where id = win_t and tournament_id = l.tournament_id;
  else select display_name into lbl from public.fan_league_members where league_id = l.id and user_id = win_u; end if;
  if st not in ('pending') and lbl is null then raise exception 'Choose a winner first'; end if;
  insert into public.fan_league_awards (league_id, week_start, category) values (l.id, wk, cat) on conflict (league_id, week_start, category) do nothing;
  update public.fan_league_awards set
    prize = coalesce(nullif(p->>'prize', ''), prize), sponsor_name = case when p ? 'sponsor_name' then nullif(p->>'sponsor_name', '') else sponsor_name end,
    winner_user_id = win_u, winner_team_id = win_t, winner_label = lbl, status = st,
    claim_deadline = coalesce(nullif(p->>'claim_deadline', '')::date, claim_deadline),
    proof_url = case when p ? 'proof_url' then nullif(p->>'proof_url', '') else proof_url end,
    notes = case when p ? 'notes' then nullif(p->>'notes', '') else notes end,
    published_at = case when st not in ('pending', 'provisional') and published_at is null then now() else published_at end,
    updated_by = auth.uid(), updated_at = now()
  where league_id = l.id and week_start = wk and category = cat returning * into a;
  if cat = 'creator_of_week' and st not in ('pending', 'provisional') and a.points_entry is null and a.winner_user_id is not null then
    update public.fan_league_awards set points_entry = private.fl_award(l.id, a.winner_user_id, 'creator_week', wk::text, coalesce((l.points->>'creator_week')::int, 25), 'Fan Creator of the Week', 'admin', auth.uid()) where id = a.id;
  end if;
  insert into public.fan_league_audit (league_id, actor, action, target_user, details) values (l.id, auth.uid(), 'award_' || st, a.winner_user_id, p);
  return to_jsonb(a) - 'updated_by';
end $$;

-- Close a week: fill provisional winners (top candidate, published tie-breaks) for every enabled award not yet announced.
create or replace function public.skor_fl_week_close(p_league uuid, p_week date) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare l public.fan_leagues; c jsonb; cat text; top jsonb; wk date; n int := 0; cur public.fan_league_awards;
begin
  select * into l from public.fan_leagues where id = p_league;
  if l.id is null or not private.fl_can_manage(l.id) then raise exception 'Organiser access required' using errcode = '42501'; end if;
  c := public.skor_fl_award_candidates(p_league, p_week);
  wk := (c->>'week_start')::date;
  if not (c->>'closed')::boolean then raise exception 'This week ends on %. Close it after Sunday.', to_char(wk + 6, 'DD Mon'); end if;
  for cat in select jsonb_array_elements_text(case when jsonb_typeof(l.awards) = 'array' then l.awards else '["fan_of_week","prediction_champion","most_active","creator_of_week","best_group"]'::jsonb end) loop
    select * into cur from public.fan_league_awards where league_id = l.id and week_start = wk and category = cat;
    if cur.status in ('announced', 'contacted', 'claimed', 'redeemed', 'unclaimed') then continue; end if;
    top := c->cat->0;
    if top is null then continue; end if;
    perform public.skor_fl_award_save(p_league, jsonb_build_object('week_start', wk, 'category', cat, 'status', 'provisional',
      case when cat = 'best_group' then 'winner_team_id' else 'winner_user_id' end, coalesce(top->>'team_id', top->>'user_id')));
    n := n + 1;
  end loop;
  insert into public.fan_league_audit (league_id, actor, action, details) values (l.id, auth.uid(), 'week_closed', jsonb_build_object('week', wk, 'provisional', n));
  return jsonb_build_object('ok', true, 'provisional', n, 'pending_checkins', c->'pending_checkins', 'held_matches', c->'held_matches');
end $$;

-- Publish a week: every provisional winner becomes announced (public, locked).
create or replace function public.skor_fl_week_publish(p_league uuid, p_week date) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare a public.fan_league_awards; n int := 0; wk date := date_trunc('week', p_week)::date;
begin
  if not private.fl_can_manage(p_league) then raise exception 'Organiser access required' using errcode = '42501'; end if;
  for a in select * from public.fan_league_awards where league_id = p_league and week_start = wk and status = 'provisional' loop
    perform public.skor_fl_award_save(p_league, jsonb_build_object('week_start', wk, 'category', a.category, 'status', 'announced',
      case when a.category = 'best_group' then 'winner_team_id' else 'winner_user_id' end, coalesce(a.winner_team_id, a.winner_user_id::text)));
    n := n + 1;
  end loop;
  insert into public.fan_league_audit (league_id, actor, action, details) values (p_league, auth.uid(), 'week_published', jsonb_build_object('week', wk, 'announced', n));
  return jsonb_build_object('ok', true, 'announced', n);
end $$;

-- Public awards: announced ones only (provisional winners stay private).
create or replace function public.skor_fl_awards(p_league uuid) returns jsonb
language sql stable security definer set search_path to '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('week_start', a.week_start, 'category', a.category, 'winner', a.winner_label, 'prize', a.prize, 'sponsor', a.sponsor_name, 'status', a.status,
    'team_logo', (select t.logo_url from public.teams t where t.id = coalesce(a.winner_team_id, (select mb.group_team_id from public.fan_league_members mb where mb.league_id = a.league_id and mb.user_id = a.winner_user_id))),
    'team', (select t.name from public.teams t where t.id = coalesce(a.winner_team_id, (select mb.group_team_id from public.fan_league_members mb where mb.league_id = a.league_id and mb.user_id = a.winner_user_id))),
    'mine', a.winner_user_id = auth.uid(), 'claim_deadline', case when a.winner_user_id = auth.uid() then a.claim_deadline end) order by a.week_start desc, a.category), '[]'::jsonb)
  from public.fan_league_awards a where a.league_id = p_league and a.status not in ('pending', 'provisional');
$$;


-- Match official console: include the competition id (used to show the fan check-in code to the crew).
do $d$ declare def text; begin
  def := pg_get_functiondef('public.skor_ref_match_console(text)'::regprocedure);
  if position('''tournament_id'', m.tournament_id' in def) = 0 and position('''match'', jsonb_build_object(''id'', m.id,' in def) > 0 then
    def := replace(def, '''match'', jsonb_build_object(''id'', m.id,', '''match'', jsonb_build_object(''id'', m.id, ''tournament_id'', m.tournament_id,');
    execute def;
  end if;
exception when undefined_function then raise notice 'skor_ref_match_console not found (run v286 first)';
end $d$;

-- ---------- grants ----------
grant execute on function public.skor_fl_checkin(uuid, text, double precision, double precision, double precision, text) to authenticated;
revoke execute on function public.skor_fl_checkin(uuid, text, double precision, double precision, double precision, text) from anon;
grant execute on function public.skor_fl_codes(uuid) to authenticated;
grant execute on function public.skor_fl_checkin_review(uuid, uuid[], boolean, text) to authenticated;
grant execute on function public.skor_fl_week_close(uuid, date) to authenticated;
grant execute on function public.skor_fl_week_publish(uuid, date) to authenticated;
revoke execute on function public.skor_fl_codes(uuid), public.skor_fl_checkin_review(uuid, uuid[], boolean, text), public.skor_fl_week_close(uuid, date), public.skor_fl_week_publish(uuid, date) from anon;
grant execute on function public.skor_fl_awards(uuid), public.skor_fl_get(text), public.skor_fl_leaderboard(uuid, text, date), public.skor_fl_checkin_options(uuid), public.skor_fl_fixtures(uuid) to anon, authenticated;

-- Re-score anything already played in leagues (no-op today: no IHFL match has finished).
do $$ declare r record; begin
  for r in select m.id from public.matches m join public.fan_leagues l on l.tournament_id = m.tournament_id where private.fl_is_final(m) or lower(coalesce(m.status, '')) in ('cancelled', 'abandoned') loop
    perform private.fl_score_match(r.id);
  end loop;
end $$;
