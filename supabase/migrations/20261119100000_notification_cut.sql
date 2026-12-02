-- v312: cut match-alert noise.
-- Before: every follower of a competition got a new in-app alert for every kick-off, goal, half time and full time
-- (162k alerts in 30 days, 1.8% opened, median 158 unread per person), plus an email for each.
-- After: ONE in-app alert per match per follower, updated in place as the match goes on (it pops back to the top and
-- becomes unread again on each goal / half time / full time). Email only at full time. Telegram: goals and full time.
-- Old unread match alerts are marked read so the bell shows what matters. Safe to re-run.

create index if not exists app_notifications_delivery_key_idx on public.app_notifications (user_id, ((metadata->>'delivery_key')));

create or replace function private.follower_match_notice_v156(p_match text, p_kind text, p_key text, p_detail text default '') returns void
language plpgsql security definer set search_path to '' as $$
declare m public.matches%rowtype; r record; k text; mk text; v_title text; v_body text; score text; url text; n int;
begin
  select * into m from public.matches where id = p_match;
  if not found or upper(coalesce(m.publication_status, '')) = 'DRAFT' or not exists (select 1 from public.tournaments t where t.id = m.tournament_id
    and t.is_public is true and lower(coalesce(t.status, '')) not in ('draft','cancelled','canceled')) then return; end if;
  perform pg_advisory_xact_lock(hashtext('follower-notice:' || p_key));
  score := coalesce(m.home_team_name, 'Home') || ' ' || coalesce(m.home_score, 0) || '-' || coalesce(m.away_score, 0) || ' ' || coalesce(m.away_team_name, 'Away');
  v_title := case p_kind when 'live' then 'Kick-off: ' when 'goals' then 'Goal: ' when 'halftime' then 'Half time: ' when 'fulltime' then 'Full time: ' else null end;
  if v_title is null then return; end if;
  v_title := v_title || score;
  v_body := case p_kind
    when 'goals' then coalesce(nullif(p_detail, ''), 'Goal') || ' scores.'
    when 'live' then 'The match has started. Follow it live.'
    when 'halftime' then 'Half time. Tap for the stats so far.'
    else 'Final score. Tap for the match report.' end;
  if lower(coalesce(m.result_type, '')) = 'walkover' then v_title := 'Walkover: ' || score; v_body := 'Awarded result, match not played.'; end if;
  url := '/matches/' || m.id;
  for r in
    select u.id uid, u.email, u.email_confirmed_at,
      bool_or(f.notify_in_app) and coalesce(np.in_app, true) app,
      bool_or(f.notify_email) and coalesce(np.email, true) mail,
      bool_or(f.notify_telegram) and coalesce(np.telegram, true) telegram,
      bool_or(coalesce(f.notify_push, true)) and coalesce(np.web_push, true) and (p_kind = 'fulltime' or coalesce(np.push_live, false)) push,
      (select a.chat_id from public.telegram_admins a where a.user_id = u.id limit 1) chat
    from public.tournament_followers f join auth.users u on u.id::text = f.user_id and u.deleted_at is null
    left join public.notification_preferences np on np.user_id = u.id
    where ((f.competition_id is not null and f.competition_id = coalesce(m.competition_id, (select t.competition_id from public.tournaments t where t.id = m.tournament_id))) or f.tournament_id = m.tournament_id)
      and case p_kind when 'live' then coalesce(f.notify_live, true) when 'goals' then coalesce(f.notify_goals, true) when 'halftime' then coalesce(f.notify_halftime, true)
        when 'fulltime' then coalesce(f.notify_fulltime, true) else false end
      and coalesce(np.competition_updates, true) and (p_kind <> 'fulltime' or coalesce(np.results, true))
    group by u.id, u.email, u.email_confirmed_at, np.in_app, np.email, np.telegram, np.web_push, np.push_live
  loop
    k := 'follower:' || p_key || ':' || r.uid;           -- one per event (email / telegram / push de-duplication)
    mk := 'follower:match:' || m.id || ':' || r.uid;     -- one in-app alert per match
    if r.app then
      update public.app_notifications set type = 'match_' || p_kind, title = v_title, body = v_body, action_url = url, read_at = null, created_at = now(),
        metadata = jsonb_build_object('delivery_key', mk, 'last_event', p_key)
      where user_id = r.uid and metadata->>'delivery_key' = mk and coalesce(metadata->>'last_event', '') <> p_key;
      get diagnostics n = row_count;
      if n = 0 then
        insert into public.app_notifications (user_id, type, title, body, action_url, entity_type, entity_id, metadata)
        select r.uid, 'match_' || p_kind, v_title, v_body, url, 'match', m.id, jsonb_build_object('delivery_key', mk, 'last_event', p_key)
        where not exists (select 1 from public.app_notifications x where x.user_id = r.uid and x.metadata->>'delivery_key' = mk);
      end if;
    end if;
    if p_kind = 'fulltime' and r.mail and r.email_confirmed_at is not null then
      insert into private.communication_jobs (event_key, kind, recipient_user_id, recipient_email, subject, body, action_url)
      values (k || ':email', 'follower_email', r.uid, r.email, v_title, v_body || E'\nhttps://skor.africa' || url, url) on conflict (event_key) do nothing;
    end if;
    if p_kind in ('goals','fulltime') and r.telegram and r.chat is not null then
      insert into private.communication_jobs (event_key, kind, recipient_user_id, recipient_email, recipient_chat_id, subject, body, action_url)
      values (k || ':telegram', 'follower_telegram', r.uid, '', r.chat, v_title, v_body || E'\nhttps://skor.africa' || url, url) on conflict (event_key) do nothing;
    end if;
    if r.push and exists (select 1 from public.push_subscriptions s where s.user_id = r.uid and s.is_active and s.provider = 'webpush')
       and (select count(*) from private.communication_jobs j where j.recipient_user_id = r.uid and j.kind = 'follower_push' and j.created_at > now() - interval '24 hours' and j.status <> 'cancelled') < 8 then
      insert into private.communication_jobs (event_key, kind, recipient_user_id, recipient_email, subject, body, action_url)
      values (k || ':push', 'follower_push', r.uid, '', v_title, v_body, url) on conflict (event_key) do nothing;
    end if;
  end loop;
end $$;

-- Clear the backlog: match alerts older than 12 hours are marked read (nothing is deleted).
update public.app_notifications set read_at = now()
where read_at is null and type like 'match\_%' and created_at < now() - interval '12 hours';

-- Check: unread match alerts left, and the median unread per person.
select (select count(*) from public.app_notifications where read_at is null and type like 'match\_%') as unread_match_alerts,
  (select percentile_cont(0.5) within group (order by c) from (select count(*) c from public.app_notifications where read_at is null group by user_id) x) as median_unread_per_person;
