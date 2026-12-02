-- Shareable polls with reach and engagement analytics.
alter table public.tournament_polls add column if not exists share_code text;
alter table public.tournament_polls add column if not exists description text;
alter table public.tournament_polls add column if not exists closes_at timestamptz;
alter table public.tournament_polls add column if not exists created_by uuid;
alter table public.tournament_polls add column if not exists allow_guest_votes boolean not null default true;
update public.tournament_polls set share_code = substr(md5(id::text || random()::text), 1, 8) where share_code is null;
create unique index if not exists tournament_polls_share_code_key on public.tournament_polls(share_code);
alter table public.tournament_polls alter column share_code set default substr(md5(gen_random_uuid()::text), 1, 8);

alter table public.poll_votes add column if not exists session_id text;
alter table public.poll_votes add column if not exists is_guest boolean not null default false;
alter table public.poll_votes add column if not exists channel text;
create unique index if not exists poll_votes_user_once on public.poll_votes(poll_id, user_id) where user_id is not null;
create unique index if not exists poll_votes_guest_once on public.poll_votes(poll_id, session_id) where user_id is null and session_id is not null;

create table if not exists public.poll_engagement_events (
  id bigint generated always as identity primary key,
  poll_id text not null references public.tournament_polls(id) on delete cascade,
  tournament_id text,
  event_type text not null check (event_type in ('view', 'share', 'vote')),
  channel text,
  session_id text,
  user_id uuid,
  referrer text,
  created_at timestamptz not null default now()
);
create index if not exists poll_engagement_poll_idx on public.poll_engagement_events(poll_id, event_type, created_at);
alter table public.poll_engagement_events enable row level security;
-- No direct access: written through skor_track_poll_event, read through skor_poll_analytics.

create or replace function private.poll_results(p_poll public.tournament_polls)
returns jsonb language sql stable security definer set search_path to '' as $function$
  select coalesce(jsonb_agg(jsonb_build_object('id', o->>'id', 'text', coalesce(o->>'text', o->>'player_name'),
           'votes', (select count(*) from public.poll_votes v where v.poll_id = p_poll.id and (case when jsonb_typeof(v.selected_ids) = 'string' then (v.selected_ids #>> '{}')::jsonb else v.selected_ids end) ? (o->>'id')))), '[]'::jsonb)
  from jsonb_array_elements(case when jsonb_typeof(p_poll.alternatives::jsonb) = 'array' then p_poll.alternatives::jsonb else '[]'::jsonb end) o;
$function$;

-- Public poll by share code (or id). Results show when the organiser allows it, after voting, or once closed.
create or replace function public.skor_public_poll(p_code text, p_session text default null)
returns jsonb language plpgsql stable security definer set search_path to '' as $function$
declare p public.tournament_polls; t public.tournaments; mine jsonb; is_open boolean;
begin
  select * into p from public.tournament_polls where share_code = p_code or id::text = p_code limit 1;
  if p.id is null or not coalesce(p.is_visible, true) then return null; end if;
  select * into t from public.tournaments where id = p.tournament_id;
  select (case when jsonb_typeof(v.selected_ids) = 'string' then (v.selected_ids #>> '{}')::jsonb else v.selected_ids end) into mine from public.poll_votes v where v.poll_id = p.id
    and ((auth.uid() is not null and v.user_id = auth.uid()::text) or (auth.uid() is null and p_session is not null and v.session_id = p_session)) limit 1;
  is_open := coalesce(p.voting_open, true) and (p.closes_at is null or p.closes_at > now());
  return jsonb_build_object(
    'id', p.id, 'share_code', p.share_code, 'question', p.question, 'description', p.description, 'poll_type', p.poll_type,
    'allow_multiple', coalesce(p.allow_multiple, false), 'open', is_open, 'closes_at', p.closes_at, 'allow_guest_votes', p.allow_guest_votes,
    'options', (select coalesce(jsonb_agg(jsonb_build_object('id', o->>'id', 'text', coalesce(o->>'text', o->>'player_name'))), '[]'::jsonb)
                from jsonb_array_elements(case when jsonb_typeof(p.alternatives::jsonb) = 'array' then p.alternatives::jsonb else '[]'::jsonb end) o),
    'my_vote', mine,
    'total_votes', (select count(*) from public.poll_votes v where v.poll_id = p.id),
    'results', case when coalesce(p.show_results, true) or mine is not null or not is_open then private.poll_results(p) end,
    'tournament', jsonb_build_object('id', t.id, 'name', t.name, 'slug', t.slug, 'logo_url', t.logo_url, 'competition_id', t.competition_id),
    'more', (select coalesce(jsonb_agg(jsonb_build_object('share_code', x.share_code, 'question', x.question) order by x.created_at desc), '[]'::jsonb)
             from (select * from public.tournament_polls x where x.tournament_id = p.tournament_id and x.id <> p.id and coalesce(x.is_visible, true) order by x.created_at desc limit 4) x)
  );
end $function$;

create or replace function public.skor_vote_poll(p_poll_id text, p_option_ids text[], p_session text default null, p_channel text default null)
returns jsonb language plpgsql security definer set search_path to '' as $function$
declare p public.tournament_polls; valid text[]; uid text := auth.uid()::text;
begin
  select * into p from public.tournament_polls where id::text = p_poll_id;
  if p.id is null or not coalesce(p.is_visible, true) then raise exception 'Poll not found'; end if;
  if not (coalesce(p.voting_open, true) and (p.closes_at is null or p.closes_at > now())) then raise exception 'Voting has closed'; end if;
  if uid is null and (not p.allow_guest_votes or coalesce(p_session, '') = '') then raise exception 'Sign in to vote in this poll'; end if;
  select array_agg(distinct x) into valid from unnest(p_option_ids) x
  where exists (select 1 from jsonb_array_elements(p.alternatives::jsonb) o where o->>'id' = x);
  if valid is null or array_length(valid, 1) = 0 then raise exception 'Choose an option'; end if;
  if not coalesce(p.allow_multiple, false) and array_length(valid, 1) > 1 then valid := valid[1:1]; end if;
  if uid is not null then
    insert into public.poll_votes (poll_id, tournament_id, user_id, user_email, selected_ids, session_id, is_guest, channel)
    values (p.id, p.tournament_id, uid, lower(nullif(auth.jwt()->>'email', '')), to_jsonb(valid), p_session, false, p_channel)
    on conflict (poll_id, user_id) where user_id is not null do update set selected_ids = excluded.selected_ids;
  else
    insert into public.poll_votes (poll_id, tournament_id, user_id, selected_ids, session_id, is_guest, channel)
    values (p.id, p.tournament_id, null, to_jsonb(valid), p_session, true, p_channel)
    on conflict (poll_id, session_id) where user_id is null and session_id is not null do update set selected_ids = excluded.selected_ids;
  end if;
  insert into public.poll_engagement_events (poll_id, tournament_id, event_type, channel, session_id, user_id)
  values (p.id, p.tournament_id, 'vote', p_channel, p_session, auth.uid());
  update public.tournament_polls set votes_count = (select count(*) from public.poll_votes v where v.poll_id = p.id) where id = p.id;
  return public.skor_public_poll(p.share_code, p_session);
end $function$;

create or replace function public.skor_track_poll_event(p_poll_id text, p_event text, p_session text default null, p_channel text default null, p_referrer text default null)
returns void language plpgsql security definer set search_path to '' as $function$
declare p public.tournament_polls;
begin
  if p_event not in ('view', 'share') then return; end if;
  select * into p from public.tournament_polls where id::text = p_poll_id;
  if p.id is null then return; end if;
  -- One view per device per poll per hour keeps refreshes from inflating reach.
  if p_event = 'view' and p_session is not null and exists (select 1 from public.poll_engagement_events e where e.poll_id = p.id and e.event_type = 'view'
        and e.session_id = p_session and e.created_at > now() - interval '1 hour') then return; end if;
  insert into public.poll_engagement_events (poll_id, tournament_id, event_type, channel, session_id, user_id, referrer)
  values (p.id, p.tournament_id, p_event, left(p_channel, 40), left(p_session, 80), auth.uid(), left(p_referrer, 300));
end $function$;

-- Organiser analytics for every poll in a tournament.
create or replace function public.skor_poll_analytics(p_tournament_id text)
returns jsonb language plpgsql stable security definer set search_path to '' as $function$
begin
  if auth.uid() is null or not private.can_manage_tournament(p_tournament_id) then raise exception 'Organiser access required' using errcode = '42501'; end if;
  return coalesce((select jsonb_agg(x order by x->>'created_at' desc) from (
    select jsonb_build_object(
      'id', p.id, 'share_code', p.share_code, 'question', p.question, 'poll_type', p.poll_type, 'created_at', p.created_at,
      'open', coalesce(p.voting_open, true) and (p.closes_at is null or p.closes_at > now()), 'is_visible', coalesce(p.is_visible, true),
      'show_results', coalesce(p.show_results, true), 'closes_at', p.closes_at, 'allow_guest_votes', p.allow_guest_votes,
      'views', (select count(*) from public.poll_engagement_events e where e.poll_id = p.id and e.event_type = 'view'),
      'reach', (select count(distinct coalesce(e.user_id::text, e.session_id)) from public.poll_engagement_events e where e.poll_id = p.id and e.event_type = 'view'),
      'votes', (select count(*) from public.poll_votes v where v.poll_id = p.id),
      'signed_in_votes', (select count(*) from public.poll_votes v where v.poll_id = p.id and not v.is_guest),
      'guest_votes', (select count(*) from public.poll_votes v where v.poll_id = p.id and v.is_guest),
      'shares', (select count(*) from public.poll_engagement_events e where e.poll_id = p.id and e.event_type = 'share'),
      'shares_by_channel', (select coalesce(jsonb_object_agg(ch, n), '{}'::jsonb) from (select coalesce(e.channel, 'other') ch, count(*) n from public.poll_engagement_events e where e.poll_id = p.id and e.event_type = 'share' group by 1) z),
      'votes_by_source', (select coalesce(jsonb_object_agg(ch, n), '{}'::jsonb) from (select coalesce(v.channel, 'direct') ch, count(*) n from public.poll_votes v where v.poll_id = p.id group by 1) z),
      'daily', (select coalesce(jsonb_agg(jsonb_build_object('day', d, 'views', vw, 'votes', vt) order by d), '[]'::jsonb) from (
                 select date_trunc('day', e.created_at)::date d, count(*) filter (where e.event_type = 'view') vw, count(*) filter (where e.event_type = 'vote') vt
                 from public.poll_engagement_events e where e.poll_id = p.id group by 1) z),
      'results', private.poll_results(p)) x
    from public.tournament_polls p where p.tournament_id = p_tournament_id) z), '[]'::jsonb);
end $function$;

revoke all on function private.poll_results(public.tournament_polls) from public, anon, authenticated;
grant execute on function public.skor_public_poll(text, text) to anon, authenticated;
grant execute on function public.skor_vote_poll(text, text[], text, text) to anon, authenticated;
grant execute on function public.skor_track_poll_event(text, text, text, text, text) to anon, authenticated;
revoke all on function public.skor_poll_analytics(text) from public, anon;
grant execute on function public.skor_poll_analytics(text) to authenticated;

-- Guests vote without an account (applied as a follow-up).
alter table public.poll_votes alter column user_id drop not null;
alter table public.poll_votes alter column user_email drop not null;

-- Organiser chooses whether fans may change their vote (applied as migration poll_vote_change_option).
alter table public.tournament_polls add column if not exists allow_vote_change boolean not null default false;
