-- Social share cards: images made on the organiser's device, stored once, delivered to players, club managers,
-- organisers and Telegram followers by email / Telegram / WhatsApp through the communications queue, and shown on a
-- public page (/card/:id) whose link preview is the card itself.

create table if not exists public.share_cards (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('fixtures', 'fixture', 'result', 'motm', 'top_scorers', 'table', 'award', 'player')),
  tournament_id text references public.tournaments(id) on delete cascade,
  competition_id text,
  match_id text,
  team_ids text[] not null default '{}',
  player_ids text[] not null default '{}',     -- tournament_players ids featured on the card
  title text not null,
  caption text,
  image_url text not null,
  image_path text,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  views integer not null default 0,
  shares integer not null default 0,
  downloads integer not null default 0,
  sent_count integer not null default 0,
  last_sent_at timestamptz
);
create index if not exists share_cards_tournament_idx on public.share_cards (tournament_id, created_at desc);
create index if not exists share_cards_players_idx on public.share_cards using gin (player_ids);
create index if not exists share_cards_teams_idx on public.share_cards using gin (team_ids);
alter table public.share_cards enable row level security;
drop policy if exists share_cards_public_read on public.share_cards;
create policy share_cards_public_read on public.share_cards for select using (true);
-- Writes go through the functions below.

-- Who may make a card for a tournament: its organisers, a manager of a featured team, a featured player, or an admin.
create or replace function private.share_card_can_create(p_tournament text, p_teams text[], p_players text[]) returns boolean
language sql stable security definer set search_path to '' as $$
  select auth.uid() is not null and (
    coalesce(public.is_admin(), false)
    or (p_tournament is not null and coalesce(public.skor_can_manage_tournament(p_tournament), false))
    or exists (select 1 from unnest(coalesce(p_teams, '{}')) t where coalesce(private.can_manage_team(t), false))
    or exists (select 1 from public.tournament_players tp where tp.id = any(coalesce(p_players, '{}')) and tp.claimed_by_user_id = auth.uid()));
$$;

create or replace function public.skor_share_card_create(p_kind text, p_tournament_id text, p_title text, p_image_url text, p_image_path text default null,
  p_caption text default null, p_match_id text default null, p_team_ids text[] default '{}', p_player_ids text[] default '{}') returns jsonb
language plpgsql security definer set search_path to '' as $$
declare v_id uuid; v_comp text;
begin
  if not private.share_card_can_create(p_tournament_id, p_team_ids, p_player_ids) then raise exception 'Not allowed to create cards for this competition'; end if;
  if p_image_url is null or p_image_url !~ '^https://' then raise exception 'Card image is missing'; end if;
  select t.competition_id into v_comp from public.tournaments t where t.id = p_tournament_id;
  insert into public.share_cards (kind, tournament_id, competition_id, match_id, team_ids, player_ids, title, caption, image_url, image_path)
  values (p_kind, p_tournament_id, v_comp, p_match_id, coalesce(p_team_ids, '{}'), coalesce(p_player_ids, '{}'), left(p_title, 200), left(p_caption, 2000), p_image_url, p_image_path)
  returning id into v_id;
  return jsonb_build_object('id', v_id, 'url', 'https://skor.africa/card/' || v_id);
end $$;

-- Views / shares / downloads from the public card page (anyone).
create or replace function public.skor_share_card_event(p_card uuid, p_event text) returns void
language sql security definer set search_path to '' as $$
  update public.share_cards set
    views = views + case when p_event = 'view' then 1 else 0 end,
    shares = shares + case when p_event = 'share' then 1 else 0 end,
    downloads = downloads + case when p_event = 'download' then 1 else 0 end
  where id = p_card;
$$;

-- Everything a card pack needs for one tournament: the results of a day (with scorers and player of the match),
-- the next fixtures, top 10 scorers with photos, tables by group and individual awards. Public data only.
create or replace function public.skor_share_pack(p_tournament_id text, p_results_date date default null, p_fixtures_date date default null) returns jsonb
language plpgsql stable security definer set search_path to '' as $$
declare v_t record; v_rd date; v_fd date; v_out jsonb;
begin
  select t.id, t.name, t.sport, t.logo_url, t.competition_id, c.name competition_name, c.logo_url competition_logo into v_t
  from public.tournaments t left join public.competitions c on c.id = t.competition_id where t.id = p_tournament_id;
  if v_t.id is null then return null; end if;
  v_rd := coalesce(p_results_date, (select max(m.match_date) from public.matches m where m.tournament_id = p_tournament_id and lower(m.status) = 'completed'));
  v_fd := coalesce(p_fixtures_date, (select min(m.match_date) from public.matches m where m.tournament_id = p_tournament_id and m.match_date >= current_date and lower(coalesce(m.status, '')) not in ('completed', 'cancelled', 'postponed')));
  select jsonb_build_object(
    'tournament', jsonb_build_object('id', v_t.id, 'name', v_t.name, 'sport', coalesce(v_t.sport, 'football'), 'logo', coalesce(v_t.logo_url, v_t.competition_logo), 'competition_id', v_t.competition_id, 'competition_name', v_t.competition_name),
    'results_date', v_rd, 'fixtures_date', v_fd,
    'result_dates', coalesce((select jsonb_agg(d order by d desc) from (select distinct m.match_date d from public.matches m where m.tournament_id = p_tournament_id and lower(m.status) = 'completed' and m.match_date is not null order by 1 desc limit 20) x), '[]'::jsonb),
    'fixture_dates', coalesce((select jsonb_agg(d order by d) from (select distinct m.match_date d from public.matches m where m.tournament_id = p_tournament_id and m.match_date >= current_date - 1 and lower(coalesce(m.status, '')) not in ('completed', 'cancelled') order by 1 limit 20) x), '[]'::jsonb),
    'results', coalesce((select jsonb_agg(r order by r->>'time', r->>'id') from (
      select jsonb_build_object('id', m.id, 'home', m.home_team_name, 'away', m.away_team_name, 'home_id', m.home_team_id, 'away_id', m.away_team_id,
        'home_score', m.home_score, 'away_score', m.away_score, 'home_pens', m.home_penalty_score, 'away_pens', m.away_penalty_score,
        'round', coalesce(m.round_name, m.group_name, m.stage), 'time', m.match_time, 'venue', m.venue,
        'home_logo', (select tm.logo_url from public.teams tm where tm.id = m.home_team_id), 'away_logo', (select tm.logo_url from public.teams tm where tm.id = m.away_team_id),
        'goals', coalesce((select jsonb_agg(jsonb_build_object('side', case when (e.team_id = m.home_team_id) <> (lower(e.event_type) = 'own_goal') then 'home' else 'away' end,
            'player', coalesce(e.player_name, 'Goal') || case when lower(e.event_type) = 'own_goal' then ' (OG)' when lower(e.event_type) = 'penalty_goal' then ' (P)' else '' end, 'minute', e.minute) order by e.minute nulls last)
          from public.match_events e where e.match_id = m.id and lower(e.event_type) in ('goal', 'penalty_goal', 'own_goal')), '[]'::jsonb),
        'motm', (select jsonb_build_object('player_id', a.tournament_player_id, 'name', coalesce(tp.display_name, a.player_name), 'team', a.team_name, 'team_id', a.team_id,
            'photo', coalesce(tp.photo_url, pp.photo_url), 'number', null)
          from public.match_player_awards a left join public.tournament_players tp on tp.id = a.tournament_player_id left join public.player_profiles pp on pp.id = coalesce(a.profile_id, tp.profile_id)
          where a.match_id = m.id and a.award_type in ('motm', 'man_of_the_match') order by a.is_verified desc nulls last, a.created_at desc limit 1),
        'motm_goals', null) r
      from public.matches m where m.tournament_id = p_tournament_id and m.match_date = v_rd and lower(m.status) = 'completed' and coalesce(m.is_public, true)) x), '[]'::jsonb),
    'fixtures', coalesce((select jsonb_agg(jsonb_build_object('id', m.id, 'home', m.home_team_name, 'away', m.away_team_name, 'home_id', m.home_team_id, 'away_id', m.away_team_id,
        'time', m.match_time, 'venue', m.venue, 'round', coalesce(m.round_name, m.group_name, m.stage),
        'home_logo', (select tm.logo_url from public.teams tm where tm.id = m.home_team_id), 'away_logo', (select tm.logo_url from public.teams tm where tm.id = m.away_team_id)) order by m.match_time nulls last, m.id)
      from public.matches m where m.tournament_id = p_tournament_id and m.match_date = v_fd and lower(coalesce(m.status, '')) not in ('completed', 'cancelled') and coalesce(m.is_public, true)), '[]'::jsonb),
    'scorers', coalesce((select jsonb_agg(s) from (
      select tp.id player_id, tp.display_name name, tm.name team, tp.team_id, tm.logo_url team_logo, coalesce(tp.photo_url, pp.photo_url) photo, tp.goals value, tp.position
      from public.tournament_players tp left join public.teams tm on tm.id = tp.team_id left join public.player_profiles pp on pp.id = tp.profile_id
      where tp.tournament_id = p_tournament_id and coalesce(tp.goals, 0) > 0 order by tp.goals desc, tp.display_name limit 10) s), '[]'::jsonb),
    'table', coalesce((select jsonb_agg(jsonb_build_object('team_id', st.team_id, 'team', st.team_name, 'group', coalesce(st.group_name, ''), 'played', st.played, 'won', st.won, 'drawn', st.drawn, 'lost', st.lost,
        'gf', st.goals_for, 'ga', st.goals_against, 'gd', st.goal_difference, 'points', st.points, 'rank', st.rank_position,
        'logo', (select tm.logo_url from public.teams tm where tm.id = st.team_id)) order by coalesce(st.group_name, ''), st.rank_position nulls last, st.points desc, st.goal_difference desc)
      from public.standings st where st.tournament_id = p_tournament_id and st.stage_id is null), '[]'::jsonb),
    'awards', coalesce((select jsonb_agg(jsonb_build_object('id', a.id, 'label', a.label, 'name', coalesce(tp.display_name, a.player_name), 'team', a.team_name, 'team_id', a.team_id, 'player_id', a.tournament_player_id,
        'value', a.value_text, 'photo', coalesce(tp.photo_url, pp.photo_url)) order by a.sort_order, a.label)
      from public.tournament_awards a left join public.tournament_players tp on tp.id = a.tournament_player_id left join public.player_profiles pp on pp.id = coalesce(a.profile_id, tp.profile_id)
      where a.tournament_id = p_tournament_id), '[]'::jsonb),
    'motm_list', coalesce((select jsonb_agg(x order by x->>'date' desc) from (
      select jsonb_build_object('match_id', a.match_id, 'player_id', a.tournament_player_id, 'name', coalesce(tp.display_name, a.player_name), 'team', a.team_name, 'team_id', a.team_id,
        'photo', coalesce(tp.photo_url, pp.photo_url), 'date', m.match_date, 'home', m.home_team_name, 'away', m.away_team_name, 'home_score', m.home_score, 'away_score', m.away_score) x
      from public.match_player_awards a join public.matches m on m.id = a.match_id left join public.tournament_players tp on tp.id = a.tournament_player_id left join public.player_profiles pp on pp.id = coalesce(a.profile_id, tp.profile_id)
      where a.tournament_id = p_tournament_id and a.award_type in ('motm', 'man_of_the_match') order by m.match_date desc nulls last limit 30) y), '[]'::jsonb),
    'recent_cards', coalesce((select jsonb_agg(jsonb_build_object('id', sc.id, 'kind', sc.kind, 'title', sc.title, 'image_url', sc.image_url, 'created_at', sc.created_at, 'views', sc.views, 'shares', sc.shares, 'sent_count', sc.sent_count) order by sc.created_at desc)
      from (select * from public.share_cards s where s.tournament_id = p_tournament_id order by s.created_at desc limit 24) sc), '[]'::jsonb)
  ) into v_out;
  return v_out;
end $$;

-- Queue a card for delivery. Audiences: players (featured players), squads (every player of the featured teams),
-- clubs (managers of the featured teams), organiser, followers (Telegram followers of the competition, team or player).
-- Channels: email, telegram, whatsapp. Organisers and admins can send to every audience; a club manager only to
-- their own team's players and managers.
create or replace function public.skor_share_card_deliver(p_card uuid, p_audiences text[], p_channels text[] default array['email', 'telegram']) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare v_card public.share_cards; v_org boolean; v_teams text[]; v_event uuid; v_vars jsonb; v_rows int := 0; v_by jsonb;
begin
  select * into v_card from public.share_cards where id = p_card;
  if v_card.id is null then raise exception 'Card not found'; end if;
  v_org := coalesce(public.is_admin(), false) or coalesce(public.skor_can_manage_tournament(v_card.tournament_id), false);
  if v_org then v_teams := v_card.team_ids;
  else
    select coalesce(array_agg(t), '{}') into v_teams from unnest(v_card.team_ids) t where coalesce(private.can_manage_team(t), false);
    if cardinality(v_teams) = 0 then raise exception 'Only the organiser or a featured club can send this card'; end if;
  end if;
  if v_card.last_sent_at is not null and v_card.last_sent_at > now() - interval '2 minutes' then raise exception 'This card was just sent. Try again in a minute.'; end if;

  insert into public.communication_events (event_key, idempotency_key, payload, actor_user_id, competition_id, tournament_id, match_id, status)
  values ('share.card.delivered', 'share-card:' || p_card || ':' || extract(epoch from now())::bigint, jsonb_build_object('card_id', p_card, 'audiences', p_audiences, 'channels', p_channels),
    auth.uid(), v_card.competition_id, v_card.tournament_id, v_card.match_id, 'queued')
  returning id into v_event;
  v_vars := jsonb_build_object('title', v_card.title, 'caption', coalesce(v_card.caption, ''), 'image_url', v_card.image_url, 'card_url', 'https://skor.africa/card/' || p_card, 'card_id', p_card);

  with recipients as (
    -- featured players
    select tp.display_name nm, tp.player_email em, tp.player_phone ph, null::text chat, tp.claimed_by_user_id uid
    from public.tournament_players tp where 'players' = any(p_audiences) and tp.id = any(v_card.player_ids) and (v_org or tp.team_id = any(v_teams))
    union all
    -- whole squads of the featured teams
    select tp.display_name, tp.player_email, tp.player_phone, null, tp.claimed_by_user_id
    from public.tournament_players tp where 'squads' = any(p_audiences) and tp.team_id = any(v_teams) and tp.tournament_id = v_card.tournament_id
    union all
    -- club managers
    select tm.name || ' manager', coalesce(tm.manager_email, au.email), tm.captain_whatsapp, null, au.id
    from public.teams tm left join public.app_users au on au.id::text = tm.manager_user_id where 'clubs' = any(p_audiences) and tm.id = any(v_teams)
    union all
    -- organiser of the competition
    select 'Organiser', au.email, null, null, au.id
    from public.tournaments t join public.app_users au on au.id = t.created_by where v_org and 'organiser' = any(p_audiences) and t.id = v_card.tournament_id
    union all
    -- Telegram followers of featured players and teams (and, for organisers, of the whole competition)
    select 'Follower', null, null, ts.chat_id::text, null
    from public.telegram_subscribers ts where 'followers' = any(p_audiences)
      and (ts.player_id = any(v_card.player_ids) or ts.team_id = any(v_teams) or (v_org and (ts.tournament_id = v_card.tournament_id or ts.competition_id = v_card.competition_id)))
    union all
    select 'Player', null, null, ts.chat_id::text, null
    from public.telegram_subscribers ts where 'players' = any(p_audiences) and ts.player_id = any(v_card.player_ids)
  ), addressed as (
    select distinct on (ch, addr) ch, addr, nm, uid from (
      select 'email' ch, lower(trim(r.em)) addr, r.nm, r.uid from recipients r where 'email' = any(p_channels) and r.em ~ '^[^\s@]+@[^\s@]+\.[^\s@]+$'
      union all select 'telegram', r.chat, r.nm, r.uid from recipients r where 'telegram' = any(p_channels) and r.chat is not null
      union all select 'whatsapp', p.d, r.nm, r.uid from recipients r cross join lateral (select case when regexp_replace(coalesce(r.ph, ''), '\D', '', 'g') like '0%' then '234' || substr(regexp_replace(r.ph, '\D', '', 'g'), 2) else regexp_replace(coalesce(r.ph, ''), '\D', '', 'g') end d) p
        where 'whatsapp' = any(p_channels) and length(p.d) between 11 and 15
    ) a order by ch, addr
  ), ins as (
    insert into public.communication_queue (event_id, channel, recipient_user_id, recipient_email, recipient_name, recipient_address, template_id, category, variables)
    select v_event, a.ch, a.uid, case when a.ch = 'email' then a.addr end, a.nm, a.addr, 'share-card', 'share_cards', v_vars || jsonb_build_object('recipient_name', coalesce(a.nm, ''))
    from (select * from addressed limit 3000) a
    on conflict do nothing returning channel
  )
  select count(*), coalesce(jsonb_object_agg(channel, n), '{}'::jsonb) into v_rows, v_by from (select channel, count(*) n from ins group by channel) c;

  update public.communication_events set recipient_count = v_rows, status = case when v_rows > 0 then 'queued' else 'processed' end, error = case when v_rows = 0 then 'No reachable recipients' end where id = v_event;
  update public.share_cards set sent_count = sent_count + v_rows, last_sent_at = now() where id = p_card;
  return jsonb_build_object('queued', v_rows, 'by_channel', v_by);
end $$;

-- Cards featuring the signed-in player or a team they manage, plus cards they made.
create or replace function public.skor_my_share_cards(p_limit int default 60) returns jsonb
language sql stable security definer set search_path to '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', sc.id, 'kind', sc.kind, 'title', sc.title, 'caption', sc.caption, 'image_url', sc.image_url, 'created_at', sc.created_at,
      'tournament', t.name, 'views', sc.views, 'shares', sc.shares) order by sc.created_at desc), '[]'::jsonb)
  from (select s.* from public.share_cards s
    where auth.uid() is not null and (
      s.created_by = auth.uid()
      or s.player_ids && (select coalesce(array_agg(tp.id), '{}') from public.tournament_players tp where tp.claimed_by_user_id = auth.uid())
      or s.team_ids && (select coalesce(array_agg(tm.id), '{}') from public.teams tm where tm.manager_user_id = auth.uid()::text))
    order by s.created_at desc limit least(greatest(coalesce(p_limit, 60), 1), 200)) sc
  left join public.tournaments t on t.id = sc.tournament_id;
$$;

-- SKOR social desk: every recent card across the platform, for SKOR's own channels (admins).
create or replace function public.skor_social_desk(p_limit int default 80, p_kind text default null) returns jsonb
language plpgsql stable security definer set search_path to '' as $$
begin
  if not coalesce(public.is_admin(), false) then raise exception 'Admins only'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', sc.id, 'kind', sc.kind, 'title', sc.title, 'caption', sc.caption, 'image_url', sc.image_url, 'created_at', sc.created_at,
      'tournament', t.name, 'views', sc.views, 'shares', sc.shares, 'downloads', sc.downloads, 'sent_count', sc.sent_count) order by sc.created_at desc)
    from (select s.* from public.share_cards s where p_kind is null or s.kind = p_kind order by s.created_at desc limit least(greatest(coalesce(p_limit, 80), 1), 300)) sc
    left join public.tournaments t on t.id = sc.tournament_id), '[]'::jsonb);
end $$;

-- Message used for every delivered card (email shows the image; Telegram sends it as a photo).
insert into public.email_templates (id, name, category, audience, trigger_event, subject_template, description, status, is_transactional,
  preheader_template, title_template, body_template, button_label_template, button_url_template, variables, channels)
values ('share-card', 'Share card ready', 'share_cards', 'players_clubs_organisers', 'share.card.delivered', '{{title}} | SKOR Africa',
  'A competition graphic ready to post.', 'active', false, 'Your graphic is ready to post', '{{title}}',
  '{{caption}}', 'Open, download and share', '{{card_url}}', '["title","caption","image_url","card_url","recipient_name"]'::jsonb, '["email","telegram","whatsapp"]'::jsonb)
on conflict (id) do update set subject_template = excluded.subject_template, title_template = excluded.title_template, body_template = excluded.body_template,
  button_label_template = excluded.button_label_template, button_url_template = excluded.button_url_template, channels = excluded.channels, status = 'active', updated_at = now();

grant execute on function public.skor_share_card_create(text, text, text, text, text, text, text, text[], text[]) to authenticated;
grant execute on function public.skor_share_card_event(uuid, text) to anon, authenticated;
grant execute on function public.skor_share_pack(text, date, date) to anon, authenticated;
grant execute on function public.skor_share_card_deliver(uuid, text[], text[]) to authenticated;
grant execute on function public.skor_my_share_cards(int) to authenticated;
grant execute on function public.skor_social_desk(int, text) to authenticated;
revoke execute on function private.share_card_can_create(text, text[], text[]) from public, anon;
