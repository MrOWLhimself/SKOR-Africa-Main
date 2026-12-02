-- Fan alerts: in-app notification + phone push (job kind 'fan_push', sent by skor-communications-worker) for
--   * prediction scored            -> the predictor
--   * Fan Man of the Match open    -> fans who predicted, checked in or talked banter on that match
--   * Team of the Week vote open   -> competition followers
--   * Team of the Week published   -> followers and voters; "You made the Team of the Week" to selected players
--   * banter reply                 -> the author of the message replied to
--   * fantasy deadline (2 hours)   -> fantasy managers in that competition
-- Every alert has a unique key, so nobody gets the same alert twice. Phone push only goes to people with an
-- active push subscription who have not switched web push off.
-- Run after the prediction, banter, fantasy, Team of the Week and match day migrations.

create or replace function private.skor_fan_notify(p_users uuid[], p_type text, p_title text, p_body text, p_path text, p_key text,
  p_entity_type text default null, p_entity_id text default null)
returns int language plpgsql security definer set search_path to '' as $function$
declare n int := 0; url text := 'https://skor.africa' || coalesce(p_path, '/');
begin
  if p_users is null or cardinality(p_users) = 0 then return 0; end if;
  insert into public.app_notifications (user_id, type, title, body, action_url, entity_type, entity_id, metadata)
  select u, p_type, left(p_title, 140), left(p_body, 400), coalesce(p_path, '/'), p_entity_type, p_entity_id, jsonb_build_object('key', p_key)
  from (select distinct unnest(p_users) u) z
  where u is not null and not exists (select 1 from public.app_notifications a where a.user_id = z.u and a.type = p_type and a.metadata->>'key' = p_key);
  get diagnostics n = row_count;
  insert into private.communication_jobs (event_key, kind, recipient_user_id, subject, body, action_url, status, due_at)
  select p_key || ':' || u, 'fan_push', u, left(p_title, 120), left(p_body, 240), url, 'pending', now()
  from (select distinct unnest(p_users) u) z
  where u is not null
    and exists (select 1 from public.push_subscriptions s where s.user_id = z.u and s.provider = 'webpush' and s.is_active)
    and coalesce((select np.web_push from public.notification_preferences np where np.user_id = z.u), true)
  on conflict (event_key) do nothing;
  return n;
exception when others then
  -- Alerts must never block match, prediction or award updates.
  raise warning 'skor_fan_notify(%): %', p_key, sqlerrm;
  return 0;
end $function$;

create or replace function private.as_uuid(p text)
returns uuid language sql immutable set search_path to '' as $function$
  select case when p ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then p::uuid end;
$function$;

create or replace function private.tournament_follower_ids(p_tournament_id text)
returns uuid[] language sql stable security definer set search_path to '' as $function$
  select coalesce(array_agg(distinct private.as_uuid(f.user_id)) filter (where private.as_uuid(f.user_id) is not null), '{}')
  from public.tournament_followers f left join public.tournaments t on t.id = p_tournament_id
  where (f.tournament_id = p_tournament_id or (f.competition_id is not null and f.competition_id = t.competition_id))
    and coalesce(f.notify_in_app, true) and coalesce(f.notify_push, true);
$function$;

-- 1) Prediction scored
create or replace function private.trg_alert_prediction_scored()
returns trigger language plpgsql security definer set search_path to '' as $function$
declare m public.matches; pts int := coalesce(new.points_awarded, 0); exact boolean;
begin
  if new.pick_format is not null or not coalesce(new.is_settled, false) or coalesce(old.is_settled, false) or new.actual_outcome = 'void' then return null; end if;
  select * into m from public.matches where id = new.match_id;
  exact := coalesce(new.actual_payload->'items' @> '[{"key":"exact"}]', false);
  perform private.skor_fan_notify(array[private.as_uuid(new.user_id)], 'prediction_scored',
    case when exact then 'Exact score! +' || pts || ' points' when pts > 0 then 'Prediction scored: +' || pts || ' points' else 'Prediction scored: ' || pts || ' points' end,
    coalesce(m.home_team_name, 'Home') || ' ' || coalesce(m.home_score::text, '') || '-' || coalesce(m.away_score::text, '') || ' ' || coalesce(m.away_team_name, 'Away')
      || ' · you picked ' || new.predicted_home_score || '-' || new.predicted_away_score || '. See the leaderboard.',
    '/predict?tab=mine', 'prediction-scored:' || new.id, 'match', new.match_id);
  return null;
end $function$;
drop trigger if exists trg_alert_prediction_scored on public.fan_predictions;
create trigger trg_alert_prediction_scored after update of is_settled on public.fan_predictions
  for each row execute function private.trg_alert_prediction_scored();

-- 2) Fan Man of the Match open
create or replace function private.trg_alert_fan_motm_open()
returns trigger language plpgsql security definer set search_path to '' as $function$
declare users uuid[];
begin
  if new.fan_motm_closes_at is null or old.fan_motm_closes_at is not null or new.fan_motm_closes_at <= now() then return null; end if;
  select coalesce(array_agg(distinct u) filter (where u is not null), '{}') into users from (
    select private.as_uuid(f.user_id) u from public.fan_predictions f where f.match_id = new.id
    union select c.user_id from public.fan_match_checkins c where c.match_id = new.id
    union select b.user_id from public.banter_messages b where b.match_id = new.id and b.status = 'visible') z;
  perform private.skor_fan_notify(users, 'fan_motm_open', 'Vote Fan Man of the Match',
    coalesce(new.home_team_name, '') || ' ' || coalesce(new.home_score::text, '') || '-' || coalesce(new.away_score::text, '') || ' ' || coalesce(new.away_team_name, '') || '. Who was the best player? Voting closes in 2 hours.',
    '/matches/' || new.id || '?view=result&tab=fan', 'fan-motm-open:' || new.id, 'match', new.id);
  return null;
end $function$;
drop trigger if exists trg_alert_fan_motm_open on public.matches;
-- Not "update of fan_motm_closes_at": the column is set by a BEFORE trigger, which "update of" does not see.
create trigger trg_alert_fan_motm_open after update on public.matches
  for each row when (old.fan_motm_closes_at is null and new.fan_motm_closes_at is not null)
  execute function private.trg_alert_fan_motm_open();

-- 3) Team of the Week: vote open and published
create or replace function private.trg_alert_totw()
returns trigger language plpgsql security definer set search_path to '' as $function$
declare t public.tournaments; users uuid[]; potw text; selected record;
begin
  select * into t from public.tournaments where id = new.tournament_id;
  if new.status = 'voting' and (tg_op = 'INSERT' or old.status is distinct from 'voting') then
    perform private.skor_fan_notify(private.tournament_follower_ids(new.tournament_id), 'totw_voting', 'Vote for the Team of the Week',
      coalesce(t.name, 'Your competition') || ' · ' || new.label || '. Pick your XI and Player of the Week.',
      '/team-of-the-week/' || new.tournament_id || '?round=' || new.round_no, 'totw-voting:' || new.id, 'totw', new.id::text);
  end if;
  if new.status = 'published' and (tg_op = 'INSERT' or old.status is distinct from 'published') then
    select coalesce(array_agg(distinct u) filter (where u is not null), '{}') into users from (
      select unnest(private.tournament_follower_ids(new.tournament_id)) u
      union select v.user_id from public.totw_votes v where v.round_id = new.id) z;
    select tp.display_name into potw from public.tournament_players tp where tp.id = new.potw_player_id;
    perform private.skor_fan_notify(users, 'totw_published', 'Team of the Week is out',
      coalesce(t.name, 'Your competition') || ' · ' || new.label || coalesce('. Player of the Week: ' || potw, '') || '.',
      '/team-of-the-week/' || new.tournament_id || '?round=' || new.round_no, 'totw-published:' || new.id, 'totw', new.id::text);
    -- Players with a SKOR account who made the team.
    for selected in
      select distinct private.as_uuid(p.user_id) uid, tp.id pid from jsonb_array_elements(coalesce(new.final, '[]'::jsonb)) f
      join public.tournament_players tp on tp.id = f->>'player_id' join public.profiles p on p.id = tp.profile_id
      where private.as_uuid(p.user_id) is not null
    loop
      perform private.skor_fan_notify(array[selected.uid], 'totw_selected',
        case when selected.pid = new.potw_player_id then 'You are Player of the Week!' else 'You made the Team of the Week!' end,
        coalesce(t.name, '') || ' · ' || new.label || '. Share it with your fans.',
        '/team-of-the-week/' || new.tournament_id || '?round=' || new.round_no, 'totw-selected:' || new.id || ':' || selected.pid, 'totw', new.id::text);
    end loop;
  end if;
  return null;
end $function$;
drop trigger if exists trg_alert_totw on public.totw_rounds;
create trigger trg_alert_totw after insert or update of status on public.totw_rounds
  for each row execute function private.trg_alert_totw();

-- 4) Banter reply (at most one alert per replied message every 10 minutes)
create or replace function private.trg_alert_banter_reply()
returns trigger language plpgsql security definer set search_path to '' as $function$
declare parent public.banter_messages; m public.matches;
begin
  if new.reply_to is null or new.status <> 'visible' then return null; end if;
  select * into parent from public.banter_messages where id = new.reply_to;
  if parent.id is null or parent.user_id = new.user_id or parent.status <> 'visible' then return null; end if;
  if new.match_id is not null then select * into m from public.matches where id = new.match_id; end if;
  perform private.skor_fan_notify(array[parent.user_id], 'banter_reply', private.predictor_name(new.user_id::text) || ' replied to you',
    left(new.body, 140), case when m.id is not null then '/matches/' || m.id || '?view=result&tab=fan' else '/competition/' || coalesce((select slug from public.tournaments where id = new.tournament_id), '') end,
    'banter-reply:' || parent.id || ':' || to_char(date_trunc('hour', now()) + floor(extract(minute from now()) / 10) * interval '10 minutes', 'YYYYMMDDHH24MI'),
    'banter', parent.id::text);
  return null;
end $function$;
drop trigger if exists trg_alert_banter_reply on public.banter_messages;
create trigger trg_alert_banter_reply after insert on public.banter_messages
  for each row execute function private.trg_alert_banter_reply();

-- 5) Fantasy deadline in about 2 hours (checked every hour)
create or replace function private.fantasy_deadline_tick()
returns int language plpgsql security definer set search_path to '' as $function$
declare x record; r jsonb; users uuid[]; total int := 0;
begin
  for x in select distinct ft.tournament_id from public.fantasy_teams ft join public.tournaments t on t.id = ft.tournament_id where t.fantasy_enabled loop
    r := private.fantasy_open_round(x.tournament_id);
    if r is null or (r->>'deadline')::timestamptz not between now() + interval '90 minutes' and now() + interval '150 minutes' then continue; end if;
    select coalesce(array_agg(distinct user_id), '{}') into users from public.fantasy_teams where tournament_id = x.tournament_id;
    total := total + private.skor_fan_notify(users, 'fantasy_deadline', 'Fantasy deadline in 2 hours',
      (r->>'label') || ' locks at the first kickoff. Check your XI and captain.',
      '/fantasy/' || x.tournament_id, 'fantasy-deadline:' || x.tournament_id || ':' || (r->>'round_no'), 'fantasy', x.tournament_id);
  end loop;
  return total;
end $function$;

revoke all on function private.skor_fan_notify(uuid[], text, text, text, text, text, text, text), private.as_uuid(text),
  private.tournament_follower_ids(text), private.fantasy_deadline_tick() from public, anon, authenticated;

do $$ begin
  if exists (select 1 from cron.job where jobname = 'skor-fantasy-deadline-1h') then perform cron.unschedule('skor-fantasy-deadline-1h'); end if;
  perform cron.schedule('skor-fantasy-deadline-1h', '20 * * * *', 'select private.fantasy_deadline_tick()');
end $$;
