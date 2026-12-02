-- Fan League engagement: Banta posts (photos, social video links, text, fan reports) with points, weekly awards,
-- and challenges & voting (quizzes, player votes, polls, photo/video challenges). Run AFTER 20261116090000_fan_league_core.sql.

-- ================= BANTA =================
create table if not exists public.fan_league_posts (
  id uuid primary key default gen_random_uuid(),
  league_id uuid not null references public.fan_leagues(id) on delete cascade,
  user_id uuid not null,
  kind text not null check (kind in ('photo', 'video', 'text', 'report')),
  body text,
  photo_url text, thumb_url text,
  video_url text, platform text,
  match_id text,
  group_team_id text,
  status text not null default 'published' check (status in ('published', 'hidden', 'removed')),
  featured boolean not null default false,
  likes_count int not null default 0,
  comments_count int not null default 0,
  reports_count int not null default 0,
  points_entry uuid,
  moderated_by uuid, moderated_at timestamptz, moderation_reason text,
  created_at timestamptz not null default now()
);
create index if not exists fan_league_posts_feed_idx on public.fan_league_posts(league_id, status, created_at desc);
create table if not exists public.fan_league_post_reactions (post_id uuid not null references public.fan_league_posts(id) on delete cascade, user_id uuid not null, created_at timestamptz not null default now(), primary key (post_id, user_id));
create table if not exists public.fan_league_post_comments (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.fan_league_posts(id) on delete cascade,
  user_id uuid not null, body text not null, reply_to uuid,
  status text not null default 'published' check (status in ('published', 'removed')),
  created_at timestamptz not null default now());
create table if not exists public.fan_league_post_reports (post_id uuid not null references public.fan_league_posts(id) on delete cascade, user_id uuid not null, reason text, created_at timestamptz not null default now(), primary key (post_id, user_id));
alter table public.fan_league_posts enable row level security;
alter table public.fan_league_post_reactions enable row level security;
alter table public.fan_league_post_comments enable row level security;
alter table public.fan_league_post_reports enable row level security;

create or replace function private.fl_video_platform(p_url text) returns text
language sql immutable set search_path to '' as $$
  select case
    when p_url ~* '^https://(www\.|vm\.|vt\.|m\.)?tiktok\.com/' then 'TikTok'
    when p_url ~* '^https://(www\.)?instagram\.com/(p|reel|reels|tv)/' then 'Instagram'
    when p_url ~* '^https://(www\.|m\.|web\.)?facebook\.com/|^https://fb\.watch/' then 'Facebook'
    when p_url ~* '^https://(www\.|mobile\.)?(x|twitter)\.com/[^/]+/status/' then 'X'
    when p_url ~* '^https://(www\.|m\.)?youtube\.com/(watch|shorts)|^https://youtu\.be/' then 'YouTube'
  end;
$$;

-- Create a post. Publishes immediately (automatic publishing) after technical checks; points are awarded only for
-- photos, social videos and fan reports, within daily caps, and are reversed automatically if the post is removed.
create or replace function public.skor_fl_post_create(p_league uuid, p_kind text, p_body text default null, p_photo text default null, p_thumb text default null, p_video text default null, p_match text default null)
returns jsonb language plpgsql security definer set search_path to '' as $$
declare l public.fan_leagues; me public.fan_league_members; v_body text := nullif(trim(coalesce(p_body, '')), ''); plat text; prefix text;
  pid uuid; pts int := 0; entry uuid; today_posts int; today_points int; cap int;
begin
  if auth.uid() is null then raise exception 'Sign in to post' using errcode = '42501'; end if;
  select * into l from public.fan_leagues where id = p_league;
  if l.id is null or l.status <> 'published' or not coalesce((l.features->>'banta')::boolean, true) then raise exception 'Banta is not open'; end if;
  me := private.fl_member(l.id);
  if me.id is null then raise exception 'Join the Fan League first'; end if;
  if me.status <> 'active' then raise exception 'Your Fan League account is suspended'; end if;
  if p_kind not in ('photo', 'video', 'text', 'report') then raise exception 'Choose a post type'; end if;
  if v_body is not null and length(v_body) > 2000 then raise exception 'Keep posts under 2,000 characters'; end if;
  if v_body ~* '(https?://\S+.*){4,}' then raise exception 'Too many links in one post'; end if;
  -- rate limits
  if exists (select 1 from public.fan_league_posts where league_id = l.id and user_id = auth.uid() and created_at > now() - interval '30 seconds') then raise exception 'Slow down: wait a few seconds before posting again'; end if;
  select count(*) into today_posts from public.fan_league_posts where league_id = l.id and user_id = auth.uid() and created_at > now() - interval '24 hours';
  if today_posts >= 15 then raise exception 'Daily post limit reached. Try again tomorrow.'; end if;
  if p_match is not null and not exists (select 1 from public.matches where id = p_match and tournament_id = l.tournament_id) then raise exception 'Match not found in this competition'; end if;

  if p_kind = 'photo' then
    prefix := 'https://cqnvtzzenifzeojeotcx.supabase.co/storage/v1/object/public/uploads/' || auth.uid()::text || '/';
    if p_photo is null or left(p_photo, length(prefix)) <> prefix or (p_thumb is not null and left(p_thumb, length(prefix)) <> prefix) then raise exception 'Upload the photo from this page'; end if;
    if exists (select 1 from public.fan_league_posts where league_id = l.id and photo_url = p_photo) then raise exception 'This photo was already posted'; end if;
  elsif p_kind = 'video' then
    plat := private.fl_video_platform(trim(coalesce(p_video, '')));
    if plat is null then raise exception 'Paste a public TikTok, Instagram, Facebook, X or YouTube link'; end if;
    if exists (select 1 from public.fan_league_posts where league_id = l.id and user_id = auth.uid() and video_url = trim(p_video) and status <> 'removed') then raise exception 'You already shared this video'; end if;
  elsif p_kind = 'report' then
    if v_body is null or length(v_body) < 200 then raise exception 'A fan report needs at least 200 characters'; end if;
  elsif v_body is null then raise exception 'Write something first';
  end if;
  if v_body is not null and exists (select 1 from public.fan_league_posts x where x.league_id = l.id and x.user_id = auth.uid() and x.created_at > now() - interval '24 hours' and lower(x.body) = lower(v_body)) then
    raise exception 'You already posted this';
  end if;

  insert into public.fan_league_posts (league_id, user_id, kind, body, photo_url, thumb_url, video_url, platform, match_id, group_team_id)
  values (l.id, auth.uid(), p_kind, v_body, case when p_kind = 'photo' then p_photo end, case when p_kind = 'photo' then p_thumb end,
          case when p_kind = 'video' then trim(p_video) end, plat, p_match, me.group_team_id)
  returning id into pid;

  -- points with daily caps: 3 photos, 2 videos, 1 report per day earn points
  if p_kind in ('photo', 'video', 'report') then
    cap := case p_kind when 'photo' then 3 when 'video' then 2 else 1 end;
    select count(*) into today_points from public.fan_league_points where league_id = l.id and user_id = auth.uid() and activity = p_kind and reversal_of is null and reversed_at is null and created_at > now() - interval '24 hours';
    -- a video link already shared by someone else earns no points
    if today_points < cap and not (p_kind = 'video' and exists (select 1 from public.fan_league_posts where league_id = l.id and video_url = trim(p_video) and id <> pid)) then
      pts := coalesce((l.points->>p_kind)::int, case p_kind when 'photo' then 3 else 10 end);
      entry := private.fl_award(l.id, auth.uid(), p_kind, pid::text, pts, initcap(p_kind) || ' post', 'auto', null);
      update public.fan_league_posts set points_entry = entry where id = pid;
      if entry is null then pts := 0; end if;
    end if;
  end if;
  return jsonb_build_object('ok', true, 'id', pid, 'points', pts);
end $$;

create or replace function public.skor_fl_feed(p_league uuid, p_kind text default null, p_team text default null, p_match text default null, p_sort text default 'latest', p_before timestamptz default null)
returns jsonb language plpgsql stable security definer set search_path to '' as $$
declare manage boolean := private.fl_can_manage(p_league);
begin
  return coalesce((select jsonb_agg(r) from (
    select jsonb_build_object('id', p.id, 'kind', p.kind, 'body', p.body, 'photo_url', p.photo_url, 'thumb_url', p.thumb_url, 'video_url', p.video_url, 'platform', p.platform,
      'match_id', p.match_id, 'match', case when m.id is not null then m.home_team_name || ' vs ' || m.away_team_name end,
      'author', mb.display_name, 'team', t.name, 'featured', p.featured, 'likes', p.likes_count, 'comments', p.comments_count, 'status', p.status,
      'reports', case when manage then p.reports_count end, 'mine', p.user_id = auth.uid(),
      'liked', exists (select 1 from public.fan_league_post_reactions x where x.post_id = p.id and x.user_id = auth.uid()), 'at', p.created_at) r
    from public.fan_league_posts p
    join public.fan_league_members mb on mb.league_id = p.league_id and mb.user_id = p.user_id
    left join public.teams t on t.id = p.group_team_id
    left join public.matches m on m.id = p.match_id
    where p.league_id = p_league and (p.status = 'published' or (manage and p_sort = 'moderation'))
      and (p_kind is null or p.kind = p_kind) and (p_team is null or p.group_team_id = p_team) and (p_match is null or p.match_id = p_match)
      and (p_before is null or p.created_at < p_before)
      and (p_sort <> 'moderation' or p.reports_count > 0 or p.status <> 'published')
    order by p.featured desc, case when p_sort = 'popular' then p.likes_count * 2 + p.comments_count else 0 end desc, p.created_at desc
    limit 30) z), '[]'::jsonb);
end $$;

create or replace function public.skor_fl_post_react(p_post uuid) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare p public.fan_league_posts; liked boolean;
begin
  if auth.uid() is null then raise exception 'Sign in to react' using errcode = '42501'; end if;
  select * into p from public.fan_league_posts where id = p_post and status = 'published';
  if p.id is null then raise exception 'Post not found'; end if;
  if (private.fl_member(p.league_id)).id is null then raise exception 'Join the Fan League first'; end if;
  if exists (select 1 from public.fan_league_post_reactions where post_id = p.id and user_id = auth.uid()) then
    delete from public.fan_league_post_reactions where post_id = p.id and user_id = auth.uid(); liked := false;
  else insert into public.fan_league_post_reactions (post_id, user_id) values (p.id, auth.uid()); liked := true; end if;
  update public.fan_league_posts set likes_count = (select count(*) from public.fan_league_post_reactions where post_id = p.id) where id = p.id;
  return jsonb_build_object('liked', liked, 'likes', (select likes_count from public.fan_league_posts where id = p.id));
end $$;

create or replace function public.skor_fl_comment(p_post uuid, p_body text, p_reply uuid default null) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare p public.fan_league_posts; me public.fan_league_members; b text := nullif(trim(coalesce(p_body, '')), '');
begin
  if auth.uid() is null then raise exception 'Sign in to comment' using errcode = '42501'; end if;
  select * into p from public.fan_league_posts where id = p_post and status = 'published';
  if p.id is null then raise exception 'Post not found'; end if;
  me := private.fl_member(p.league_id);
  if me.id is null then raise exception 'Join the Fan League first'; end if;
  if me.status <> 'active' then raise exception 'Your Fan League account is suspended'; end if;
  if b is null or length(b) > 500 then raise exception 'Comments must be 1 to 500 characters'; end if;
  if exists (select 1 from public.fan_league_post_comments c join public.fan_league_posts x on x.id = c.post_id where x.league_id = p.league_id and c.user_id = auth.uid() and c.created_at > now() - interval '10 seconds') then raise exception 'Slow down a little'; end if;
  insert into public.fan_league_post_comments (post_id, user_id, body, reply_to) values (p.id, auth.uid(), b, p_reply);
  update public.fan_league_posts set comments_count = (select count(*) from public.fan_league_post_comments where post_id = p.id and status = 'published') where id = p.id;
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.skor_fl_comments(p_post uuid) returns jsonb
language sql stable security definer set search_path to '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'body', c.body, 'author', mb.display_name, 'reply_to', c.reply_to, 'at', c.created_at, 'mine', c.user_id = auth.uid()) order by c.created_at), '[]'::jsonb)
  from public.fan_league_post_comments c join public.fan_league_posts p on p.id = c.post_id
  join public.fan_league_members mb on mb.league_id = p.league_id and mb.user_id = c.user_id
  where c.post_id = p_post and c.status = 'published' and p.status = 'published';
$$;

-- Report a post. Three reports from different fans hide it until a moderator reviews it.
create or replace function public.skor_fl_post_report(p_post uuid, p_reason text default null) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare p public.fan_league_posts; n int;
begin
  if auth.uid() is null then raise exception 'Sign in to report' using errcode = '42501'; end if;
  select * into p from public.fan_league_posts where id = p_post;
  if p.id is null then raise exception 'Post not found'; end if;
  insert into public.fan_league_post_reports (post_id, user_id, reason) values (p.id, auth.uid(), left(p_reason, 300)) on conflict do nothing;
  select count(*) into n from public.fan_league_post_reports where post_id = p.id;
  update public.fan_league_posts set reports_count = n, status = case when n >= 3 and status = 'published' then 'hidden' else status end where id = p.id;
  return jsonb_build_object('ok', true);
end $$;

-- Moderation: remove (reverses its points), restore, hide, feature / unfeature. Audited.
create or replace function public.skor_fl_moderate(p_post uuid, p_action text, p_reason text default null) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare p public.fan_league_posts;
begin
  select * into p from public.fan_league_posts where id = p_post;
  if p.id is null or not private.fl_can_manage(p.league_id) then raise exception 'Organiser access required' using errcode = '42501'; end if;
  if p_action = 'remove' then
    if nullif(trim(coalesce(p_reason, '')), '') is null then raise exception 'A reason is required'; end if;
    update public.fan_league_posts set status = 'removed', featured = false, moderated_by = auth.uid(), moderated_at = now(), moderation_reason = p_reason where id = p.id;
    if p.points_entry is not null then perform private.fl_reverse(p.points_entry, 'Post removed: ' || p_reason, auth.uid()); end if;
  elsif p_action = 'restore' then update public.fan_league_posts set status = 'published', reports_count = 0, moderated_by = auth.uid(), moderated_at = now() where id = p.id;
    delete from public.fan_league_post_reports where post_id = p.id;
  elsif p_action = 'hide' then update public.fan_league_posts set status = 'hidden', moderated_by = auth.uid(), moderated_at = now(), moderation_reason = p_reason where id = p.id;
  elsif p_action in ('feature', 'unfeature') then update public.fan_league_posts set featured = (p_action = 'feature') where id = p.id;
  else raise exception 'Unknown action'; end if;
  insert into public.fan_league_audit (league_id, actor, action, target_user, details) values (p.league_id, auth.uid(), 'post_' || p_action, p.user_id, jsonb_build_object('post_id', p.id, 'reason', p_reason));
  return jsonb_build_object('ok', true);
end $$;

-- ================= WEEKLY AWARDS =================
create table if not exists public.fan_league_awards (
  id uuid primary key default gen_random_uuid(),
  league_id uuid not null references public.fan_leagues(id) on delete cascade,
  week_start date not null,
  category text not null,
  prize text, sponsor_name text,
  winner_user_id uuid, winner_team_id text, winner_label text,
  status text not null default 'pending' check (status in ('pending', 'announced', 'contacted', 'claimed', 'redeemed', 'unclaimed')),
  claim_deadline date, proof_url text, notes text,
  points_entry uuid,
  published_at timestamptz, updated_by uuid, updated_at timestamptz not null default now(),
  unique (league_id, week_start, category)
);
alter table public.fan_league_awards enable row level security;

-- Suggested winners for a week (Mon–Sun, Lagos), top 5 per category.
create or replace function public.skor_fl_award_candidates(p_league uuid, p_week date default null) returns jsonb
language plpgsql stable security definer set search_path to '' as $$
declare l public.fan_leagues; wk date; ws timestamptz; we timestamptz;
begin
  select * into l from public.fan_leagues where id = p_league;
  if l.id is null or not private.fl_can_manage(l.id) then raise exception 'Organiser access required' using errcode = '42501'; end if;
  wk := date_trunc('week', coalesce(p_week, (now() at time zone 'Africa/Lagos')::date))::date;
  ws := wk::timestamp at time zone 'Africa/Lagos'; we := (wk + 7)::timestamp at time zone 'Africa/Lagos';
  return jsonb_build_object('week_start', wk, 'week_end', wk + 6,
    'fan_of_week', coalesce((select jsonb_agg(jsonb_build_object('user_id', z.user_id, 'label', mb.display_name, 'team', t.name, 'score', z.s, 'detail', z.s || ' pts') order by z.s desc) from (
        select user_id, sum(points) s from public.fan_league_points where league_id = l.id and status = 'approved' and created_at >= ws and created_at < we group by user_id having sum(points) > 0 order by 2 desc limit 5) z
        join public.fan_league_members mb on mb.league_id = l.id and mb.user_id = z.user_id left join public.teams t on t.id = mb.group_team_id), '[]'::jsonb),
    'prediction_champion', coalesce((select jsonb_agg(jsonb_build_object('user_id', z.user_id, 'label', mb.display_name, 'team', t.name, 'score', z.s, 'detail', z.s || ' pts · ' || z.ex || ' exact') order by z.s desc, z.ex desc) from (
        select p.user_id, sum(p.points) s, count(*) filter (where p.result = 'exact') ex from public.fan_league_predictions p join public.matches m on m.id = p.match_id
        where p.league_id = l.id and p.status = 'scored' and m.match_date between wk and wk + 6 group by p.user_id having sum(p.points) > 0 order by 2 desc, 3 desc limit 5) z
        join public.fan_league_members mb on mb.league_id = l.id and mb.user_id = z.user_id left join public.teams t on t.id = mb.group_team_id), '[]'::jsonb),
    'most_active', coalesce((select jsonb_agg(jsonb_build_object('user_id', z.user_id, 'label', mb.display_name, 'team', t.name, 'score', z.n, 'detail', z.n || ' verified activities') order by z.n desc) from (
        select user_id, count(*) n from public.fan_league_points where league_id = l.id and status = 'approved' and points > 0 and reversed_at is null and reversal_of is null and activity <> 'adjustment'
          and created_at >= ws and created_at < we group by user_id order by 2 desc limit 5) z
        join public.fan_league_members mb on mb.league_id = l.id and mb.user_id = z.user_id left join public.teams t on t.id = mb.group_team_id), '[]'::jsonb),
    'creator_of_week', coalesce((select jsonb_agg(jsonb_build_object('user_id', z.user_id, 'label', mb.display_name, 'team', t.name, 'score', z.s, 'detail', z.n || ' posts · ' || z.s || ' engagement') order by z.s desc) from (
        select user_id, count(*) n, sum(likes_count * 2 + comments_count) s from public.fan_league_posts where league_id = l.id and status = 'published' and kind in ('photo', 'video', 'report')
          and created_at >= ws and created_at < we group by user_id order by 3 desc, 2 desc limit 5) z
        join public.fan_league_members mb on mb.league_id = l.id and mb.user_id = z.user_id left join public.teams t on t.id = mb.group_team_id), '[]'::jsonb),
    'best_group', coalesce((select jsonb_agg(jsonb_build_object('team_id', z.group_team_id, 'label', t.name, 'score', z.s, 'detail', z.s || ' pts · ' || z.f || ' supporters') order by z.s desc) from (
        select group_team_id, sum(points) s, count(distinct user_id) f from public.fan_league_points where league_id = l.id and status = 'approved' and group_team_id is not null
          and created_at >= ws and created_at < we group by group_team_id order by 2 desc, 3 desc limit 5) z join public.teams t on t.id = z.group_team_id), '[]'::jsonb),
    'saved', coalesce((select jsonb_agg(to_jsonb(a) - 'updated_by') from public.fan_league_awards a where a.league_id = l.id and a.week_start = wk), '[]'::jsonb));
end $$;

-- Save / publish / progress a weekly award. Publishing "creator_of_week" gives the creator their bonus points once.
create or replace function public.skor_fl_award_save(p_league uuid, p jsonb) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare l public.fan_leagues; a public.fan_league_awards; wk date; cat text := p->>'category'; st text := coalesce(nullif(p->>'status', ''), 'pending'); lbl text;
begin
  select * into l from public.fan_leagues where id = p_league;
  if l.id is null or not private.fl_can_manage(l.id) then raise exception 'Organiser access required' using errcode = '42501'; end if;
  if cat not in ('fan_of_week', 'prediction_champion', 'most_active', 'creator_of_week', 'best_group') then raise exception 'Unknown award'; end if;
  wk := date_trunc('week', (p->>'week_start')::date)::date;
  if cat = 'best_group' then select name into lbl from public.teams where id = p->>'winner_team_id' and tournament_id = l.tournament_id;
  else select display_name into lbl from public.fan_league_members where league_id = l.id and user_id = nullif(p->>'winner_user_id', '')::uuid; end if;
  if st <> 'pending' and lbl is null then raise exception 'Choose a winner first'; end if;
  insert into public.fan_league_awards (league_id, week_start, category) values (l.id, wk, cat) on conflict (league_id, week_start, category) do nothing;
  update public.fan_league_awards set
    prize = coalesce(nullif(p->>'prize', ''), prize), sponsor_name = case when p ? 'sponsor_name' then nullif(p->>'sponsor_name', '') else sponsor_name end,
    winner_user_id = case when cat = 'best_group' then null else nullif(p->>'winner_user_id', '')::uuid end,
    winner_team_id = case when cat = 'best_group' then nullif(p->>'winner_team_id', '') else null end,
    winner_label = lbl, status = st,
    claim_deadline = coalesce(nullif(p->>'claim_deadline', '')::date, claim_deadline),
    proof_url = case when p ? 'proof_url' then nullif(p->>'proof_url', '') else proof_url end,
    notes = case when p ? 'notes' then nullif(p->>'notes', '') else notes end,
    published_at = case when st <> 'pending' and published_at is null then now() else published_at end,
    updated_by = auth.uid(), updated_at = now()
  where league_id = l.id and week_start = wk and category = cat returning * into a;
  if cat = 'creator_of_week' and st <> 'pending' and a.points_entry is null and a.winner_user_id is not null then
    update public.fan_league_awards set points_entry = private.fl_award(l.id, a.winner_user_id, 'creator_week', wk::text, coalesce((l.points->>'creator_week')::int, 25), 'Fan Creator of the Week', 'admin', auth.uid()) where id = a.id;
  end if;
  insert into public.fan_league_audit (league_id, actor, action, target_user, details) values (l.id, auth.uid(), 'award_' || st, a.winner_user_id, p);
  return to_jsonb(a) - 'updated_by';
end $$;

create or replace function public.skor_fl_awards(p_league uuid) returns jsonb
language sql stable security definer set search_path to '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('week_start', a.week_start, 'category', a.category, 'winner', a.winner_label, 'prize', a.prize, 'sponsor', a.sponsor_name, 'status', a.status,
    'mine', a.winner_user_id = auth.uid(), 'claim_deadline', case when a.winner_user_id = auth.uid() then a.claim_deadline end) order by a.week_start desc, a.category), '[]'::jsonb)
  from public.fan_league_awards a where a.league_id = p_league and a.status <> 'pending';
$$;

-- ================= CHALLENGES & VOTING =================
create table if not exists public.fan_league_challenges (
  id uuid primary key default gen_random_uuid(),
  league_id uuid not null references public.fan_leagues(id) on delete cascade,
  kind text not null check (kind in ('quiz', 'vote', 'poll', 'photo', 'video')),
  title text not null, description text,
  config jsonb not null default '{}'::jsonb,   -- quiz: {questions:[{q, options[], answer}]} · vote: {candidates:[{id,name,team}]} · poll: {options:[...]}
  points int not null default 0,               -- quiz: per correct answer; others: for taking part
  starts_at timestamptz not null default now(), ends_at timestamptz not null,
  results_hidden boolean not null default true,
  status text not null default 'open' check (status in ('draft', 'open', 'closed', 'published')),
  sponsor_name text, winner_user_id uuid, winner_entry uuid,
  created_by uuid, created_at timestamptz not null default now()
);
create table if not exists public.fan_league_challenge_entries (
  id uuid primary key default gen_random_uuid(),
  challenge_id uuid not null references public.fan_league_challenges(id) on delete cascade,
  user_id uuid not null, answers jsonb, choice text, post_id uuid, correct int, points int,
  created_at timestamptz not null default now(),
  unique (challenge_id, user_id)
);
alter table public.fan_league_challenges enable row level security;
alter table public.fan_league_challenge_entries enable row level security;

create or replace function public.skor_fl_challenge_save(p_league uuid, p jsonb) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare l public.fan_leagues; c public.fan_league_challenges; k text := p->>'kind';
begin
  select * into l from public.fan_leagues where id = p_league;
  if l.id is null or not private.fl_can_manage(l.id) then raise exception 'Organiser access required' using errcode = '42501'; end if;
  if nullif(p->>'id', '') is not null then
    update public.fan_league_challenges set
      title = coalesce(nullif(p->>'title', ''), title), description = case when p ? 'description' then p->>'description' else description end,
      ends_at = coalesce(nullif(p->>'ends_at', '')::timestamptz, ends_at), status = coalesce(nullif(p->>'status', ''), status),
      results_hidden = coalesce((p->>'results_hidden')::boolean, results_hidden), sponsor_name = case when p ? 'sponsor_name' then nullif(p->>'sponsor_name', '') else sponsor_name end
    where id = (p->>'id')::uuid and league_id = l.id returning * into c;
    if c.id is null then raise exception 'Challenge not found'; end if;
  else
    if k not in ('quiz', 'vote', 'poll', 'photo', 'video') then raise exception 'Choose a challenge type'; end if;
    if nullif(trim(coalesce(p->>'title', '')), '') is null then raise exception 'Add a title'; end if;
    if nullif(p->>'ends_at', '') is null then raise exception 'Set an end time'; end if;
    if k = 'quiz' and coalesce(jsonb_array_length(p->'config'->'questions'), 0) = 0 then raise exception 'Add at least one question'; end if;
    if k = 'vote' and coalesce(jsonb_array_length(p->'config'->'candidates'), 0) < 2 then raise exception 'Add at least two players'; end if;
    if k = 'poll' and coalesce(jsonb_array_length(p->'config'->'options'), 0) < 2 then raise exception 'Add at least two options'; end if;
    insert into public.fan_league_challenges (league_id, kind, title, description, config, points, starts_at, ends_at, results_hidden, status, sponsor_name, created_by)
    values (l.id, k, trim(p->>'title'), nullif(p->>'description', ''), coalesce(p->'config', '{}'::jsonb), greatest(0, least(100, coalesce((p->>'points')::int, 0))),
            coalesce(nullif(p->>'starts_at', '')::timestamptz, now()), (p->>'ends_at')::timestamptz, coalesce((p->>'results_hidden')::boolean, true),
            coalesce(nullif(p->>'status', ''), 'open'), nullif(p->>'sponsor_name', ''), auth.uid()) returning * into c;
  end if;
  insert into public.fan_league_audit (league_id, actor, action, details) values (l.id, auth.uid(), 'challenge_save', jsonb_build_object('id', c.id, 'status', c.status));
  return to_jsonb(c);
end $$;

-- Public list. Quiz answers are never sent; vote/poll results only when published, or always for organisers.
create or replace function public.skor_fl_challenges(p_league uuid) returns jsonb
language plpgsql stable security definer set search_path to '' as $$
declare manage boolean := private.fl_can_manage(p_league);
begin
  return coalesce((select jsonb_agg(r order by (r->>'open')::boolean desc, r->>'ends_at') from (
    select jsonb_build_object('id', c.id, 'kind', c.kind, 'title', c.title, 'description', c.description, 'points', c.points, 'sponsor', c.sponsor_name,
      'starts_at', c.starts_at, 'ends_at', c.ends_at, 'status', c.status,
      'open', c.status = 'open' and now() between c.starts_at and c.ends_at,
      'config', case when c.kind = 'quiz' then jsonb_build_object('questions', (select coalesce(jsonb_agg(jsonb_build_object('q', q->>'q', 'options', q->'options')), '[]'::jsonb) from jsonb_array_elements(c.config->'questions') q))
                     else c.config end,
      'entries', (select count(*) from public.fan_league_challenge_entries e where e.challenge_id = c.id),
      'mine', (select jsonb_build_object('choice', e.choice, 'correct', e.correct, 'points', e.points, 'post_id', e.post_id) from public.fan_league_challenge_entries e where e.challenge_id = c.id and e.user_id = auth.uid()),
      'results', case when c.kind in ('vote', 'poll') and (manage or c.status = 'published' or (not c.results_hidden and now() > c.ends_at))
        then (select coalesce(jsonb_object_agg(z.choice, z.n), '{}'::jsonb) from (select choice, count(*) n from public.fan_league_challenge_entries e where e.challenge_id = c.id group by choice) z) end,
      'winner', (select display_name from public.fan_league_members mb where mb.league_id = c.league_id and mb.user_id = c.winner_user_id),
      'answers', case when c.kind = 'quiz' and (manage or c.status = 'published' or now() > c.ends_at) then (select jsonb_agg((q->>'answer')::int) from jsonb_array_elements(c.config->'questions') q) end) r
    from public.fan_league_challenges c
    where c.league_id = p_league and (c.status <> 'draft' or manage)) z), '[]'::jsonb);
end $$;

create or replace function public.skor_fl_challenge_enter(p_challenge uuid, p jsonb) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare c public.fan_league_challenges; l public.fan_leagues; me public.fan_league_members; correct int := 0; total int := 0; pts int := 0; ans jsonb := p->'answers'; ch text := nullif(p->>'choice', ''); post uuid := nullif(p->>'post_id', '')::uuid; i int;
begin
  if auth.uid() is null then raise exception 'Sign in to take part' using errcode = '42501'; end if;
  select * into c from public.fan_league_challenges where id = p_challenge;
  if c.id is null then raise exception 'Challenge not found'; end if;
  select * into l from public.fan_leagues where id = c.league_id;
  me := private.fl_member(l.id);
  if me.id is null then raise exception 'Join the Fan League first'; end if;
  if me.status <> 'active' then raise exception 'Your Fan League account is suspended'; end if;
  if c.status <> 'open' or now() < c.starts_at or now() > c.ends_at then raise exception 'This challenge is closed'; end if;
  if exists (select 1 from public.fan_league_challenge_entries where challenge_id = c.id and user_id = auth.uid()) then raise exception 'You have already taken part'; end if;
  if c.kind = 'quiz' then
    total := jsonb_array_length(c.config->'questions');
    if jsonb_typeof(ans) <> 'array' or jsonb_array_length(ans) <> total then raise exception 'Answer every question'; end if;
    for i in 0..total - 1 loop
      if (ans->>i) is not null and (ans->>i)::int = (c.config->'questions'->i->>'answer')::int then correct := correct + 1; end if;
    end loop;
    pts := correct * c.points;
  elsif c.kind = 'vote' then
    if ch is null or not exists (select 1 from jsonb_array_elements(c.config->'candidates') x where x->>'id' = ch) then raise exception 'Choose a player'; end if;
    pts := c.points;
  elsif c.kind = 'poll' then
    if ch is null or not exists (select 1 from jsonb_array_elements_text(c.config->'options') x where x = ch) then raise exception 'Choose an option'; end if;
    pts := c.points;
  else
    if post is null or not exists (select 1 from public.fan_league_posts where id = post and user_id = auth.uid() and league_id = l.id and status = 'published' and kind = c.kind) then
      raise exception 'Choose one of your published % posts', c.kind; end if;
    pts := c.points;
  end if;
  insert into public.fan_league_challenge_entries (challenge_id, user_id, answers, choice, post_id, correct, points)
  values (c.id, auth.uid(), case when c.kind = 'quiz' then ans end, ch, post, case when c.kind = 'quiz' then correct end, pts);
  if pts > 0 then perform private.fl_award(l.id, auth.uid(), case when c.kind = 'quiz' then 'quiz' else 'challenge' end, c.id::text, pts, c.title, 'auto', null); end if;
  return jsonb_build_object('ok', true, 'points', pts, 'correct', case when c.kind = 'quiz' then correct end, 'total', case when c.kind = 'quiz' then total end);
end $$;

-- Organiser: entries for judging, and choosing a winner (photo/video challenges) with the winner bonus.
create or replace function public.skor_fl_challenge_entries(p_challenge uuid) returns jsonb
language plpgsql stable security definer set search_path to '' as $$
declare c public.fan_league_challenges;
begin
  select * into c from public.fan_league_challenges where id = p_challenge;
  if c.id is null or not private.fl_can_manage(c.league_id) then raise exception 'Organiser access required' using errcode = '42501'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('user_id', e.user_id, 'fan', mb.display_name, 'choice', e.choice, 'correct', e.correct, 'points', e.points, 'at', e.created_at,
      'post', case when p.id is not null then jsonb_build_object('id', p.id, 'photo_url', p.photo_url, 'thumb_url', p.thumb_url, 'video_url', p.video_url, 'platform', p.platform, 'body', p.body, 'likes', p.likes_count) end) order by e.created_at)
    from public.fan_league_challenge_entries e join public.fan_league_members mb on mb.league_id = c.league_id and mb.user_id = e.user_id
    left join public.fan_league_posts p on p.id = e.post_id where e.challenge_id = c.id), '[]'::jsonb);
end $$;

create or replace function public.skor_fl_challenge_winner(p_challenge uuid, p_user uuid) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare c public.fan_league_challenges; l public.fan_leagues;
begin
  select * into c from public.fan_league_challenges where id = p_challenge for update;
  if c.id is null or not private.fl_can_manage(c.league_id) then raise exception 'Organiser access required' using errcode = '42501'; end if;
  if not exists (select 1 from public.fan_league_challenge_entries where challenge_id = c.id and user_id = p_user) then raise exception 'That fan did not enter this challenge'; end if;
  select * into l from public.fan_leagues where id = c.league_id;
  update public.fan_league_challenges set winner_user_id = p_user, status = 'published' where id = c.id;
  perform private.fl_award(l.id, p_user, 'challenge_win', c.id::text, coalesce((l.points->>'challenge_win')::int, 15), 'Won: ' || c.title, 'admin', auth.uid());
  insert into public.fan_league_audit (league_id, actor, action, target_user, details) values (l.id, auth.uid(), 'challenge_winner', p_user, jsonb_build_object('challenge', c.id));
  return jsonb_build_object('ok', true);
end $$;

-- Registered players of the competition for player-vote challenges (no contact details).
create or replace function public.skor_fl_players(p_league uuid, p_q text default null) returns jsonb
language plpgsql stable security definer set search_path to '' as $$
declare l public.fan_leagues;
begin
  select * into l from public.fan_leagues where id = p_league;
  if l.id is null or not private.fl_can_manage(l.id) then raise exception 'Organiser access required' using errcode = '42501'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', tp.id, 'name', tp.display_name, 'team', t.name, 'number', tp.jersey_number, 'photo', tp.photo_url) order by tp.display_name)
    from (select * from public.tournament_players where tournament_id = l.tournament_id and lower(coalesce(status, '')) not in ('rejected', 'removed', 'withdrawn', 'released', 'transferred_out')
            and (nullif(trim(coalesce(p_q, '')), '') is null or display_name ilike '%' || trim(p_q) || '%') order by display_name limit 60) tp
    left join public.teams t on t.id = tp.team_id), '[]'::jsonb);
end $$;

grant execute on function public.skor_fl_feed(uuid, text, text, text, text, timestamptz), public.skor_fl_comments(uuid), public.skor_fl_awards(uuid), public.skor_fl_challenges(uuid) to anon, authenticated;
grant execute on function public.skor_fl_post_create(uuid, text, text, text, text, text, text), public.skor_fl_post_react(uuid), public.skor_fl_comment(uuid, text, uuid),
  public.skor_fl_post_report(uuid, text), public.skor_fl_moderate(uuid, text, text), public.skor_fl_award_candidates(uuid, date), public.skor_fl_award_save(uuid, jsonb),
  public.skor_fl_challenge_save(uuid, jsonb), public.skor_fl_challenge_enter(uuid, jsonb), public.skor_fl_challenge_entries(uuid), public.skor_fl_challenge_winner(uuid, uuid),
  public.skor_fl_players(uuid, text) to authenticated;
revoke execute on function public.skor_fl_post_create(uuid, text, text, text, text, text, text), public.skor_fl_post_react(uuid), public.skor_fl_comment(uuid, text, uuid),
  public.skor_fl_post_report(uuid, text), public.skor_fl_moderate(uuid, text, text), public.skor_fl_award_candidates(uuid, date), public.skor_fl_award_save(uuid, jsonb),
  public.skor_fl_challenge_save(uuid, jsonb), public.skor_fl_challenge_enter(uuid, jsonb), public.skor_fl_challenge_entries(uuid), public.skor_fl_challenge_winner(uuid, uuid),
  public.skor_fl_players(uuid, text) from anon;
