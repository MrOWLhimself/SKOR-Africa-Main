-- Banter: a live thread per match and a fan wall per competition, with team colours, reactions,
-- replies, reporting, automatic hiding, organiser/moderator tools and engagement analytics.

alter table public.tournaments add column if not exists banter_enabled boolean not null default true;

create table if not exists public.banter_messages (
  id uuid primary key default gen_random_uuid(),
  tournament_id text not null references public.tournaments(id) on delete cascade,
  match_id text references public.matches(id) on delete cascade,
  user_id uuid not null,
  side text check (side in ('home', 'away')),
  body text not null check (length(body) between 1 and 280),
  reply_to uuid references public.banter_messages(id) on delete set null,
  status text not null default 'visible' check (status in ('visible', 'hidden', 'removed')),
  hidden_reason text,
  moderated_by uuid,
  created_at timestamptz not null default now()
);
create index if not exists banter_messages_thread_idx on public.banter_messages(tournament_id, match_id, created_at desc);
create index if not exists banter_messages_user_idx on public.banter_messages(user_id, created_at desc);

create table if not exists public.banter_reactions (
  message_id uuid not null references public.banter_messages(id) on delete cascade,
  user_id uuid not null,
  emoji text not null check (emoji in ('fire', 'laugh', 'clap', 'shock', 'cry')),
  created_at timestamptz not null default now(),
  primary key (message_id, user_id, emoji)
);
create table if not exists public.banter_reports (
  message_id uuid not null references public.banter_messages(id) on delete cascade,
  reporter_id uuid not null,
  reason text not null default 'abuse' check (reason in ('abuse', 'hate', 'spam', 'other')),
  created_at timestamptz not null default now(),
  primary key (message_id, reporter_id)
);
create table if not exists public.banter_mutes (
  tournament_id text not null references public.tournaments(id) on delete cascade,
  user_id uuid not null,
  muted_until timestamptz not null,
  muted_by uuid,
  created_at timestamptz not null default now(),
  primary key (tournament_id, user_id)
);
alter table public.banter_messages enable row level security;
alter table public.banter_reactions enable row level security;
alter table public.banter_reports enable row level security;
alter table public.banter_mutes enable row level security;
-- No direct table access: everything goes through the skor_banter_* functions below.

create or replace function private.predictor_name(p_user text)
returns text language sql stable security definer set search_path to '' as $function$
  select coalesce(
    (select nullif(trim(f.display_name), '') from public.fan_profiles f where f.user_id = p_user limit 1),
    (select case when array_length(regexp_split_to_array(trim(a.full_name), '\s+'), 1) > 1
                 then split_part(trim(a.full_name), ' ', 1) || ' ' || left(regexp_replace(trim(a.full_name), '^.*\s', ''), 1) || '.'
                 else nullif(trim(a.full_name), '') end from public.app_users a where a.id = p_user limit 1),
    'SKOR fan');
$function$;

create or replace function private.can_moderate_banter(p_tournament_id text)
returns boolean language sql stable security definer set search_path to '' as $function$
  select auth.uid() is not null and (private.can_manage_tournament(p_tournament_id) or exists (
    select 1 from public.tournament_moderators m where m.tournament_id = p_tournament_id and m.user_id = auth.uid()::text
      and lower(coalesce(m.status, 'active')) in ('active', 'accepted', 'approved')));
$function$;

-- Masks strong swear words and slurs; organisers handle the rest through reports.
create or replace function private.banter_clean(p_text text)
returns text language sql immutable set search_path to '' as $function$
  select regexp_replace(trim(regexp_replace(p_text, '\s+', ' ', 'g')),
    '\m(f+u+c+k+\w*|s+h+i+t+\w*|b+i+t+c+h+\w*|c+u+n+t+\w*|n+i+g+g+\w*|w+h+o+r+e+\w*|b+a+s+t+a+r+d+\w*|d+i+c+k+h+e+a+d+\w*|m+o+t+h+e+r+f+\w*|a+s+s+h+o+l+e+\w*|o+l+o+s+h+o+\w*|a+s+h+a+w+o+\w*)\M',
    '****', 'gi');
$function$;

create or replace function private.banter_row(b public.banter_messages, p_moderator boolean)
returns jsonb language sql stable security definer set search_path to '' as $function$
  select jsonb_build_object(
    'id', b.id, 'match_id', b.match_id, 'side', b.side, 'created_at', b.created_at, 'status', b.status,
    'body', case when b.status = 'visible' or p_moderator then b.body end,
    'hidden_reason', case when p_moderator then b.hidden_reason end,
    'name', private.predictor_name(b.user_id::text), 'mine', b.user_id = auth.uid(),
    'reply', (select jsonb_build_object('id', r.id, 'name', private.predictor_name(r.user_id::text), 'body', case when r.status = 'visible' then left(r.body, 90) end)
              from public.banter_messages r where r.id = b.reply_to),
    'reactions', (select coalesce(jsonb_object_agg(emoji, n), '{}'::jsonb) from (select emoji, count(*) n from public.banter_reactions x where x.message_id = b.id group by 1) z),
    'my_reactions', (select coalesce(jsonb_agg(emoji), '[]'::jsonb) from public.banter_reactions x where x.message_id = b.id and x.user_id = auth.uid()),
    'reports', case when p_moderator then (select count(*) from public.banter_reports x where x.message_id = b.id) end);
$function$;

-- Thread: one match (p_match) or the competition wall (p_match null). Newest first, paged with p_before.
create or replace function public.skor_banter_feed(p_tournament_id text, p_match text default null, p_before timestamptz default null, p_limit int default 40)
returns jsonb language plpgsql stable security definer set search_path to '' as $function$
declare t public.tournaments; m public.matches; modr boolean;
begin
  select * into t from public.tournaments where id = p_tournament_id;
  if t.id is null then raise exception 'Competition not found'; end if;
  if p_match is not null then select * into m from public.matches where id = p_match and tournament_id = t.id; end if;
  modr := private.can_moderate_banter(t.id);
  return jsonb_build_object(
    'enabled', t.banter_enabled, 'can_moderate', modr, 'signed_in', auth.uid() is not null,
    'muted_until', (select muted_until from public.banter_mutes x where x.tournament_id = t.id and x.user_id = auth.uid() and x.muted_until > now()),
    'match', case when m.id is not null then jsonb_build_object('id', m.id, 'home', m.home_team_name, 'away', m.away_team_name, 'status', m.status,
               'home_score', m.home_score, 'away_score', m.away_score) end,
    'counts', (select jsonb_build_object('home', count(*) filter (where side = 'home'), 'away', count(*) filter (where side = 'away'), 'total', count(*))
               from public.banter_messages x where x.tournament_id = t.id and x.match_id is not distinct from p_match and x.status = 'visible'),
    'messages', coalesce((select jsonb_agg(private.banter_row(x, modr) order by x.created_at desc) from (
        select * from public.banter_messages x where x.tournament_id = t.id and x.match_id is not distinct from p_match
          and (x.status = 'visible' or (modr and x.status = 'hidden') or (x.user_id = auth.uid() and x.status = 'hidden'))
          and (p_before is null or x.created_at < p_before)
        order by x.created_at desc limit greatest(1, least(coalesce(p_limit, 40), 100))) x), '[]'::jsonb));
end $function$;

create or replace function public.skor_banter_post(p_tournament_id text, p_match text, p_body text, p_side text default null, p_reply_to uuid default null)
returns jsonb language plpgsql security definer set search_path to '' as $function$
declare t public.tournaments; b public.banter_messages; txt text;
begin
  if auth.uid() is null then raise exception 'Sign in to join the banter' using errcode = '42501'; end if;
  select * into t from public.tournaments where id = p_tournament_id;
  if t.id is null then raise exception 'Competition not found'; end if;
  if not t.banter_enabled then raise exception 'The organiser has turned banter off'; end if;
  if p_match is not null and not exists (select 1 from public.matches where id = p_match and tournament_id = t.id) then raise exception 'Match not found'; end if;
  if exists (select 1 from public.banter_mutes x where x.tournament_id = t.id and x.user_id = auth.uid() and x.muted_until > now()) then
    raise exception 'You are muted in this competition for now'; end if;
  txt := private.banter_clean(coalesce(p_body, ''));
  if length(txt) = 0 then raise exception 'Write something first'; end if;
  if length(txt) > 280 then raise exception 'Keep it under 280 characters'; end if;
  if txt ~* '(https?://|www\.|\.com\M|wa\.me|t\.me)' and not private.can_moderate_banter(t.id) then raise exception 'Links are not allowed in banter'; end if;
  if (select count(*) from public.banter_messages x where x.user_id = auth.uid() and x.created_at > now() - interval '30 seconds') >= 5 then
    raise exception 'Slow down a little, then post again'; end if;
  if exists (select 1 from public.banter_messages x where x.user_id = auth.uid() and x.tournament_id = t.id and x.body = txt and x.created_at > now() - interval '5 minutes') then
    raise exception 'You already posted that'; end if;
  if p_reply_to is not null and not exists (select 1 from public.banter_messages x where x.id = p_reply_to and x.tournament_id = t.id) then p_reply_to := null; end if;
  insert into public.banter_messages (tournament_id, match_id, user_id, side, body, reply_to)
  values (t.id, p_match, auth.uid(), case when p_side in ('home', 'away') then p_side end, txt, p_reply_to) returning * into b;
  return private.banter_row(b, false);
end $function$;

create or replace function public.skor_banter_react(p_message uuid, p_emoji text)
returns jsonb language plpgsql security definer set search_path to '' as $function$
declare b public.banter_messages;
begin
  if auth.uid() is null then raise exception 'Sign in to react' using errcode = '42501'; end if;
  select * into b from public.banter_messages where id = p_message and status = 'visible';
  if b.id is null then raise exception 'Message not found'; end if;
  if p_emoji not in ('fire', 'laugh', 'clap', 'shock', 'cry') then raise exception 'Unknown reaction'; end if;
  if exists (select 1 from public.banter_reactions where message_id = b.id and user_id = auth.uid() and emoji = p_emoji) then
    delete from public.banter_reactions where message_id = b.id and user_id = auth.uid() and emoji = p_emoji;
  else
    insert into public.banter_reactions (message_id, user_id, emoji) values (b.id, auth.uid(), p_emoji);
  end if;
  return private.banter_row(b, false);
end $function$;

-- Three reports from different fans hide a message until a moderator reviews it.
create or replace function public.skor_banter_report(p_message uuid, p_reason text default 'abuse')
returns void language plpgsql security definer set search_path to '' as $function$
declare b public.banter_messages;
begin
  if auth.uid() is null then raise exception 'Sign in to report' using errcode = '42501'; end if;
  select * into b from public.banter_messages where id = p_message;
  if b.id is null then raise exception 'Message not found'; end if;
  if b.user_id = auth.uid() then raise exception 'You cannot report your own message'; end if;
  insert into public.banter_reports (message_id, reporter_id, reason)
  values (b.id, auth.uid(), case when p_reason in ('abuse', 'hate', 'spam', 'other') then p_reason else 'other' end) on conflict do nothing;
  if b.status = 'visible' and (select count(*) from public.banter_reports where message_id = b.id) >= 3 then
    update public.banter_messages set status = 'hidden', hidden_reason = 'Hidden after fan reports' where id = b.id;
  end if;
end $function$;

create or replace function public.skor_banter_delete(p_message uuid)
returns void language plpgsql security definer set search_path to '' as $function$
begin
  if auth.uid() is null then raise exception 'Sign in required' using errcode = '42501'; end if;
  update public.banter_messages set status = 'removed', hidden_reason = 'Deleted by author' where id = p_message and user_id = auth.uid();
  if not found then raise exception 'You can only delete your own messages'; end if;
end $function$;

-- Moderator actions: hide, restore, remove; optionally mute the author for some hours.
create or replace function public.skor_banter_moderate(p_message uuid, p_action text, p_mute_hours int default null)
returns void language plpgsql security definer set search_path to '' as $function$
declare b public.banter_messages;
begin
  select * into b from public.banter_messages where id = p_message;
  if b.id is null then raise exception 'Message not found'; end if;
  if not private.can_moderate_banter(b.tournament_id) then raise exception 'Moderator access required' using errcode = '42501'; end if;
  if p_action = 'hide' then update public.banter_messages set status = 'hidden', hidden_reason = 'Hidden by moderator', moderated_by = auth.uid() where id = b.id;
  elsif p_action = 'restore' then update public.banter_messages set status = 'visible', hidden_reason = null, moderated_by = auth.uid() where id = b.id; delete from public.banter_reports where message_id = b.id;
  elsif p_action = 'remove' then update public.banter_messages set status = 'removed', hidden_reason = 'Removed by moderator', moderated_by = auth.uid() where id = b.id;
  elsif p_action is distinct from 'mute' then raise exception 'Unknown action'; end if;
  if coalesce(p_mute_hours, 0) > 0 then
    insert into public.banter_mutes (tournament_id, user_id, muted_until, muted_by) values (b.tournament_id, b.user_id, now() + make_interval(hours => least(p_mute_hours, 24 * 90)), auth.uid())
    on conflict (tournament_id, user_id) do update set muted_until = excluded.muted_until, muted_by = excluded.muted_by;
  end if;
end $function$;

create or replace function public.skor_set_banter_enabled(p_tournament_id text, p_enabled boolean)
returns void language plpgsql security definer set search_path to '' as $function$
begin
  if auth.uid() is null or not private.can_manage_tournament(p_tournament_id) then raise exception 'Organiser access required' using errcode = '42501'; end if;
  update public.tournaments set banter_enabled = coalesce(p_enabled, true) where id = p_tournament_id;
end $function$;

-- Organiser dashboard: activity, team split, busiest matches, top fans, and the review queue.
create or replace function public.skor_banter_analytics(p_tournament_id text)
returns jsonb language plpgsql stable security definer set search_path to '' as $function$
begin
  if not private.can_moderate_banter(p_tournament_id) then raise exception 'Moderator access required' using errcode = '42501'; end if;
  return (with b as (select * from public.banter_messages where tournament_id = p_tournament_id)
    select jsonb_build_object(
      'enabled', (select banter_enabled from public.tournaments where id = p_tournament_id),
      'totals', jsonb_build_object(
        'messages', (select count(*) from b where status <> 'removed'),
        'fans', (select count(distinct user_id) from b),
        'reactions', (select count(*) from public.banter_reactions r join b on b.id = r.message_id),
        'replies', (select count(*) from b where reply_to is not null),
        'reports', (select count(*) from public.banter_reports r join b on b.id = r.message_id),
        'hidden', (select count(*) from b where status = 'hidden'),
        'muted', (select count(*) from public.banter_mutes where tournament_id = p_tournament_id and muted_until > now()),
        'last_7_days', (select count(*) from b where created_at > now() - interval '7 days')),
      'daily', (select coalesce(jsonb_agg(jsonb_build_object('day', d, 'messages', n) order by d), '[]'::jsonb) from (
          select created_at::date d, count(*) n from b where created_at > now() - interval '30 days' group by 1) z),
      'matches', (select coalesce(jsonb_agg(x order by (x->>'messages')::int desc), '[]'::jsonb) from (
          select jsonb_build_object('id', m.id, 'home', m.home_team_name, 'away', m.away_team_name, 'date', m.match_date,
            'messages', count(*), 'home_fans', count(*) filter (where b.side = 'home'), 'away_fans', count(*) filter (where b.side = 'away'),
            'fans', count(distinct b.user_id)) x
          from b join public.matches m on m.id = b.match_id where b.status <> 'removed' group by m.id order by count(*) desc limit 15) z),
      'top_fans', (select coalesce(jsonb_agg(jsonb_build_object('name', private.predictor_name(user_id::text), 'messages', n, 'reactions', r) order by n desc), '[]'::jsonb) from (
          select b.user_id, count(*) n, (select count(*) from public.banter_reactions x join public.banter_messages y on y.id = x.message_id where y.user_id = b.user_id and y.tournament_id = p_tournament_id) r
          from b where status = 'visible' group by b.user_id order by 2 desc limit 10) z),
      'queue', (select coalesce(jsonb_agg(private.banter_row(q, true) order by q.created_at desc), '[]'::jsonb) from (
          select * from b where status = 'hidden' or (status = 'visible' and exists (select 1 from public.banter_reports r where r.message_id = b.id))
          order by created_at desc limit 50) q)));
end $function$;

revoke all on function private.can_moderate_banter(text), private.banter_clean(text), private.banter_row(public.banter_messages, boolean) from public, anon, authenticated;
grant execute on function public.skor_banter_feed(text, text, timestamptz, int) to anon, authenticated;
grant execute on function public.skor_banter_post(text, text, text, text, uuid), public.skor_banter_react(uuid, text), public.skor_banter_report(uuid, text),
  public.skor_banter_delete(uuid), public.skor_banter_moderate(uuid, text, int), public.skor_set_banter_enabled(text, boolean),
  public.skor_banter_analytics(text) to authenticated;
revoke execute on function public.skor_banter_post(text, text, text, text, uuid), public.skor_banter_react(uuid, text), public.skor_banter_report(uuid, text),
  public.skor_banter_delete(uuid), public.skor_banter_moderate(uuid, text, int), public.skor_set_banter_enabled(text, boolean),
  public.skor_banter_analytics(text) from anon;
