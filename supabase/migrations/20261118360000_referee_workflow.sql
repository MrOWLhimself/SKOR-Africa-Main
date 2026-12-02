-- Referee workflow, end to end:
--  profile + onboarding (claims existing assignments) -> competition referee pool (invite / accept) -> match crews
--  (referee, assistants, fourth official, reserve, commissioner; accept / decline) -> match-day rights per competition
--  (view / cards and incidents / full) through the same event function as the Match Desk -> referee report
--  (draft / submitted / returned / verified) -> organiser rating -> stats, SKOR rating and rankings.
-- Assignment statuses: pending (waiting for the official), accepted, active (confirmed by the organiser),
-- completed (match finished), declined, revoked.

-- ---------- helpers ----------
create or replace function private.skor_ref_can_manage_t(p_tournament text) returns boolean
language sql stable security definer set search_path to '' as $$
  select auth.uid() is not null and (coalesce(public.is_admin(), false) or coalesce(public.skor_can_manage_tournament(p_tournament), false));
$$;

create or replace function private.skor_ref_me() returns public.referee_profiles
language sql stable security definer set search_path to '' as $$
  select rp.* from public.referee_profiles rp where rp.user_id = auth.uid()::text order by rp.created_at limit 1;
$$;

create or replace function private.skor_ref_my_email() returns text
language sql stable security definer set search_path to '' as $$
  select lower(coalesce(auth.jwt()->>'email', (select email from auth.users where id = auth.uid()), ''));
$$;

-- An assignment row belongs to the signed-in user (by account, email or linked profile).
create or replace function private.skor_ref_is_mine(a public.match_assignments) returns boolean
language sql stable security definer set search_path to '' as $$
  select auth.uid() is not null and (a.user_id = auth.uid()::text or (a.user_email is not null and lower(a.user_email) = private.skor_ref_my_email())
    or (a.referee_profile_id is not null and a.referee_profile_id = (select id from private.skor_ref_me())));
$$;

create or replace function private.skor_ref_live(p_status text) returns boolean
language sql immutable set search_path to '' as $$ select lower(coalesce(p_status, 'active')) in ('pending', 'accepted', 'active', 'completed'); $$;

-- ---------- schema ----------
create unique index if not exists referee_profiles_user_uq on public.referee_profiles (user_id) where user_id is not null;

alter table public.tournament_referees add column if not exists referee_profile_id text;
alter table public.tournament_referees add column if not exists user_id text;
alter table public.tournament_referees add column if not exists roles text[] not null default array['referee', 'assistant_referee'];
alter table public.tournament_referees add column if not exists responded_at timestamptz;
alter table public.tournament_referees add column if not exists updated_at timestamptz not null default now();
create unique index if not exists tournament_referees_profile_uq on public.tournament_referees (tournament_id, referee_profile_id) where referee_profile_id is not null;
create unique index if not exists tournament_referees_email_uq on public.tournament_referees (tournament_id, lower(email)) where email is not null and referee_profile_id is null;

create table if not exists public.tournament_referee_settings (
  tournament_id text primary key references public.tournaments(id) on delete cascade,
  match_rights text not null default 'view' check (match_rights in ('view', 'discipline', 'full')),
  require_acceptance boolean not null default true,
  reports_required boolean not null default true,
  ratings_enabled boolean not null default true,
  show_crew_publicly boolean not null default true,
  updated_by uuid, updated_at timestamptz not null default now()
);
alter table public.tournament_referee_settings enable row level security;
drop policy if exists tournament_referee_settings_read on public.tournament_referee_settings;
create policy tournament_referee_settings_read on public.tournament_referee_settings for select using (true);

-- One rating per official per match per rater (several officials can be rated for one match).
alter table public.referee_ratings drop constraint if exists referee_ratings_match_id_rated_by_key;
create unique index if not exists referee_ratings_match_official_rater_uq on public.referee_ratings (match_id, referee_profile_id, rated_by);

-- ---------- stats (fixed: only finished, not declined or replaced assignments count) ----------
create or replace function public.recalculate_referee_stats(p_referee_id text) returns void
language plpgsql security definer set search_path to 'public' as $$
declare a record; cards record; ratings record; finals integer; reports integer;
begin
  select count(*)::int total,
    count(*) filter (where ma.role in ('referee', 'centre_referee'))::int centre,
    count(*) filter (where ma.role in ('assistant_referee', 'assistant_referee_1', 'assistant_referee_2'))::int assistant,
    count(*) filter (where ma.role = 'fourth_official')::int fourth
  into a
  from public.match_assignments ma join public.matches m on m.id = ma.match_id
  where ma.referee_profile_id = p_referee_id and lower(coalesce(ma.status, '')) in ('active', 'accepted', 'completed') and lower(coalesce(m.status, '')) = 'completed';
  select coalesce(sum(case when lower(me.event_type) in ('yellow_card', 'yellow card') then 1 else 0 end), 0)::int yellows,
    coalesce(sum(case when lower(me.event_type) in ('red_card', 'red card', 'second_yellow_red') then 1 else 0 end), 0)::int reds,
    coalesce(sum(case when lower(me.event_type) in ('penalty_awarded', 'penalty awarded', 'penalty_goal', 'penalty_miss') then 1 else 0 end), 0)::int pens
  into cards
  from public.match_events me join public.match_assignments ma on ma.match_id = me.match_id join public.matches m on m.id = ma.match_id
  where ma.referee_profile_id = p_referee_id and ma.role in ('referee', 'centre_referee') and lower(coalesce(ma.status, '')) in ('active', 'accepted', 'completed') and lower(coalesce(m.status, '')) = 'completed';
  select coalesce(avg(overall), 0)::numeric(4, 2) avg_rating, count(*)::int cnt into ratings from public.referee_ratings where referee_profile_id = p_referee_id;
  select count(*)::int into finals from public.match_assignments ma join public.matches m on m.id = ma.match_id
  where ma.referee_profile_id = p_referee_id and lower(coalesce(ma.status, '')) in ('active', 'accepted', 'completed') and lower(coalesce(m.status, '')) = 'completed'
    and lower(coalesce(m.round_name, m.stage, '')) like '%final%' and lower(coalesce(m.round_name, m.stage, '')) not like '%semi%' and lower(coalesce(m.round_name, m.stage, '')) not like '%quarter%';
  select count(*)::int into reports from public.referee_match_reports where referee_profile_id = p_referee_id and status in ('submitted', 'verified');
  update public.referee_profiles rp set matches_officiated = coalesce(a.total, 0), centre_matches = coalesce(a.centre, 0), assistant_matches = coalesce(a.assistant, 0),
    fourth_official_matches = coalesce(a.fourth, 0), finals_officiated = coalesce(finals, 0), yellow_cards_issued = coalesce(cards.yellows, 0), red_cards_issued = coalesce(cards.reds, 0),
    penalties_awarded = coalesce(cards.pens, 0), completed_reports = reports, organizer_rating = coalesce(ratings.avg_rating, 0), rating_count = coalesce(ratings.cnt, 0),
    tournaments_officiated = (select count(distinct ma.tournament_id) from public.match_assignments ma where ma.referee_profile_id = p_referee_id and lower(coalesce(ma.status, '')) in ('active', 'accepted', 'completed')),
    skor_rating = round(least(10, greatest(0, (case when coalesce(ratings.cnt, 0) > 0 then ratings.avg_rating else 7 end) * 0.55 + least(coalesce(a.total, 0), 30) / 30.0 * 1.5
      + least(coalesce(finals, 0), 5) / 5.0 * 0.8 + least(reports, 20) / 20.0 * 1.15 - least(coalesce(rp.corrections_count, 0), 5) * 0.15 - least(coalesce(rp.verified_complaints, 0), 5) * 0.35))::numeric, 2),
    ranking_points = round((coalesce(a.total, 0) * 2 + coalesce(finals, 0) * 5 + coalesce(ratings.avg_rating, 0) * 3 + reports * 1.5 - coalesce(rp.verified_complaints, 0) * 5)::numeric, 2),
    updated_at = now()
  where rp.id = p_referee_id;
end $$;

-- Finished matches complete their crews (and refresh each official's stats through the assignment trigger).
create or replace function private.skor_ref_complete_crew() returns trigger
language plpgsql security definer set search_path to '' as $$
begin
  if lower(coalesce(new.status, '')) = 'completed' and lower(coalesce(old.status, '')) <> 'completed' then
    update public.match_assignments set status = 'completed', completed_at = now() where match_id = new.id and lower(coalesce(status, '')) in ('active', 'accepted');
  elsif lower(coalesce(old.status, '')) = 'completed' and lower(coalesce(new.status, '')) <> 'completed' then
    update public.match_assignments set status = 'active', completed_at = null where match_id = new.id and lower(coalesce(status, '')) = 'completed';
  end if;
  return new;
exception when others then return new;
end $$;
drop trigger if exists zz_skor_ref_complete_crew on public.matches;
create trigger zz_skor_ref_complete_crew after update of status on public.matches for each row execute function private.skor_ref_complete_crew();

-- Assignment notices also go out for invitations waiting to be accepted.
create or replace function private.capture_assignment_communication_event() returns trigger
language plpgsql security definer set search_path to '' as $$
declare v_match public.matches%rowtype;
begin
  if lower(coalesce(new.status, 'active')) in ('active', 'pending') and (tg_op = 'INSERT' or (old.user_email, old.role) is distinct from (new.user_email, new.role)
     or (lower(coalesce(old.status, '')) not in ('active', 'pending', 'accepted'))) then
    select * into v_match from public.matches where id = new.match_id;
    perform private.add_communication_event('official.match.assigned', 'official.assigned:' || new.id || ':' || extract(epoch from coalesce(new.created_at, now()))::bigint,
      jsonb_build_object('assignment_id', new.id, 'referee_profile_id', new.referee_profile_id, 'user_id', new.user_id, 'user_email', new.user_email, 'role', replace(new.role, '_', ' '),
        'home_team', v_match.home_team_name, 'away_team', v_match.away_team_name, 'match_date', v_match.match_date, 'match_time', v_match.match_time, 'venue', v_match.venue,
        'needs_response', lower(coalesce(new.status, '')) = 'pending', 'match_url', 'https://skor.africa/referee-dashboard'),
      new.tournament_id, v_match.competition_id, null, new.match_id);
  end if;
  return new;
end $$;

-- Public officiating history includes accepted assignments.
create or replace view public.public_referee_assignments as
  select ma.id, ma.match_id, ma.referee_profile_id, ma.role, ma.status, ma.completed_at, m.competition_id, m.tournament_id, m.match_date, m.home_team_name, m.away_team_name
  from public.match_assignments ma join public.matches m on m.id = ma.match_id
  where ma.referee_profile_id is not null and lower(coalesce(ma.status, 'active')) in ('active', 'accepted', 'completed')
    and ma.role in ('referee', 'centre_referee', 'assistant_referee_1', 'assistant_referee_2', 'fourth_official', 'reserve_official', 'match_commissioner');

-- ---------- 1. profile and onboarding ----------
-- Links assignments and pool entries made by account or email to the profile.
create or replace function private.skor_ref_claim(p_profile text) returns integer
language plpgsql security definer set search_path to '' as $$
declare n int := 0; em text := private.skor_ref_my_email();
begin
  update public.match_assignments set referee_profile_id = p_profile, user_id = coalesce(user_id, auth.uid()::text)
  where referee_profile_id is null and (user_id = auth.uid()::text or (em <> '' and lower(user_email) = em));
  get diagnostics n = row_count;
  update public.tournament_referees set referee_profile_id = p_profile, user_id = coalesce(user_id, auth.uid()::text), updated_at = now()
  where referee_profile_id is null and (user_id = auth.uid()::text or (em <> '' and lower(email) = em));
  return n;
end $$;

create or replace function public.skor_ref_save_profile(p jsonb) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare me public.referee_profiles; v_id text; claimed int;
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  if length(trim(coalesce(p->>'full_name', ''))) < 3 then raise exception 'Enter your full name'; end if;
  me := private.skor_ref_me();
  if me.id is null then
    insert into public.referee_profiles (id, user_id, email, full_name, created_by, is_public, is_verified, matches_officiated)
    values (gen_random_uuid()::text, auth.uid()::text, private.skor_ref_my_email(), trim(p->>'full_name'), auth.uid(), true, false, 0)
    returning id into v_id;
  else v_id := me.id; end if;
  update public.referee_profiles set
    full_name = trim(p->>'full_name'),
    phone = nullif(left(trim(coalesce(p->>'phone', '')), 30), ''), whatsapp = nullif(left(trim(coalesce(p->>'whatsapp', '')), 30), ''),
    photo_url = case when p->>'photo_url' ~ '^https://' then p->>'photo_url' else photo_url end,
    nationality = nullif(left(trim(coalesce(p->>'nationality', '')), 60), ''),
    badge_level = nullif(left(trim(coalesce(p->>'badge_level', '')), 40), ''),
    years_experience = nullif(p->>'years_experience', '')::numeric,
    sports = nullif(left(trim(coalesce(p->>'sports', '')), 200), ''),
    location_city = nullif(left(trim(coalesce(p->>'location_city', '')), 80), ''), location_state = nullif(left(trim(coalesce(p->>'location_state', '')), 80), ''),
    bio = nullif(left(trim(coalesce(p->>'bio', '')), 1200), ''), availability = nullif(left(trim(coalesce(p->>'availability', '')), 200), ''),
    association = nullif(left(trim(coalesce(p->>'association', '')), 120), ''), license_no = nullif(left(trim(coalesce(p->>'license_no', '')), 60), ''),
    is_public = coalesce((p->>'is_public')::boolean, true), updated_at = now()
  where id = v_id;
  -- A fan or player account that officiates becomes a referee account (other roles are kept).
  update public.app_users set role = 'referee' where id = auth.uid() and lower(coalesce(role, 'fan')) in ('fan', 'player', '');
  claimed := private.skor_ref_claim(v_id);
  perform public.recalculate_referee_stats(v_id);
  return jsonb_build_object('id', v_id, 'claimed_assignments', claimed);
end $$;

-- ---------- 2. competition pool ----------
create or replace function public.skor_ref_search(p_q text, p_tournament text default null) returns jsonb
language plpgsql stable security definer set search_path to '' as $$
declare q text := trim(coalesce(p_q, ''));
begin
  if p_tournament is not null and not private.skor_ref_can_manage_t(p_tournament) then raise exception 'Organisers only'; end if;
  if length(q) < 2 then return '[]'::jsonb; end if;
  return coalesce((select jsonb_agg(x) from (
    select jsonb_build_object('id', rp.id, 'full_name', rp.full_name, 'badge_level', rp.badge_level, 'association', rp.association, 'city', coalesce(rp.location_city, rp.location_state),
      'photo_url', rp.photo_url, 'matches', coalesce(rp.matches_officiated, 0), 'skor_rating', rp.skor_rating, 'verified', rp.is_verified,
      'in_pool', exists (select 1 from public.tournament_referees tr where tr.tournament_id = p_tournament and tr.referee_profile_id = rp.id and tr.status <> 'removed')) x
    from public.referee_profiles rp
    where rp.full_name ilike '%' || q || '%' or lower(rp.email) = lower(q) or regexp_replace(coalesce(rp.phone, ''), '\D', '', 'g') = regexp_replace(q, '\D', '', 'g') and length(regexp_replace(q, '\D', '', 'g')) >= 7
    order by rp.matches_officiated desc nulls last, rp.full_name limit 20) y), '[]'::jsonb);
end $$;

create or replace function public.skor_ref_pool(p_tournament text) returns jsonb
language plpgsql stable security definer set search_path to '' as $$
begin
  if not private.skor_ref_can_manage_t(p_tournament) then raise exception 'Organisers only'; end if;
  return jsonb_build_object(
    'settings', coalesce((select to_jsonb(s) - 'updated_by' from public.tournament_referee_settings s where s.tournament_id = p_tournament),
      jsonb_build_object('tournament_id', p_tournament, 'match_rights', 'view', 'require_acceptance', true, 'reports_required', true, 'ratings_enabled', true, 'show_crew_publicly', true)),
    'pool', coalesce((select jsonb_agg(jsonb_build_object('id', tr.id, 'status', tr.status, 'name', coalesce(rp.full_name, tr.name), 'email', tr.email, 'phone', tr.phone, 'roles', tr.roles,
        'referee_profile_id', tr.referee_profile_id, 'badge_level', rp.badge_level, 'photo_url', rp.photo_url, 'association', rp.association, 'skor_rating', rp.skor_rating,
        'matches_total', coalesce(rp.matches_officiated, 0),
        'matches_here', (select count(*) from public.match_assignments ma where ma.tournament_id = p_tournament and ma.referee_profile_id = tr.referee_profile_id and private.skor_ref_live(ma.status)),
        'created_at', tr.created_at) order by tr.status = 'removed', coalesce(rp.full_name, tr.name))
      from public.tournament_referees tr left join public.referee_profiles rp on rp.id = tr.referee_profile_id
      where tr.tournament_id = p_tournament and tr.status <> 'removed'), '[]'::jsonb));
end $$;

-- Queue one transactional email (sent by the communications queue every few minutes).
create or replace function private.skor_ref_queue_email(p_key text, p_email text, p_name text, p_template text, p_vars jsonb, p_tournament text) returns void
language plpgsql security definer set search_path to '' as $$
declare v_event uuid;
begin
  if p_email is null or p_email !~ '^[^\s@]+@[^\s@]+\.[^\s@]+$' then return; end if;
  insert into public.communication_events (event_key, idempotency_key, payload, actor_user_id, tournament_id, status, recipient_count)
  values (p_key, p_key || ':' || lower(p_email) || ':' || extract(epoch from now())::bigint, p_vars, auth.uid(), p_tournament, 'queued', 1)
  on conflict (idempotency_key) do nothing returning id into v_event;
  if v_event is null then return; end if;
  insert into public.communication_queue (event_id, channel, recipient_email, recipient_name, recipient_address, template_id, category, variables)
  values (v_event, 'email', lower(p_email), p_name, lower(p_email), p_template, 'transactional', p_vars || jsonb_build_object('recipient_name', coalesce(p_name, '')))
  on conflict do nothing;
end $$;

create or replace function public.skor_ref_pool_add(p_tournament text, p_profile text default null, p_email text default null, p_name text default null, p_phone text default null) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare rp public.referee_profiles; v_id uuid; em text := nullif(lower(trim(coalesce(p_email, ''))), ''); t record;
begin
  if not private.skor_ref_can_manage_t(p_tournament) then raise exception 'Organisers only'; end if;
  select id, name into t from public.tournaments where id = p_tournament;
  if p_profile is not null then
    select * into rp from public.referee_profiles where id = p_profile;
    if rp.id is null then raise exception 'Referee not found'; end if;
    select id into v_id from public.tournament_referees where tournament_id = p_tournament and referee_profile_id = rp.id;
    if v_id is not null then
      update public.tournament_referees set status = case when status in ('removed', 'declined') then 'invited' else status end, updated_at = now() where id = v_id;
    else
      insert into public.tournament_referees (tournament_id, name, email, phone, status, created_by, referee_profile_id, user_id)
      values (p_tournament, rp.full_name, rp.email, rp.phone, 'invited', auth.uid(), rp.id, rp.user_id) returning id into v_id;
    end if;
    if rp.user_id ~* '^[0-9a-f-]{36}$' then
      insert into public.app_notifications (user_id, type, title, body, action_url, entity_type, entity_id)
      values (rp.user_id::uuid, 'referee_invite', 'Referee invitation', coalesce(t.name, 'A competition') || ' wants you on its referee list.', '/referee-dashboard', 'tournament', p_tournament);
    end if;
  else
    if em is null or em !~ '^[^\s@]+@[^\s@]+\.[^\s@]+$' then raise exception 'Choose a referee or enter a valid email'; end if;
    select * into rp from public.referee_profiles where lower(email) = em limit 1;
    if rp.id is not null then return public.skor_ref_pool_add(p_tournament, rp.id, null, null, null); end if;
    select id into v_id from public.tournament_referees where tournament_id = p_tournament and lower(email) = em and referee_profile_id is null;
    if v_id is null then
      insert into public.tournament_referees (tournament_id, name, email, phone, status, created_by)
      values (p_tournament, coalesce(nullif(trim(p_name), ''), split_part(em, '@', 1)), em, nullif(trim(coalesce(p_phone, '')), ''), 'invited', auth.uid()) returning id into v_id;
    else update public.tournament_referees set status = 'invited', updated_at = now() where id = v_id; end if;
    -- Email invitation (sent by the communications queue).
    perform private.skor_ref_queue_email('referee.pool.invited', em, nullif(trim(p_name), ''), 'referee-pool-invite',
      jsonb_build_object('email', em, 'name', coalesce(nullif(trim(p_name), ''), ''), 'competition', coalesce(t.name, 'A SKOR competition'), 'join_url', 'https://skor.africa/referee/onboarding'), p_tournament);
  end if;
  return jsonb_build_object('id', v_id);
end $$;

create or replace function public.skor_ref_pool_remove(p_id uuid) returns void
language plpgsql security definer set search_path to '' as $$
declare tr public.tournament_referees;
begin
  select * into tr from public.tournament_referees where id = p_id;
  if tr.id is null then raise exception 'Not found'; end if;
  if not private.skor_ref_can_manage_t(tr.tournament_id) then raise exception 'Organisers only'; end if;
  update public.tournament_referees set status = 'removed', updated_at = now() where id = p_id;
end $$;

create or replace function public.skor_ref_pool_respond(p_id uuid, p_accept boolean) returns void
language plpgsql security definer set search_path to '' as $$
declare tr public.tournament_referees; me public.referee_profiles := private.skor_ref_me();
begin
  select * into tr from public.tournament_referees where id = p_id;
  if tr.id is null then raise exception 'Invitation not found'; end if;
  if not (tr.referee_profile_id = me.id or tr.user_id = auth.uid()::text or lower(tr.email) = private.skor_ref_my_email()) then raise exception 'This invitation is not yours'; end if;
  update public.tournament_referees set status = case when p_accept then 'active' else 'declined' end, responded_at = now(), updated_at = now(),
    referee_profile_id = coalesce(referee_profile_id, me.id), user_id = coalesce(user_id, auth.uid()::text) where id = p_id;
end $$;

create or replace function public.skor_ref_settings_save(p_tournament text, p jsonb) returns void
language plpgsql security definer set search_path to '' as $$
begin
  if not private.skor_ref_can_manage_t(p_tournament) then raise exception 'Organisers only'; end if;
  insert into public.tournament_referee_settings as s (tournament_id, match_rights, require_acceptance, reports_required, ratings_enabled, show_crew_publicly, updated_by, updated_at)
  values (p_tournament, case when p->>'match_rights' in ('view', 'discipline', 'full') then p->>'match_rights' else 'view' end, coalesce((p->>'require_acceptance')::boolean, true),
    coalesce((p->>'reports_required')::boolean, true), coalesce((p->>'ratings_enabled')::boolean, true), coalesce((p->>'show_crew_publicly')::boolean, true), auth.uid(), now())
  on conflict (tournament_id) do update set match_rights = excluded.match_rights, require_acceptance = excluded.require_acceptance, reports_required = excluded.reports_required,
    ratings_enabled = excluded.ratings_enabled, show_crew_publicly = excluded.show_crew_publicly, updated_by = excluded.updated_by, updated_at = now();
end $$;

-- ---------- 3. match crews ----------
create or replace function public.skor_ref_crew(p_match_id text) returns jsonb
language plpgsql stable security definer set search_path to '' as $$
declare m public.matches; can_manage boolean;
begin
  select * into m from public.matches where id = p_match_id;
  if m.id is null then return null; end if;
  can_manage := private.skor_ref_can_manage_t(m.tournament_id) or private.can_manage_match(p_match_id);
  if not can_manage and not exists (select 1 from public.match_assignments a where a.match_id = p_match_id and private.skor_ref_is_mine(a)) then raise exception 'Not allowed'; end if;
  return jsonb_build_object('match', jsonb_build_object('id', m.id, 'home', m.home_team_name, 'away', m.away_team_name, 'date', m.match_date, 'time', m.match_time, 'venue', m.venue, 'status', m.status, 'round', coalesce(m.round_name, m.stage)),
    'can_manage', can_manage,
    'crew', coalesce((select jsonb_agg(jsonb_build_object('id', a.id, 'role', a.role, 'status', lower(coalesce(a.status, 'active')), 'name', coalesce(rp.full_name, a.official_display_name, a.user_email),
        'referee_profile_id', a.referee_profile_id, 'email', case when can_manage then a.user_email end, 'badge_level', rp.badge_level, 'photo_url', rp.photo_url,
        'assigned_at', a.assigned_at, 'accepted_at', a.accepted_at, 'declined_at', a.declined_at, 'note', a.notes)
      order by array_position(array['referee', 'centre_referee', 'assistant_referee_1', 'assistant_referee_2', 'fourth_official', 'reserve_official', 'match_commissioner'], a.role), a.assigned_at desc)
      from public.match_assignments a left join public.referee_profiles rp on rp.id = a.referee_profile_id
      where a.match_id = p_match_id and lower(coalesce(a.status, 'active')) in ('pending', 'accepted', 'active', 'completed', 'declined')
        and not exists (select 1 from public.match_assignments b where b.match_id = a.match_id and b.role = a.role and b.assigned_at > a.assigned_at and lower(coalesce(b.status, '')) <> 'revoked')), '[]'::jsonb));
end $$;

create or replace function public.skor_ref_assign(p_match_id text, p_role text, p_profile text default null, p_email text default null, p_name text default null, p_note text default null) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare m public.matches; rp public.referee_profiles; s public.tournament_referee_settings; em text := nullif(lower(trim(coalesce(p_email, ''))), ''); v_id text; v_status text;
begin
  select * into m from public.matches where id = p_match_id;
  if m.id is null then raise exception 'Match not found'; end if;
  if not (private.skor_ref_can_manage_t(m.tournament_id) or private.can_manage_match(p_match_id)) then raise exception 'Organisers only'; end if;
  if p_role not in ('referee', 'assistant_referee_1', 'assistant_referee_2', 'fourth_official', 'reserve_official', 'match_commissioner') then raise exception 'Unknown official role'; end if;
  if p_profile is not null then
    select * into rp from public.referee_profiles where id = p_profile;
    if rp.id is null then raise exception 'Referee not found'; end if;
  elsif em is not null then
    if em !~ '^[^\s@]+@[^\s@]+\.[^\s@]+$' then raise exception 'Enter a valid email'; end if;
    select * into rp from public.referee_profiles where lower(email) = em limit 1;
  else raise exception 'Choose a referee or enter an email'; end if;
  if rp.id is not null and exists (select 1 from public.match_assignments a where a.match_id = p_match_id and a.referee_profile_id = rp.id and a.role <> p_role and lower(coalesce(a.status, '')) in ('pending', 'accepted', 'active')) then
    raise exception '% already has another role in this match', rp.full_name;
  end if;
  select * into s from public.tournament_referee_settings where tournament_id = m.tournament_id;
  v_status := case when coalesce(s.require_acceptance, true) then 'pending' else 'active' end;
  update public.match_assignments set status = 'revoked', revoked_at = now(), revoked_by = auth.uid(), replacement_reason = coalesce(p_note, 'Replaced by organiser')
  where match_id = p_match_id and role = p_role and lower(coalesce(status, '')) in ('pending', 'accepted', 'active');
  insert into public.match_assignments (id, match_id, competition_id, tournament_id, user_id, user_email, role, status, assigned_by, assigned_at, notes, referee_profile_id, official_display_name)
  values (gen_random_uuid()::text, p_match_id, m.competition_id, m.tournament_id, rp.user_id, coalesce(lower(rp.email), em), p_role, v_status, auth.uid(), now(), p_note, rp.id,
    coalesce(rp.full_name, nullif(trim(p_name), ''), split_part(em, '@', 1)))
  returning id into v_id;
  if p_role = 'referee' then update public.matches set referee_name = coalesce(rp.full_name, nullif(trim(p_name), ''), referee_name), updated_at = now() where id = p_match_id; end if;
  -- Keep the competition list up to date.
  if rp.id is not null and not exists (select 1 from public.tournament_referees tr where tr.tournament_id = m.tournament_id and tr.referee_profile_id = rp.id) then
    insert into public.tournament_referees (tournament_id, name, email, phone, status, created_by, referee_profile_id, user_id) values (m.tournament_id, rp.full_name, rp.email, rp.phone, 'active', auth.uid(), rp.id, rp.user_id);
  end if;
  if rp.user_id ~* '^[0-9a-f-]{36}$' then
    insert into public.app_notifications (user_id, type, title, body, action_url, entity_type, entity_id)
    values (rp.user_id::uuid, 'assignment', 'Match assignment', 'You are ' || replace(p_role, '_', ' ') || ' for ' || m.home_team_name || ' vs ' || m.away_team_name || coalesce(' on ' || m.match_date::text, '') || case when v_status = 'pending' then '. Please accept or decline.' else '.' end,
      '/referee-dashboard', 'match', p_match_id);
  end if;
  return jsonb_build_object('id', v_id, 'status', v_status);
end $$;

create or replace function public.skor_ref_unassign(p_assignment text, p_reason text default null) returns void
language plpgsql security definer set search_path to '' as $$
declare a public.match_assignments;
begin
  select * into a from public.match_assignments where id = p_assignment;
  if a.id is null then raise exception 'Not found'; end if;
  if not (private.skor_ref_can_manage_t(a.tournament_id) or private.can_manage_match(a.match_id)) then raise exception 'Organisers only'; end if;
  update public.match_assignments set status = 'revoked', revoked_at = now(), revoked_by = auth.uid(), replacement_reason = coalesce(p_reason, 'Removed by organiser') where id = p_assignment;
  if a.role in ('referee', 'centre_referee') then update public.matches set referee_name = null, updated_at = now() where id = a.match_id; end if;
end $$;

-- Crews for every fixture of a tournament (organiser grid).
create or replace function public.skor_ref_fixture_crews(p_tournament text) returns jsonb
language plpgsql stable security definer set search_path to '' as $$
begin
  if not private.skor_ref_can_manage_t(p_tournament) then raise exception 'Organisers only'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', m.id, 'home', m.home_team_name, 'away', m.away_team_name, 'date', m.match_date, 'time', m.match_time, 'venue', m.venue, 'status', m.status,
      'round', coalesce(m.round_name, m.stage), 'home_score', m.home_score, 'away_score', m.away_score,
      'crew', coalesce((select jsonb_agg(jsonb_build_object('id', a.id, 'role', a.role, 'status', lower(coalesce(a.status, 'active')), 'name', coalesce(rp.full_name, a.official_display_name, a.user_email), 'referee_profile_id', a.referee_profile_id))
        from public.match_assignments a left join public.referee_profiles rp on rp.id = a.referee_profile_id
        where a.match_id = m.id and lower(coalesce(a.status, 'active')) in ('pending', 'accepted', 'active', 'completed', 'declined')
          and not exists (select 1 from public.match_assignments b where b.match_id = a.match_id and b.role = a.role and b.assigned_at > a.assigned_at and lower(coalesce(b.status, '')) <> 'revoked')), '[]'::jsonb),
      'report', (select jsonb_build_object('id', r.id, 'status', r.status) from public.referee_match_reports r where r.match_id = m.id order by r.created_at desc limit 1))
    order by m.match_date nulls last, m.match_time nulls last, m.id)
    from public.matches m where m.tournament_id = p_tournament), '[]'::jsonb);
end $$;

-- ---------- 4. the official's side ----------
create or replace function public.skor_ref_respond(p_assignment text, p_accept boolean, p_note text default null) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare a public.match_assignments; me public.referee_profiles := private.skor_ref_me();
begin
  select * into a from public.match_assignments where id = p_assignment for update;
  if a.id is null then raise exception 'Assignment not found'; end if;
  if not private.skor_ref_is_mine(a) then raise exception 'This assignment is not yours'; end if;
  if lower(coalesce(a.status, '')) in ('revoked', 'completed') then raise exception 'This assignment can no longer be changed'; end if;
  update public.match_assignments set status = case when p_accept then 'accepted' else 'declined' end,
    accepted_at = case when p_accept then now() else accepted_at end, declined_at = case when p_accept then null else now() end,
    notes = coalesce(nullif(trim(p_note), ''), notes), user_id = coalesce(user_id, auth.uid()::text), referee_profile_id = coalesce(referee_profile_id, me.id)
  where id = a.id returning * into a;
  if a.assigned_by is not null then
    insert into public.app_notifications (user_id, type, title, body, action_url, entity_type, entity_id)
    select a.assigned_by, 'assignment_response', case when p_accept then 'Official accepted' else 'Official declined' end,
      coalesce(a.official_display_name, 'An official') || case when p_accept then ' accepted ' else ' declined ' end || replace(a.role, '_', ' ') || ' for ' || m.home_team_name || ' vs ' || m.away_team_name || coalesce(': ' || nullif(trim(p_note), ''), ''),
      '/organizer/competition?id=' || coalesce(m.competition_id, '') || '&section=referees', 'match', a.match_id
    from public.matches m where m.id = a.match_id;
  end if;
  return jsonb_build_object('id', a.id, 'status', a.status);
end $$;

-- Everything the referee dashboard shows.
create or replace function public.skor_ref_dashboard() returns jsonb
language plpgsql stable security definer set search_path to '' as $$
declare me public.referee_profiles := private.skor_ref_me(); em text := private.skor_ref_my_email(); v_rank int;
begin
  if auth.uid() is null then return null; end if;
  if me.id is not null and coalesce(me.is_public, true) then
    select 1 + count(*) into v_rank from public.referee_profiles o where coalesce(o.is_public, true) and coalesce(o.ranking_points, 0) > coalesce(me.ranking_points, 0);
  end if;
  return jsonb_build_object(
    'profile', case when me.id is not null then to_jsonb(me) - 'created_by' end,
    'rank', v_rank,
    'invites', coalesce((select jsonb_agg(jsonb_build_object('id', tr.id, 'status', tr.status, 'tournament_id', tr.tournament_id, 'tournament', t.name, 'logo', t.logo_url, 'created_at', tr.created_at) order by tr.created_at desc)
      from public.tournament_referees tr join public.tournaments t on t.id = tr.tournament_id
      where tr.status in ('invited', 'active') and (tr.referee_profile_id = me.id or tr.user_id = auth.uid()::text or (em <> '' and lower(tr.email) = em))), '[]'::jsonb),
    'assignments', coalesce((select jsonb_agg(jsonb_build_object('id', a.id, 'role', a.role, 'status', lower(coalesce(a.status, 'active')), 'match_id', m.id, 'home', m.home_team_name, 'away', m.away_team_name,
        'home_score', m.home_score, 'away_score', m.away_score, 'match_status', m.status, 'date', m.match_date, 'time', m.match_time, 'venue', m.venue, 'round', coalesce(m.round_name, m.stage),
        'tournament_id', m.tournament_id, 'tournament', t.name, 'competition_id', m.competition_id,
        'match_rights', coalesce(s.match_rights, 'view'), 'reports_required', coalesce(s.reports_required, true),
        'report', (select jsonb_build_object('id', r.id, 'status', r.status, 'return_note', r.return_note) from public.referee_match_reports r where r.match_id = m.id and r.referee_profile_id = coalesce(a.referee_profile_id, me.id) limit 1),
        'rating', (select round(avg(rr.overall)::numeric, 1) from public.referee_ratings rr where rr.match_id = m.id and rr.referee_profile_id = coalesce(a.referee_profile_id, me.id)),
        'crew', (select jsonb_agg(jsonb_build_object('role', b.role, 'name', coalesce(bp.full_name, b.official_display_name), 'status', lower(coalesce(b.status, '')))) from public.match_assignments b left join public.referee_profiles bp on bp.id = b.referee_profile_id
          where b.match_id = m.id and lower(coalesce(b.status, 'active')) in ('pending', 'accepted', 'active', 'completed')))
      order by m.match_date desc nulls last, m.match_time desc nulls last)
      from public.match_assignments a join public.matches m on m.id = a.match_id left join public.tournaments t on t.id = m.tournament_id
      left join public.tournament_referee_settings s on s.tournament_id = m.tournament_id
      where private.skor_ref_is_mine(a) and lower(coalesce(a.status, 'active')) in ('pending', 'accepted', 'active', 'completed', 'declined')), '[]'::jsonb));
end $$;

-- Is this user an official anywhere (for menus and the dashboard banner)?
create or replace function public.skor_ref_status() returns jsonb
language sql stable security definer set search_path to '' as $$
  select jsonb_build_object('has_profile', (select id from private.skor_ref_me()) is not null,
    'pending', (select count(*) from public.match_assignments a where private.skor_ref_is_mine(a) and lower(coalesce(a.status, '')) = 'pending'),
    'upcoming', (select count(*) from public.match_assignments a join public.matches m on m.id = a.match_id where private.skor_ref_is_mine(a) and lower(coalesce(a.status, 'active')) in ('pending', 'accepted', 'active') and lower(coalesce(m.status, '')) <> 'completed'),
    'reports_due', (select count(*) from public.match_assignments a join public.matches m on m.id = a.match_id where private.skor_ref_is_mine(a) and a.role in ('referee', 'centre_referee') and lower(coalesce(m.status, '')) = 'completed'
       and not exists (select 1 from public.referee_match_reports r where r.match_id = m.id and r.status in ('submitted', 'verified'))),
    'invites', (select count(*) from public.tournament_referees tr where tr.status = 'invited' and (tr.user_id = auth.uid()::text or lower(tr.email) = private.skor_ref_my_email() or tr.referee_profile_id = (select id from private.skor_ref_me()))));
$$;

-- ---------- 5. match-day rights ----------
-- May the signed-in official record this event type in this match? Centre referee or match commissioner, accepted/active,
-- and the competition allows it: discipline = cards, injuries and incidents; full = every Match Desk event.
create or replace function private.skor_ref_can_record(p_match_id text, p_event_type text) returns boolean
language sql stable security definer set search_path to '' as $$
  select exists (
    select 1 from public.match_assignments a join public.matches m on m.id = a.match_id
    left join public.tournament_referee_settings s on s.tournament_id = m.tournament_id
    where a.match_id = p_match_id and private.skor_ref_is_mine(a) and lower(coalesce(a.status, '')) in ('accepted', 'active')
      and a.role in ('referee', 'centre_referee', 'match_commissioner')
      and (coalesce(s.match_rights, 'view') = 'full'
        or (coalesce(s.match_rights, 'view') = 'discipline' and lower(coalesce(p_event_type, '')) in ('yellow_card', 'red_card', 'second_yellow_red', 'red_card_rescinded', 'injury', 'incident', 'foul'))));
$$;

-- The Match Desk event function also accepts officials the competition allows (same validation, same stats path).
do $$
declare d text; nd text;
begin
  select pg_get_functiondef('public.core_record_match_event_v1(text,text,text,text,text,text,text,integer,integer,jsonb,uuid)'::regprocedure) into d;
  if position('skor_ref_can_record' in d) = 0 then
    nd := regexp_replace(d, 'if\s+not\s+private\.can_manage_match\(p_match_id\)\s+and\s+not\s+private\.current_user_is_admin\(\)\s+then',
      'if not private.can_manage_match(p_match_id) and not private.current_user_is_admin() and not private.skor_ref_can_record(p_match_id, lower(trim(coalesce(p_event_type, '''')))) then');
    if nd = d then raise notice 'core_record_match_event_v1: permission check not found, referee recording stays off';
    else execute nd; end if;
  end if;
end $$;

-- The shared match operation (used by every Match Desk) lets those officials through for 'event' only:
-- starting, finishing, setting the result and reopening stay with the organiser.
do $$
declare d text; nd text;
begin
  select pg_get_functiondef('public.shared_match_operation_v1(text,text,jsonb)'::regprocedure) into d;
  if position('skor_ref_can_record' in d) = 0 then
    nd := regexp_replace(d, 'IF\s+NOT\s+private\.can_manage_match\(p_match_id\)\s+AND\s+NOT\s+private\.current_user_is_admin\(\)\s+THEN',
      'IF NOT private.can_manage_match(p_match_id) AND NOT private.current_user_is_admin() AND NOT (p_operation = ''event'' AND private.skor_ref_can_record(p_match_id, lower(trim(coalesce(p_payload->>''event_type'', ''''))))) THEN', 'i');
    if nd = d then raise notice 'shared_match_operation_v1: permission check not found, referee recording stays off';
    else execute nd; end if;
  end if;
end $$;

create or replace function public.skor_ref_match_console(p_match_id text) returns jsonb
language plpgsql stable security definer set search_path to '' as $$
declare m public.matches; a public.match_assignments; s public.tournament_referee_settings;
begin
  select * into m from public.matches where id = p_match_id;
  if m.id is null then raise exception 'Match not found'; end if;
  select * into a from public.match_assignments x where x.match_id = p_match_id and private.skor_ref_is_mine(x) and lower(coalesce(x.status, '')) in ('pending', 'accepted', 'active', 'completed') order by x.assigned_at desc limit 1;
  if a.id is null and not private.skor_ref_can_manage_t(m.tournament_id) then raise exception 'You are not an official in this match'; end if;
  select * into s from public.tournament_referee_settings where tournament_id = m.tournament_id;
  return jsonb_build_object(
    'match', jsonb_build_object('id', m.id, 'home', m.home_team_name, 'away', m.away_team_name, 'home_id', m.home_team_id, 'away_id', m.away_team_id, 'home_score', m.home_score, 'away_score', m.away_score,
      'status', m.status, 'date', m.match_date, 'time', m.match_time, 'venue', m.venue, 'round', coalesce(m.round_name, m.stage), 'tournament_id', m.tournament_id, 'locked', coalesce(m.locked, false)),
    'assignment', case when a.id is not null then jsonb_build_object('id', a.id, 'role', a.role, 'status', lower(coalesce(a.status, ''))) end,
    'rights', coalesce(s.match_rights, 'view'),
    'can_record', a.id is not null and lower(coalesce(a.status, '')) in ('accepted', 'active') and a.role in ('referee', 'centre_referee', 'match_commissioner') and coalesce(s.match_rights, 'view') <> 'view',
    'players', coalesce((select jsonb_agg(jsonb_build_object('id', tp.id, 'name', tp.display_name, 'team_id', tp.team_id, 'number', tp.jersey_number) order by tp.team_id, tp.jersey_number nulls last, tp.display_name)
      from public.tournament_players tp where tp.team_id in (m.home_team_id, m.away_team_id) and lower(coalesce(tp.status, 'approved')) not in ('rejected', 'removed', 'withdrawn')), '[]'::jsonb),
    'events', coalesce((select jsonb_agg(jsonb_build_object('id', e.id, 'type', e.event_type, 'minute', e.minute, 'team_id', e.team_id, 'player', e.player_name, 'related', e.related_player_name) order by e.minute nulls last, e.created_at)
      from public.match_events e where e.match_id = m.id and lower(e.event_type) in ('goal', 'penalty_goal', 'own_goal', 'penalty_miss', 'yellow_card', 'red_card', 'second_yellow_red', 'substitution', 'injury', 'incident')), '[]'::jsonb),
    'incidents', coalesce((select jsonb_agg(jsonb_build_object('id', i.id, 'type', i.incident_type, 'minute', i.minute, 'description', i.description, 'severity', i.severity) order by i.created_at)
      from public.match_official_incidents i where i.match_id = m.id), '[]'::jsonb));
end $$;

create or replace function public.skor_ref_add_incident(p_match_id text, p_type text, p_description text, p_minute int default null, p_severity text default 'normal', p_team text default null, p_player text default null) returns uuid
language plpgsql security definer set search_path to '' as $$
declare m public.matches; v_id uuid;
begin
  select * into m from public.matches where id = p_match_id;
  if m.id is null then raise exception 'Match not found'; end if;
  if not (private.skor_ref_can_manage_t(m.tournament_id) or exists (select 1 from public.match_assignments a where a.match_id = p_match_id and private.skor_ref_is_mine(a) and lower(coalesce(a.status, '')) in ('accepted', 'active', 'completed'))) then
    raise exception 'Only the match officials or organisers can add incidents';
  end if;
  if length(trim(coalesce(p_description, ''))) < 3 then raise exception 'Describe the incident'; end if;
  insert into public.match_official_incidents (match_id, competition_id, incident_type, minute, team_id, player_id, description, severity, visibility, created_by)
  values (p_match_id, m.competition_id, left(coalesce(nullif(trim(p_type), ''), 'other'), 40), p_minute, p_team, p_player, left(trim(p_description), 2000),
    case when upper(coalesce(p_severity, '')) in ('LOW', 'NORMAL', 'HIGH', 'CRITICAL') then upper(p_severity) else 'NORMAL' end, 'OFFICIALS', auth.uid())
  returning id into v_id;
  return v_id;
end $$;

-- ---------- 6. referee report ----------
create or replace function public.skor_ref_report(p_match_id text) returns jsonb
language plpgsql stable security definer set search_path to '' as $$
declare m public.matches; a public.match_assignments; r public.referee_match_reports; can_manage boolean;
begin
  select * into m from public.matches where id = p_match_id;
  if m.id is null then raise exception 'Match not found'; end if;
  can_manage := private.skor_ref_can_manage_t(m.tournament_id);
  select * into a from public.match_assignments x where x.match_id = p_match_id and private.skor_ref_is_mine(x) and x.role in ('referee', 'centre_referee') and lower(coalesce(x.status, '')) in ('accepted', 'active', 'completed') order by x.assigned_at desc limit 1;
  if a.id is null and not can_manage then raise exception 'Only the match referee or the organiser can open this report'; end if;
  select * into r from public.referee_match_reports x where x.match_id = p_match_id and (a.id is null or x.referee_profile_id = a.referee_profile_id) order by x.created_at desc limit 1;
  return jsonb_build_object('can_manage', can_manage, 'can_edit', a.id is not null and (r.id is null or r.status in ('draft', 'returned')),
    'match', jsonb_build_object('id', m.id, 'home', m.home_team_name, 'away', m.away_team_name, 'home_score', m.home_score, 'away_score', m.away_score, 'status', m.status,
      'date', m.match_date, 'time', m.match_time, 'venue', m.venue, 'round', coalesce(m.round_name, m.stage), 'tournament_id', m.tournament_id,
      'tournament', (select name from public.tournaments where id = m.tournament_id)),
    'report', case when r.id is not null then to_jsonb(r) end,
    'summary', jsonb_build_object(
      'yellow', (select count(*) from public.match_events e where e.match_id = m.id and lower(e.event_type) = 'yellow_card'),
      'red', (select count(*) from public.match_events e where e.match_id = m.id and lower(e.event_type) in ('red_card', 'second_yellow_red')),
      'penalties', (select count(*) from public.match_events e where e.match_id = m.id and lower(e.event_type) in ('penalty_goal', 'penalty_miss', 'penalty_awarded')),
      'cards', coalesce((select jsonb_agg(jsonb_build_object('type', e.event_type, 'minute', e.minute, 'player', e.player_name, 'team', case when e.team_id = m.home_team_id then m.home_team_name else m.away_team_name end) order by e.minute nulls last)
        from public.match_events e where e.match_id = m.id and lower(e.event_type) in ('yellow_card', 'red_card', 'second_yellow_red')), '[]'::jsonb),
      'incidents', coalesce((select jsonb_agg(jsonb_build_object('type', i.incident_type, 'minute', i.minute, 'description', i.description, 'severity', i.severity) order by i.created_at) from public.match_official_incidents i where i.match_id = m.id), '[]'::jsonb)),
    'crew', coalesce((select jsonb_agg(jsonb_build_object('role', b.role, 'name', coalesce(bp.full_name, b.official_display_name))) from public.match_assignments b left join public.referee_profiles bp on bp.id = b.referee_profile_id
      where b.match_id = m.id and lower(coalesce(b.status, '')) in ('accepted', 'active', 'completed')), '[]'::jsonb));
end $$;

create or replace function public.skor_ref_report_save(p_match_id text, p jsonb, p_submit boolean default false) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare m public.matches; a public.match_assignments; r public.referee_match_reports; me public.referee_profiles := private.skor_ref_me(); v_id text; y int; rd int; pn int;
begin
  select * into m from public.matches where id = p_match_id;
  if m.id is null then raise exception 'Match not found'; end if;
  if me.id is null then raise exception 'Create your referee profile first'; end if;
  select * into a from public.match_assignments x where x.match_id = p_match_id and private.skor_ref_is_mine(x) and x.role in ('referee', 'centre_referee') and lower(coalesce(x.status, '')) in ('accepted', 'active', 'completed') order by x.assigned_at desc limit 1;
  if a.id is null then raise exception 'Only the match referee can write this report'; end if;
  select * into r from public.referee_match_reports where match_id = p_match_id and referee_profile_id = me.id;
  if r.id is not null and r.status not in ('draft', 'returned') then raise exception 'This report has been submitted and can no longer be edited'; end if;
  select count(*) filter (where lower(event_type) = 'yellow_card'), count(*) filter (where lower(event_type) in ('red_card', 'second_yellow_red')), count(*) filter (where lower(event_type) in ('penalty_goal', 'penalty_miss', 'penalty_awarded'))
    into y, rd, pn from public.match_events where match_id = p_match_id;
  if r.id is null then
    insert into public.referee_match_reports (id, match_id, tournament_id, competition_id, referee_profile_id, assignment_id, status, created_by, created_at)
    values (gen_random_uuid()::text, p_match_id, m.tournament_id, m.competition_id, me.id, a.id, 'draft', auth.uid(), now()) returning * into r;
  end if;
  update public.referee_match_reports set
    final_home_score = coalesce(nullif(p->>'final_home_score', '')::int, m.home_score), final_away_score = coalesce(nullif(p->>'final_away_score', '')::int, m.away_score),
    yellow_cards = coalesce(nullif(p->>'yellow_cards', '')::int, y), red_cards = coalesce(nullif(p->>'red_cards', '')::int, rd), penalties_awarded = coalesce(nullif(p->>'penalties_awarded', '')::int, pn),
    pitch_condition = left(p->>'pitch_condition', 60), weather = left(p->>'weather', 60), attendance = nullif(p->>'attendance', '')::int, kickoff_delay_minutes = nullif(p->>'kickoff_delay_minutes', '')::int,
    match_interruptions = left(p->>'match_interruptions', 2000), incidents = left(p->>'incidents', 4000), disciplinary_notes = left(p->>'disciplinary_notes', 4000),
    protest_incident_notes = left(p->>'protest_incident_notes', 2000), referee_comments = left(p->>'referee_comments', 4000), additional_notes = left(p->>'additional_notes', 2000),
    event_summary = jsonb_build_object('yellow', y, 'red', rd, 'penalties', pn, 'score', jsonb_build_array(m.home_score, m.away_score)),
    status = case when p_submit then 'submitted' else 'draft' end, submitted_at = case when p_submit then now() else submitted_at end, submitted_by = case when p_submit then auth.uid() else submitted_by end,
    return_note = case when p_submit then null else return_note end, updated_at = now()
  where id = r.id returning id into v_id;
  if p_submit then
    insert into public.app_notifications (user_id, type, title, body, action_url, entity_type, entity_id)
    select t.created_by, 'referee_report', 'Referee report submitted', coalesce(me.full_name, 'The referee') || ' submitted the report for ' || m.home_team_name || ' vs ' || m.away_team_name || '.',
      '/organizer/competition?id=' || coalesce(m.competition_id, '') || '&section=referees', 'match', m.id
    from public.tournaments t where t.id = m.tournament_id and t.created_by is not null;
  end if;
  return jsonb_build_object('id', v_id, 'status', case when p_submit then 'submitted' else 'draft' end);
end $$;

create or replace function public.skor_ref_report_review(p_report text, p_accept boolean, p_note text default null) returns void
language plpgsql security definer set search_path to '' as $$
declare r public.referee_match_reports; rp public.referee_profiles; m public.matches;
begin
  select * into r from public.referee_match_reports where id = p_report;
  if r.id is null then raise exception 'Report not found'; end if;
  if not private.skor_ref_can_manage_t(r.tournament_id) then raise exception 'Organisers only'; end if;
  if r.status <> 'submitted' then raise exception 'Only submitted reports can be reviewed'; end if;
  if not p_accept and length(trim(coalesce(p_note, ''))) < 3 then raise exception 'Say what needs changing'; end if;
  update public.referee_match_reports set status = case when p_accept then 'verified' else 'returned' end,
    verified_at = case when p_accept then now() end, verified_by = case when p_accept then auth.uid() end, accepted_at = case when p_accept then now() end, accepted_by = case when p_accept then auth.uid() end,
    returned_by = case when p_accept then null else auth.uid() end, return_note = case when p_accept then null else trim(p_note) end, updated_at = now()
  where id = p_report;
  select * into rp from public.referee_profiles where id = r.referee_profile_id;
  select * into m from public.matches where id = r.match_id;
  if rp.user_id ~* '^[0-9a-f-]{36}$' then
    insert into public.app_notifications (user_id, type, title, body, action_url, entity_type, entity_id)
    values (rp.user_id::uuid, 'referee_report', case when p_accept then 'Report accepted' else 'Report returned' end,
      'Your report for ' || m.home_team_name || ' vs ' || m.away_team_name || case when p_accept then ' was accepted.' else ' needs changes: ' || trim(p_note) end,
      '/referee/report/' || r.match_id, 'match', r.match_id);
  end if;
end $$;

-- ---------- 7. ratings ----------
create or replace function public.skor_ref_rate(p_match_id text, p_profile text, p jsonb) returns void
language plpgsql security definer set search_path to '' as $$
declare m public.matches; sc numeric[]; o numeric;
begin
  select * into m from public.matches where id = p_match_id;
  if m.id is null then raise exception 'Match not found'; end if;
  if not private.skor_ref_can_manage_t(m.tournament_id) then raise exception 'Organisers only'; end if;
  if lower(coalesce(m.status, '')) <> 'completed' then raise exception 'Rate officials after the match is completed'; end if;
  if not exists (select 1 from public.match_assignments a where a.match_id = p_match_id and a.referee_profile_id = p_profile and lower(coalesce(a.status, '')) in ('accepted', 'active', 'completed')) then
    raise exception 'This official was not in the match crew';
  end if;
  sc := array[least(10, greatest(1, coalesce((p->>'match_control')::numeric, 7))), least(10, greatest(1, coalesce((p->>'consistency')::numeric, 7))),
    least(10, greatest(1, coalesce((p->>'communication')::numeric, 7))), least(10, greatest(1, coalesce((p->>'reporting')::numeric, 7))), least(10, greatest(1, coalesce((p->>'professionalism')::numeric, 7)))];
  o := round((sc[1] + sc[2] + sc[3] + sc[4] + sc[5]) / 5.0, 2);
  insert into public.referee_ratings (id, match_id, referee_profile_id, tournament_id, rated_by, match_control, consistency, communication, reporting, professionalism, overall, notes, created_at)
  values (gen_random_uuid()::text, p_match_id, p_profile, m.tournament_id, auth.uid(), sc[1], sc[2], sc[3], sc[4], sc[5], o, left(p->>'notes', 1000), now())
  on conflict (match_id, referee_profile_id, rated_by) do update set match_control = excluded.match_control, consistency = excluded.consistency, communication = excluded.communication,
    reporting = excluded.reporting, professionalism = excluded.professionalism, overall = excluded.overall, notes = excluded.notes;
end $$;

-- Organiser: reports and ratings for completed matches of a tournament.
create or replace function public.skor_ref_reviews(p_tournament text) returns jsonb
language plpgsql stable security definer set search_path to '' as $$
begin
  if not private.skor_ref_can_manage_t(p_tournament) then raise exception 'Organisers only'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('match_id', m.id, 'home', m.home_team_name, 'away', m.away_team_name, 'home_score', m.home_score, 'away_score', m.away_score, 'date', m.match_date,
      'report', (select jsonb_build_object('id', r.id, 'status', r.status, 'submitted_at', r.submitted_at, 'referee', rp.full_name) from public.referee_match_reports r left join public.referee_profiles rp on rp.id = r.referee_profile_id where r.match_id = m.id order by r.created_at desc limit 1),
      'officials', coalesce((select jsonb_agg(jsonb_build_object('referee_profile_id', a.referee_profile_id, 'name', coalesce(rp.full_name, a.official_display_name), 'role', a.role,
          'my_rating', (select to_jsonb(rr) - 'rated_by' from public.referee_ratings rr where rr.match_id = m.id and rr.referee_profile_id = a.referee_profile_id and rr.rated_by = auth.uid())))
        from public.match_assignments a left join public.referee_profiles rp on rp.id = a.referee_profile_id
        where a.match_id = m.id and lower(coalesce(a.status, '')) in ('accepted', 'active', 'completed')), '[]'::jsonb))
    order by m.match_date desc nulls last)
    from public.matches m where m.tournament_id = p_tournament and lower(coalesce(m.status, '')) = 'completed'
      and exists (select 1 from public.match_assignments a where a.match_id = m.id and lower(coalesce(a.status, '')) in ('accepted', 'active', 'completed'))), '[]'::jsonb);
end $$;

-- ---------- 8. public crew on the match page ----------
create or replace function public.skor_ref_public_crew(p_match_id text) returns jsonb
language sql stable security definer set search_path to '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('role', a.role, 'name', coalesce(rp.full_name, a.official_display_name), 'referee_profile_id', case when coalesce(rp.is_public, false) then rp.id end, 'badge_level', rp.badge_level)
    order by array_position(array['referee', 'centre_referee', 'assistant_referee_1', 'assistant_referee_2', 'fourth_official', 'reserve_official', 'match_commissioner'], a.role)), '[]'::jsonb)
  from public.match_assignments a join public.matches m on m.id = a.match_id left join public.referee_profiles rp on rp.id = a.referee_profile_id
  left join public.tournament_referee_settings s on s.tournament_id = m.tournament_id
  where a.match_id = p_match_id and lower(coalesce(a.status, '')) in ('accepted', 'active', 'completed') and coalesce(s.show_crew_publicly, true);
$$;

-- ---------- communications ----------
insert into public.email_templates (id, name, category, audience, trigger_event, subject_template, description, status, is_transactional, preheader_template, title_template, body_template, button_label_template, button_url_template, variables, channels)
values ('referee-pool-invite', 'Referee invitation', 'officials', 'referees', 'referee.pool.invited', '{{competition}} wants you as a referee', 'Invitation to join a competition''s referee list.', 'active', true,
  'Join the referee list on SKOR Africa', 'You are invited to officiate', '{{competition}} has added you to its referee list on SKOR Africa. Create your free referee profile to accept, see your match assignments and file your reports.',
  'Create my referee profile', '{{join_url}}', '["email","competition","join_url","name"]'::jsonb, '["email"]'::jsonb)
on conflict (id) do update set subject_template = excluded.subject_template, body_template = excluded.body_template, button_url_template = excluded.button_url_template, status = 'active', updated_at = now();
-- ---------- grants ----------
grant execute on function public.skor_ref_save_profile(jsonb) to authenticated;
grant execute on function public.skor_ref_search(text, text) to authenticated;
grant execute on function public.skor_ref_pool(text) to authenticated;
grant execute on function public.skor_ref_pool_add(text, text, text, text, text) to authenticated;
grant execute on function public.skor_ref_pool_remove(uuid) to authenticated;
grant execute on function public.skor_ref_pool_respond(uuid, boolean) to authenticated;
grant execute on function public.skor_ref_settings_save(text, jsonb) to authenticated;
grant execute on function public.skor_ref_crew(text) to authenticated;
grant execute on function public.skor_ref_assign(text, text, text, text, text, text) to authenticated;
grant execute on function public.skor_ref_unassign(text, text) to authenticated;
grant execute on function public.skor_ref_fixture_crews(text) to authenticated;
grant execute on function public.skor_ref_respond(text, boolean, text) to authenticated;
grant execute on function public.skor_ref_dashboard() to authenticated;
grant execute on function public.skor_ref_status() to authenticated;
grant execute on function public.skor_ref_match_console(text) to authenticated;
grant execute on function public.skor_ref_add_incident(text, text, text, int, text, text, text) to authenticated;
grant execute on function public.skor_ref_report(text) to authenticated;
grant execute on function public.skor_ref_report_save(text, jsonb, boolean) to authenticated;
grant execute on function public.skor_ref_report_review(text, boolean, text) to authenticated;
grant execute on function public.skor_ref_rate(text, text, jsonb) to authenticated;
grant execute on function public.skor_ref_reviews(text) to authenticated;
grant execute on function public.skor_ref_public_crew(text) to anon, authenticated;
revoke execute on function private.skor_ref_can_record(text, text) from public, anon;

-- Existing officials: refresh stats for any linked profiles.
do $$ declare r record; begin for r in select id from public.referee_profiles loop perform public.recalculate_referee_stats(r.id); end loop; end $$;
