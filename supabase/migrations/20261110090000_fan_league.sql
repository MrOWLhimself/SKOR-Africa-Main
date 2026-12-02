-- Fan League: one points engine for fans (daily streak, predictions, votes, polls, reactions, check-ins),
-- badges, levels, and a fan + team (department) leaderboard per competition.
-- Points live in public.fan_xp_ledger (unique per user/source, so nothing is counted twice). Fans cannot write
-- points or streaks themselves: everything goes through triggers and SECURITY DEFINER functions.
-- fan_profiles.total_points/streak are user-writable under existing RLS, so they are NOT used for scoring.

alter table public.fan_xp_ledger add column if not exists team_id text;
create index if not exists fan_xp_ledger_team_idx on public.fan_xp_ledger (tournament_id, team_id) where team_id is not null;
create index if not exists fan_xp_ledger_created_idx on public.fan_xp_ledger (created_at desc);

create table if not exists private.fan_streaks (
  user_id uuid primary key,
  current_streak int not null default 0,
  best_streak int not null default 0,
  last_day date,
  total_days int not null default 0,
  updated_at timestamptz not null default now()
);

create table if not exists private.fan_team_picks (
  user_id uuid not null,
  tournament_id text not null,
  team_id text not null,
  picked_at timestamptz not null default now(),
  primary key (user_id, tournament_id)
);
create index if not exists fan_team_picks_team_idx on private.fan_team_picks (tournament_id, team_id);

create or replace function private.fan_today() returns date language sql stable set search_path to '' as $$
  select (now() at time zone 'Africa/Lagos')::date
$$;

-- Team a fan supports in a competition (null when not chosen).
create or replace function private.fan_team_for(p_user uuid, p_tournament text) returns text
language sql stable security definer set search_path to '' as $$
  select team_id from private.fan_team_picks where user_id = p_user and tournament_id = p_tournament
$$;

-- Award points once per (user, source_type, source_id). Never raises: points must not block the fan action.
create or replace function private.fan_award(p_user uuid, p_source text, p_source_id text, p_points int,
  p_tournament text default null, p_metadata jsonb default '{}'::jsonb)
returns int language plpgsql security definer set search_path to '' as $$
declare v_tournament text := p_tournament; v_team text; n int := 0;
begin
  if p_user is null or coalesce(p_points, 0) = 0 then return 0; end if;
  if v_tournament is null then  -- daily points count for the competition the fan most recently picked a team in
    select tournament_id into v_tournament from private.fan_team_picks where user_id = p_user order by picked_at desc limit 1;
  end if;
  v_team := case when v_tournament is not null then private.fan_team_for(p_user, v_tournament) end;
  insert into public.fan_xp_ledger (user_id, source_type, source_id, points, tournament_id, team_id, metadata)
  values (p_user, p_source, p_source_id, p_points, v_tournament, v_team, coalesce(p_metadata, '{}'::jsonb))
  on conflict (user_id, source_type, source_id) do nothing;
  get diagnostics n = row_count;
  return case when n > 0 then p_points else 0 end;
exception when others then
  raise warning 'fan_award %/%: %', p_source, p_source_id, sqlerrm;
  return 0;
end $$;

-- ---------- Triggers that earn points ----------
create or replace function private.trg_fan_points_prediction() returns trigger
language plpgsql security definer set search_path to '' as $$
declare u uuid := private.as_uuid(new.user_id); exact boolean; t text;
begin
  if new.pick_format is not null or u is null then return null; end if;
  select tournament_id into t from public.matches where id = new.match_id;
  if tg_op = 'INSERT' then
    perform private.fan_award(u, 'prediction_made', new.id::text, 5, t, jsonb_build_object('match_id', new.match_id));
  end if;
  if coalesce(new.is_settled, false) and new.actual_outcome is distinct from 'void' then
    exact := coalesce(new.actual_payload->'items' @> '[{"key":"exact"}]', false);
    if exact then
      perform private.fan_award(u, 'prediction_exact', new.id::text, 50, t, jsonb_build_object('match_id', new.match_id));
    elsif new.predicted_outcome is not null and new.predicted_outcome = new.actual_outcome then
      perform private.fan_award(u, 'prediction_result', new.id::text, 20, t, jsonb_build_object('match_id', new.match_id));
    end if;
  end if;
  return null;
end $$;
drop trigger if exists trg_zz_fan_points_prediction on public.fan_predictions;
create trigger trg_zz_fan_points_prediction after insert or update of is_settled on public.fan_predictions
  for each row execute function private.trg_fan_points_prediction();

create or replace function private.trg_fan_points_motm() returns trigger
language plpgsql security definer set search_path to '' as $$
declare t text;
begin
  if new.user_id is null then return null; end if;
  select tournament_id into t from public.matches where id = new.match_id;
  perform private.fan_award(new.user_id, 'motm_vote', new.match_id, 10, t, '{}'::jsonb);
  return null;
end $$;
drop trigger if exists trg_zz_fan_points_motm on public.fan_motm_votes;
create trigger trg_zz_fan_points_motm after insert on public.fan_motm_votes
  for each row execute function private.trg_fan_points_motm();

create or replace function private.trg_fan_points_poll() returns trigger
language plpgsql security definer set search_path to '' as $$
begin
  perform private.fan_award(private.as_uuid(new.user_id), 'poll_vote', new.poll_id, 5, new.tournament_id, '{}'::jsonb);
  return null;
end $$;
drop trigger if exists trg_zz_fan_points_poll on public.poll_votes;
create trigger trg_zz_fan_points_poll after insert on public.poll_votes
  for each row execute function private.trg_fan_points_poll();

create or replace function private.trg_fan_points_checkin() returns trigger
language plpgsql security definer set search_path to '' as $$
begin
  if new.user_id is null then return null; end if;
  perform private.fan_award(new.user_id, 'match_checkin', new.match_id, 30, new.tournament_id, '{}'::jsonb);
  return null;
end $$;
drop trigger if exists trg_zz_fan_points_checkin on public.fan_match_checkins;
create trigger trg_zz_fan_points_checkin after insert on public.fan_match_checkins
  for each row execute function private.trg_fan_points_checkin();

-- ---------- Fan actions ----------
-- Daily check-in: +10, streak bonuses on day 3, 7, 14, 30 and every 30 after.
create or replace function public.skor_fan_daily_checkin()
returns jsonb language plpgsql security definer set search_path to '' as $$
declare u uuid := auth.uid(); d date := private.fan_today(); s private.fan_streaks; earned int := 0; bonus int := 0;
begin
  if u is null then raise exception 'Sign in first'; end if;
  insert into private.fan_streaks (user_id) values (u) on conflict (user_id) do nothing;
  select * into s from private.fan_streaks where user_id = u for update;
  if s.last_day = d then
    return jsonb_build_object('already', true, 'streak', s.current_streak, 'best', s.best_streak, 'earned', 0);
  end if;
  s.current_streak := case when s.last_day = d - 1 then s.current_streak + 1 else 1 end;
  s.best_streak := greatest(s.best_streak, s.current_streak);
  update private.fan_streaks set current_streak = s.current_streak, best_streak = s.best_streak, last_day = d,
    total_days = total_days + 1, updated_at = now() where user_id = u;
  earned := private.fan_award(u, 'daily_checkin', d::text, 10, null, jsonb_build_object('streak', s.current_streak));
  bonus := case when s.current_streak = 3 then 20 when s.current_streak = 7 then 50 when s.current_streak = 14 then 100
                when s.current_streak >= 30 and s.current_streak % 30 = 0 then 200 else 0 end;
  if bonus > 0 then
    earned := earned + private.fan_award(u, 'streak_bonus', d::text, bonus, null, jsonb_build_object('streak', s.current_streak));
  end if;
  return jsonb_build_object('already', false, 'streak', s.current_streak, 'best', s.best_streak, 'earned', earned, 'bonus', bonus);
end $$;

-- Pick the team (department) you support in a competition. Can be changed, at most once every 7 days.
create or replace function public.skor_set_fan_team(p_tournament text, p_team text)
returns jsonb language plpgsql security definer set search_path to '' as $$
declare u uuid := auth.uid(); prev private.fan_team_picks;
begin
  if u is null then raise exception 'Sign in first'; end if;
  if not exists (select 1 from public.teams where id = p_team and tournament_id = p_tournament)
     and not exists (select 1 from public.team_registrations where team_id = p_team and tournament_id = p_tournament)
     and not exists (select 1 from public.matches where tournament_id = p_tournament and p_team in (home_team_id, away_team_id)) then
    raise exception 'That team is not in this competition';
  end if;
  select * into prev from private.fan_team_picks where user_id = u and tournament_id = p_tournament;
  if prev.team_id = p_team then return jsonb_build_object('team_id', p_team); end if;
  if prev.team_id is not null and prev.picked_at > now() - interval '7 days' then
    raise exception 'You can change your team once a week. Try again after %', to_char(prev.picked_at + interval '7 days', 'Dy DD Mon');
  end if;
  insert into private.fan_team_picks (user_id, tournament_id, team_id) values (u, p_tournament, p_team)
  on conflict (user_id, tournament_id) do update set team_id = excluded.team_id, picked_at = now();
  perform private.fan_award(u, 'team_pick', p_tournament, 20, p_tournament, jsonb_build_object('team_id', p_team));
  return jsonb_build_object('team_id', p_team);
end $$;

-- Live reactions on a match page: counted per type; first reaction on a match earns 2 points.
create or replace function public.skor_match_react(p_match text, p_type text)
returns jsonb language plpgsql security definer set search_path to '' as $$
declare u uuid := auth.uid(); t text; recent int;
begin
  if u is null then raise exception 'Sign in to react'; end if;
  if p_type not in ('fire', 'goal', 'shock', 'clap', 'angry', 'love') then raise exception 'Unknown reaction'; end if;
  select tournament_id into t from public.matches where id = p_match;
  if t is null then raise exception 'Match not found'; end if;
  select count(*) into recent from public.fan_reactions where user_id = u::text and match_id = p_match and created_at > now() - interval '1 minute';
  if recent >= 12 then raise exception 'Slow down a little'; end if;
  insert into public.fan_reactions (user_id, match_id, tournament_id, reaction_type) values (u::text, p_match, t, p_type);
  perform private.fan_award(u, 'reaction', p_match, 2, t, '{}'::jsonb);
  return public.skor_match_reactions(p_match);
end $$;

create or replace function public.skor_match_reactions(p_match text)
returns jsonb language sql stable security definer set search_path to '' as $$
  select jsonb_build_object(
    'counts', coalesce((select jsonb_object_agg(reaction_type, n) from (select reaction_type, count(*) n from public.fan_reactions where match_id = p_match group by 1) z), '{}'::jsonb),
    'fans', (select count(distinct user_id) from public.fan_reactions where match_id = p_match))
$$;

-- ---------- Reading ----------
create or replace function private.fan_level(p int) returns jsonb language sql immutable set search_path to '' as $$
  select case
    when p >= 10000 then jsonb_build_object('name', 'Icon', 'floor', 10000, 'next', null)
    when p >= 3000 then jsonb_build_object('name', 'Legend', 'floor', 3000, 'next', 10000)
    when p >= 1000 then jsonb_build_object('name', 'Ultra', 'floor', 1000, 'next', 3000)
    when p >= 200 then jsonb_build_object('name', 'Supporter', 'floor', 200, 'next', 1000)
    else jsonb_build_object('name', 'Rookie', 'floor', 0, 'next', 200) end
$$;

-- Fan dashboard: points, level, streak, badges, today's tasks, upcoming matches to predict, recent points.
create or replace function public.skor_fan_home()
returns jsonb language plpgsql stable security definer set search_path to '' as $$
declare u uuid := auth.uid(); d date := private.fan_today(); pts int; s private.fan_streaks; c jsonb; rank_pos int; total_fans int; result jsonb;
begin
  if u is null then raise exception 'Sign in first'; end if;
  select coalesce(sum(points), 0) into pts from public.fan_xp_ledger where user_id = u;
  select * into s from private.fan_streaks where user_id = u;
  select jsonb_build_object(
    'predictions', count(*) filter (where source_type = 'prediction_made'),
    'exact', count(*) filter (where source_type = 'prediction_exact'),
    'correct', count(*) filter (where source_type in ('prediction_exact', 'prediction_result')),
    'votes', count(*) filter (where source_type = 'motm_vote'),
    'polls', count(*) filter (where source_type = 'poll_vote'),
    'checkins', count(*) filter (where source_type = 'match_checkin'),
    'reactions', count(*) filter (where source_type = 'reaction'),
    'today_pred', count(*) filter (where source_type = 'prediction_made' and (created_at at time zone 'Africa/Lagos')::date = d),
    'today_engage', count(*) filter (where source_type in ('motm_vote', 'poll_vote', 'reaction') and (created_at at time zone 'Africa/Lagos')::date = d)
  ) into c from public.fan_xp_ledger where user_id = u;
  select count(*) + 1 into rank_pos from (select user_id, sum(points) p from public.fan_xp_ledger group by user_id) z where z.p > pts;
  select count(distinct user_id) into total_fans from public.fan_xp_ledger;

  result := jsonb_build_object(
    'name', private.predictor_name(u::text),
    'points', pts,
    'level', private.fan_level(pts),
    'rank', rank_pos, 'fans', total_fans,
    'streak', jsonb_build_object('current', case when s.last_day >= d - 1 then coalesce(s.current_streak, 0) else 0 end,
                                 'best', coalesce(s.best_streak, 0), 'today', coalesce(s.last_day = d, false), 'days', coalesce(s.total_days, 0)),
    'counts', c,
    'tasks', jsonb_build_array(
      jsonb_build_object('key', 'checkin', 'label', 'Daily check-in', 'points', 10, 'done', coalesce(s.last_day = d, false)),
      jsonb_build_object('key', 'predict', 'label', 'Predict a match', 'points', 5, 'done', coalesce((c->>'today_pred')::int, 0) > 0),
      jsonb_build_object('key', 'engage', 'label', 'React, vote or answer a poll', 'points', 2, 'done', coalesce((c->>'today_engage')::int, 0) > 0)),
    'badges', (select jsonb_agg(b) from (
      select jsonb_build_object('key', k, 'name', nm, 'icon', ic, 'earned', ok, 'hint', hint) b from (values
        ('first_pick', 'First pick', '🎯', coalesce((c->>'predictions')::int, 0) >= 1, 'Make your first prediction'),
        ('sharpshooter', 'Sharpshooter', '🏹', coalesce((c->>'exact')::int, 0) >= 5, 'Get 5 exact scores'),
        ('oracle', 'Oracle', '🔮', coalesce((c->>'correct')::int, 0) >= 25, 'Call 25 results right'),
        ('streak7', 'On fire', '🔥', coalesce(s.best_streak, 0) >= 7, 'Check in 7 days in a row'),
        ('streak30', 'Ever-present', '💎', coalesce(s.best_streak, 0) >= 30, 'Check in 30 days in a row'),
        ('voter', 'The judge', '🗳️', coalesce((c->>'votes')::int, 0) >= 10, 'Vote Fan MOTM in 10 matches'),
        ('matchday', 'Matchgoer', '🏟️', coalesce((c->>'checkins')::int, 0) >= 3, 'Check in at 3 matches'),
        ('loud', 'Loud one', '📣', coalesce((c->>'reactions')::int, 0) >= 20, 'React during 20 matches')
      ) v(k, nm, ic, ok, hint)) z),
    'teams', coalesce((select jsonb_agg(jsonb_build_object('tournament_id', p.tournament_id, 'tournament', t.name, 'team_id', p.team_id,
                 'team', coalesce((select name from public.teams where id = p.team_id), p.team_id)) order by p.picked_at desc)
               from private.fan_team_picks p left join public.tournaments t on t.id = p.tournament_id where p.user_id = u), '[]'::jsonb),
    'matches', coalesce((select jsonb_agg(x order by x->>'sort') from (
        select jsonb_build_object('id', m.id, 'home', m.home_team_name, 'away', m.away_team_name, 'home_score', m.home_score, 'away_score', m.away_score,
          'status', m.status, 'date', m.match_date, 'time', m.match_time, 'tournament', t.name, 'tournament_id', m.tournament_id,
          'my_pick', (select f.predicted_home_score || '-' || f.predicted_away_score from public.fan_predictions f where f.match_id = m.id and f.user_id = u::text and f.pick_format is null limit 1),
          'sort', case when lower(coalesce(m.status, '')) = 'live' then '0' else '1' end || coalesce(m.match_date::text, '') || coalesce(m.match_time::text, '')) x
        from public.matches m join public.tournaments t on t.id = m.tournament_id
        where (exists (select 1 from public.tournament_followers tf where tf.user_id = u::text and (tf.tournament_id = m.tournament_id or tf.competition_id = t.competition_id))
               or exists (select 1 from private.fan_team_picks p where p.user_id = u and p.tournament_id = m.tournament_id))
          and (lower(coalesce(m.status, '')) = 'live' or (lower(coalesce(m.status, '')) in ('scheduled', 'upcoming', '') and m.match_date between d and d + 3))
        limit 10) q), '[]'::jsonb),
    'recent', coalesce((select jsonb_agg(jsonb_build_object('source', source_type, 'points', points, 'at', created_at) order by created_at desc)
               from (select source_type, points, created_at from public.fan_xp_ledger where user_id = u order by created_at desc limit 8) r), '[]'::jsonb)
  );
  return result;
end $$;

-- Leaderboards. scope: 'fans' or 'teams'; period: 'all' or 'week'. Public (names are "First L.").
create or replace function public.skor_fan_league(p_tournament text default null, p_scope text default 'fans', p_period text default 'all')
returns jsonb language sql stable security definer set search_path to '' as $$
  with l as (
    select * from public.fan_xp_ledger
    where (p_tournament is null or tournament_id = p_tournament)
      and (coalesce(p_period, 'all') <> 'week' or created_at > now() - interval '7 days')
  )
  select case when p_scope = 'teams' then
    coalesce((select jsonb_agg(r order by (r->>'points')::int desc) from (
      select jsonb_build_object('team_id', team_id, 'name', coalesce((select name from public.teams where id = l.team_id), team_id),
        'logo', (select logo_url from public.teams where id = l.team_id),
        'points', sum(points), 'fans', count(distinct user_id)) r
      from l where team_id is not null group by team_id order by sum(points) desc limit 30) z), '[]'::jsonb)
  else
    coalesce((select jsonb_agg(r order by (r->>'points')::int desc) from (
      select jsonb_build_object('name', private.predictor_name(user_id::text), 'points', sum(points),
        'team', (select coalesce(t.name, p.team_id) from private.fan_team_picks p left join public.teams t on t.id = p.team_id
                 where p.user_id = l.user_id and (p_tournament is null or p.tournament_id = p_tournament) order by p.picked_at desc limit 1),
        'me', user_id = auth.uid()) r
      from l group by user_id order by sum(points) desc limit 50) z), '[]'::jsonb)
  end
$$;

-- Teams a fan can support in a competition.
create or replace function public.skor_fan_team_options(p_tournament text)
returns jsonb language sql stable security definer set search_path to '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', id, 'name', name, 'logo', logo_url) order by name), '[]'::jsonb)
  from (select distinct on (t.id) t.id, t.name, t.logo_url from public.teams t
        where t.id in (select home_team_id from public.matches where tournament_id = p_tournament
                       union select away_team_id from public.matches where tournament_id = p_tournament
                       union select team_id from public.team_registrations where tournament_id = p_tournament)) z
$$;

-- ---------- Backfill: points for what fans already did ----------
select private.fan_award(private.as_uuid(f.user_id), 'prediction_made', f.id::text, 5, m.tournament_id, jsonb_build_object('match_id', f.match_id, 'backfill', true))
from public.fan_predictions f join public.matches m on m.id = f.match_id where f.pick_format is null and private.as_uuid(f.user_id) is not null;
select private.fan_award(private.as_uuid(f.user_id), case when coalesce(f.actual_payload->'items' @> '[{"key":"exact"}]', false) then 'prediction_exact' else 'prediction_result' end,
  f.id::text, case when coalesce(f.actual_payload->'items' @> '[{"key":"exact"}]', false) then 50 else 20 end, m.tournament_id, jsonb_build_object('backfill', true))
from public.fan_predictions f join public.matches m on m.id = f.match_id
where f.pick_format is null and coalesce(f.is_settled, false) and f.actual_outcome is distinct from 'void' and private.as_uuid(f.user_id) is not null
  and (coalesce(f.actual_payload->'items' @> '[{"key":"exact"}]', false) or (f.predicted_outcome is not null and f.predicted_outcome = f.actual_outcome));
select private.fan_award(v.user_id, 'motm_vote', v.match_id, 10, m.tournament_id, jsonb_build_object('backfill', true))
from public.fan_motm_votes v join public.matches m on m.id = v.match_id where v.user_id is not null;
select private.fan_award(private.as_uuid(v.user_id), 'poll_vote', v.poll_id, 5, v.tournament_id, jsonb_build_object('backfill', true))
from public.poll_votes v where private.as_uuid(v.user_id) is not null;

revoke all on function public.skor_fan_daily_checkin(), public.skor_set_fan_team(text, text), public.skor_match_react(text, text), public.skor_fan_home() from public, anon;
grant execute on function public.skor_fan_daily_checkin(), public.skor_set_fan_team(text, text), public.skor_match_react(text, text), public.skor_fan_home() to authenticated;
grant execute on function public.skor_match_reactions(text), public.skor_fan_league(text, text, text), public.skor_fan_team_options(text) to anon, authenticated;
revoke all on function private.fan_award(uuid, text, text, int, text, jsonb), private.fan_team_for(uuid, text) from public, anon, authenticated;
