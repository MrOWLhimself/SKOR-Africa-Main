-- Match officials, part 2:
--  * referees' associations: workspace, membership roll, grades, staff roles (admin, secretary, assessor)
--  * licences verified by the association (private evidence), expiry
--  * matches officiated outside SKOR: details, private proof, organiser confirmation by email (one tap, no account),
--    association / admin review, trust levels; each outside competition becomes a SKOR competition lead
--  * referee assessors (match assessments, private) and match commissioners (commissioner report)
--  * yearly season assessment per member (fitness, exam, practical, CPD, grade decision)
--  * stats and SKOR rating: confirmed outside matches count; assessor marks weigh more than organiser ratings

-- ---------- schema ----------
alter table public.referee_profiles add column if not exists official_roles text[] not null default array['referee'];
alter table public.referee_profiles add column if not exists commissioner_matches integer not null default 0;
alter table public.referee_profiles add column if not exists assessments_done integer not null default 0;
alter table public.referee_profiles add column if not exists external_matches_total integer not null default 0;
alter table public.referee_profiles add column if not exists external_matches_confirmed integer not null default 0;
alter table public.referee_profiles add column if not exists assessment_avg numeric(4, 2);
alter table public.referee_profiles add column if not exists assessment_count integer not null default 0;

create table if not exists public.referee_associations (
  id uuid primary key default gen_random_uuid(),
  name text not null, short_name text, slug text unique not null,
  country text default 'Nigeria', state text, logo_url text, email text, phone text, website text,
  grades text[] not null default array['Grassroots', 'Class 3', 'Class 2', 'Class 1', 'State', 'National', 'FIFA'],
  fitness_test text default 'Annual fitness test', season_starts_month int not null default 1,
  status text not null default 'active' check (status in ('active', 'paused')),
  created_by uuid default auth.uid(), created_at timestamptz not null default now()
);
alter table public.referee_associations enable row level security;
drop policy if exists referee_associations_read on public.referee_associations;
create policy referee_associations_read on public.referee_associations for select using (status = 'active' or coalesce(public.is_admin(), false));

create table if not exists public.referee_association_members (
  id uuid primary key default gen_random_uuid(),
  association_id uuid not null references public.referee_associations(id) on delete cascade,
  referee_profile_id text references public.referee_profiles(id) on delete cascade,
  user_id text, email text,
  role text not null default 'member' check (role in ('member', 'admin', 'secretary', 'assessor')),
  status text not null default 'pending' check (status in ('invited', 'pending', 'active', 'suspended', 'left')),
  member_no text, grade text, joined_at timestamptz not null default now(), approved_by uuid, approved_at timestamptz, updated_at timestamptz not null default now()
);
create unique index if not exists referee_assoc_members_profile_uq on public.referee_association_members (association_id, referee_profile_id) where referee_profile_id is not null;
create unique index if not exists referee_assoc_members_user_uq on public.referee_association_members (association_id, user_id) where referee_profile_id is null and user_id is not null;
alter table public.referee_association_members enable row level security;

create table if not exists public.referee_licences (
  id uuid primary key default gen_random_uuid(),
  referee_profile_id text not null references public.referee_profiles(id) on delete cascade,
  association_id uuid references public.referee_associations(id) on delete set null,
  licence_no text, grade text, issued_on date, expires_on date, document_path text,
  status text not null default 'pending' check (status in ('pending', 'verified', 'rejected')),
  review_note text, verified_by uuid, verified_at timestamptz, created_at timestamptz not null default now()
);
create index if not exists referee_licences_profile_idx on public.referee_licences (referee_profile_id, created_at desc);
alter table public.referee_licences enable row level security;

create table if not exists public.competition_leads (
  id uuid primary key default gen_random_uuid(),
  lead_key text unique not null,
  competition_name text not null, competition_level text, location_city text, location_state text,
  organiser_name text, organiser_email text, organiser_phone text,
  referee_count integer not null default 0, match_count integer not null default 0,
  first_reported_at timestamptz not null default now(), last_reported_at timestamptz not null default now(),
  status text not null default 'new' check (status in ('new', 'contacted', 'demo', 'joined', 'not_interested', 'opted_out')),
  intro_sent_at timestamptz, confirmed_by_organiser boolean not null default false, opted_out boolean not null default false,
  joined_tournament_id text, notes text, owner_user uuid, updated_at timestamptz not null default now()
);
alter table public.competition_leads enable row level security;

create table if not exists public.referee_external_matches (
  id uuid primary key default gen_random_uuid(),
  referee_profile_id text not null references public.referee_profiles(id) on delete cascade,
  role text not null default 'referee' check (role in ('referee', 'assistant_referee', 'fourth_official', 'match_commissioner', 'referee_assessor', 'reserve_official')),
  match_date date not null, home_team text not null, away_team text not null, home_score int, away_score int, venue text,
  competition_name text not null, competition_level text, round text, location_city text, location_state text,
  organiser_name text, organiser_email text, organiser_phone text, contact_consent boolean not null default false,
  notes text,
  status text not null default 'self_reported' check (status in ('self_reported', 'evidence', 'confirmed', 'rejected')),
  confirm_token_hash text, confirm_sent_at timestamptz, confirm_send_count int not null default 0,
  confirmed_at timestamptz, confirmed_by_type text, confirmed_by uuid, review_note text,
  lead_id uuid references public.competition_leads(id) on delete set null,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create index if not exists referee_external_matches_profile_idx on public.referee_external_matches (referee_profile_id, match_date desc);
create unique index if not exists referee_external_matches_token_uq on public.referee_external_matches (confirm_token_hash) where confirm_token_hash is not null;
alter table public.referee_external_matches enable row level security;

create table if not exists public.referee_external_documents (
  id uuid primary key default gen_random_uuid(),
  external_match_id uuid not null references public.referee_external_matches(id) on delete cascade,
  path text not null, file_name text, kind text not null default 'other' check (kind in ('appointment', 'report', 'team_sheet', 'photo', 'other')),
  created_at timestamptz not null default now()
);
alter table public.referee_external_documents enable row level security;

create table if not exists public.match_assessments (
  id uuid primary key default gen_random_uuid(),
  match_id text not null references public.matches(id) on delete cascade,
  tournament_id text,
  assessor_profile_id text not null references public.referee_profiles(id) on delete cascade,
  official_profile_id text not null references public.referee_profiles(id) on delete cascade,
  official_role text,
  scores jsonb not null default '{}'::jsonb, overall numeric(4, 2),
  key_incidents text, development_points text,
  status text not null default 'draft' check (status in ('draft', 'submitted')),
  submitted_at timestamptz, created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  unique (match_id, assessor_profile_id, official_profile_id)
);
alter table public.match_assessments enable row level security;

create table if not exists public.commissioner_reports (
  id uuid primary key default gen_random_uuid(),
  match_id text not null references public.matches(id) on delete cascade,
  tournament_id text,
  commissioner_profile_id text not null references public.referee_profiles(id) on delete cascade,
  payload jsonb not null default '{}'::jsonb,
  recommendation text not null default 'no_action' check (recommendation in ('no_action', 'warning', 'disciplinary')),
  status text not null default 'draft' check (status in ('draft', 'submitted', 'returned', 'verified')),
  return_note text, submitted_at timestamptz, reviewed_by uuid, reviewed_at timestamptz,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  unique (match_id, commissioner_profile_id)
);
alter table public.commissioner_reports enable row level security;

create table if not exists public.referee_season_assessments (
  id uuid primary key default gen_random_uuid(),
  association_id uuid not null references public.referee_associations(id) on delete cascade,
  referee_profile_id text not null references public.referee_profiles(id) on delete cascade,
  season text not null,
  fitness_result text, fitness_passed boolean, exam_score numeric(5, 2), cpd_sessions int not null default 0,
  practical_avg numeric(4, 2), matches_count int,
  decision text not null default 'pending' check (decision in ('pending', 'promote', 'retain', 'demote')),
  grade_before text, grade_after text, notes text, decided_by uuid, decided_at timestamptz,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  unique (association_id, referee_profile_id, season)
);
alter table public.referee_season_assessments enable row level security;

-- Private bucket for licences and outside-match proof. Files live under <user id>/...
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('official-evidence', 'official-evidence', false, 10485760, array['application/pdf', 'image/jpeg', 'image/png', 'image/webp', 'image/heic'])
on conflict (id) do nothing;

-- ---------- helpers ----------
create or replace function private.skor_assoc_role(p_assoc uuid) returns text
language sql stable security definer set search_path to '' as $$
  select case when coalesce(public.is_admin(), false) then 'admin' else (
    select m.role from public.referee_association_members m
    where m.association_id = p_assoc and m.status = 'active' and (m.user_id = auth.uid()::text or m.referee_profile_id = (select id from private.skor_ref_me()))
    order by array_position(array['admin', 'secretary', 'assessor', 'member'], m.role) limit 1) end;
$$;
create or replace function private.skor_assoc_staff(p_assoc uuid, p_roles text[] default array['admin', 'secretary']) returns boolean
language sql stable security definer set search_path to '' as $$ select coalesce(private.skor_assoc_role(p_assoc) = any(p_roles), false); $$;

-- Staff of any association the referee belongs to.
create or replace function private.skor_assoc_staff_of(p_profile text, p_roles text[] default array['admin', 'secretary']) returns boolean
language sql stable security definer set search_path to '' as $$
  select coalesce(public.is_admin(), false) or exists (select 1 from public.referee_association_members m where m.referee_profile_id = p_profile and m.status in ('active', 'pending') and private.skor_assoc_staff(m.association_id, p_roles));
$$;

-- Evidence files: the owner (folder = user id), SKOR admins and staff of the owner's associations.
create or replace function private.skor_evidence_can_read(p_name text) returns boolean
language sql stable security definer set search_path to '' as $$
  select auth.uid() is not null and (split_part(p_name, '/', 1) = auth.uid()::text or coalesce(public.is_admin(), false)
    or exists (select 1 from public.referee_profiles rp where rp.user_id = split_part(p_name, '/', 1) and private.skor_assoc_staff_of(rp.id, array['admin', 'secretary', 'assessor'])));
$$;
drop policy if exists official_evidence_owner_insert on storage.objects;
create policy official_evidence_owner_insert on storage.objects for insert to authenticated with check (bucket_id = 'official-evidence' and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists official_evidence_read on storage.objects;
create policy official_evidence_read on storage.objects for select to authenticated using (bucket_id = 'official-evidence' and private.skor_evidence_can_read(name));
drop policy if exists official_evidence_owner_delete on storage.objects;
create policy official_evidence_owner_delete on storage.objects for delete to authenticated using (bucket_id = 'official-evidence' and (storage.foldername(name))[1] = auth.uid()::text);

-- ---------- stats and rating (extends v286) ----------
create or replace function public.recalculate_referee_stats(p_referee_id text) returns void
language plpgsql security definer set search_path to 'public' as $$
declare a record; cards record; ratings record; finals integer; reports integer; ext record; asm record; comm int; done int; base numeric;
begin
  select count(*)::int total,
    count(*) filter (where ma.role in ('referee', 'centre_referee'))::int centre,
    count(*) filter (where ma.role in ('assistant_referee', 'assistant_referee_1', 'assistant_referee_2'))::int assistant,
    count(*) filter (where ma.role = 'fourth_official')::int fourth,
    count(*) filter (where ma.role = 'match_commissioner')::int commissioner
  into a
  from public.match_assignments ma join public.matches m on m.id = ma.match_id
  where ma.referee_profile_id = p_referee_id and lower(coalesce(ma.status, '')) in ('active', 'accepted', 'completed') and lower(coalesce(m.status, '')) = 'completed' and ma.role <> 'referee_assessor';
  select coalesce(sum(case when lower(me.event_type) in ('yellow_card', 'yellow card') then 1 else 0 end), 0)::int yellows,
    coalesce(sum(case when lower(me.event_type) in ('red_card', 'red card', 'second_yellow_red') then 1 else 0 end), 0)::int reds,
    coalesce(sum(case when lower(me.event_type) in ('penalty_awarded', 'penalty awarded', 'penalty_goal', 'penalty_miss') then 1 else 0 end), 0)::int pens
  into cards
  from public.match_events me join public.match_assignments ma on ma.match_id = me.match_id join public.matches m on m.id = ma.match_id
  where ma.referee_profile_id = p_referee_id and ma.role in ('referee', 'centre_referee') and lower(coalesce(ma.status, '')) in ('active', 'accepted', 'completed') and lower(coalesce(m.status, '')) = 'completed';
  select coalesce(avg(overall), 0)::numeric(4, 2) avg_rating, count(*)::int cnt into ratings from public.referee_ratings where referee_profile_id = p_referee_id;
  select coalesce(avg(overall), 0)::numeric(4, 2) avg_mark, count(*)::int cnt into asm from public.match_assessments where official_profile_id = p_referee_id and status = 'submitted';
  select count(*)::int total, count(*) filter (where status = 'confirmed')::int confirmed,
    count(*) filter (where status = 'confirmed' and role = 'referee')::int c_centre, count(*) filter (where status = 'confirmed' and role = 'assistant_referee')::int c_assistant,
    count(*) filter (where status = 'confirmed' and role = 'fourth_official')::int c_fourth, count(*) filter (where status = 'confirmed' and role = 'match_commissioner')::int c_comm,
    count(*) filter (where status = 'confirmed' and lower(coalesce(round, '')) like '%final%' and lower(coalesce(round, '')) not like '%semi%' and lower(coalesce(round, '')) not like '%quarter%')::int c_finals
  into ext from public.referee_external_matches where referee_profile_id = p_referee_id and status <> 'rejected';
  select count(*)::int into finals from public.match_assignments ma join public.matches m on m.id = ma.match_id
  where ma.referee_profile_id = p_referee_id and lower(coalesce(ma.status, '')) in ('active', 'accepted', 'completed') and lower(coalesce(m.status, '')) = 'completed' and ma.role <> 'referee_assessor'
    and lower(coalesce(m.round_name, m.stage, '')) like '%final%' and lower(coalesce(m.round_name, m.stage, '')) not like '%semi%' and lower(coalesce(m.round_name, m.stage, '')) not like '%quarter%';
  select count(*)::int into reports from public.referee_match_reports where referee_profile_id = p_referee_id and status in ('submitted', 'verified');
  select count(*)::int into comm from public.commissioner_reports where commissioner_profile_id = p_referee_id and status in ('submitted', 'verified');
  select count(distinct match_id)::int into done from public.match_assessments where assessor_profile_id = p_referee_id and status = 'submitted';
  -- Assessor marks (trained judges) weigh 60%, organiser ratings 40%; 7.0 when neither exists yet.
  base := case when asm.cnt > 0 and ratings.cnt > 0 then asm.avg_mark * 0.6 + ratings.avg_rating * 0.4 when asm.cnt > 0 then asm.avg_mark when ratings.cnt > 0 then ratings.avg_rating else 7 end;
  update public.referee_profiles rp set
    matches_officiated = coalesce(a.total, 0) + coalesce(ext.confirmed, 0),
    centre_matches = coalesce(a.centre, 0) + coalesce(ext.c_centre, 0), assistant_matches = coalesce(a.assistant, 0) + coalesce(ext.c_assistant, 0),
    fourth_official_matches = coalesce(a.fourth, 0) + coalesce(ext.c_fourth, 0), commissioner_matches = coalesce(a.commissioner, 0) + coalesce(ext.c_comm, 0),
    finals_officiated = coalesce(finals, 0) + coalesce(ext.c_finals, 0),
    yellow_cards_issued = coalesce(cards.yellows, 0), red_cards_issued = coalesce(cards.reds, 0), penalties_awarded = coalesce(cards.pens, 0),
    completed_reports = reports + comm, organizer_rating = coalesce(ratings.avg_rating, 0), rating_count = coalesce(ratings.cnt, 0),
    assessment_avg = case when asm.cnt > 0 then asm.avg_mark end, assessment_count = coalesce(asm.cnt, 0), assessments_done = coalesce(done, 0),
    external_matches_total = coalesce(ext.total, 0), external_matches_confirmed = coalesce(ext.confirmed, 0),
    tournaments_officiated = (select count(distinct ma.tournament_id) from public.match_assignments ma where ma.referee_profile_id = p_referee_id and lower(coalesce(ma.status, '')) in ('active', 'accepted', 'completed'))
      + (select count(distinct lower(competition_name)) from public.referee_external_matches x where x.referee_profile_id = p_referee_id and x.status = 'confirmed'),
    skor_rating = round(least(10, greatest(0, base * 0.55 + least(coalesce(a.total, 0) + coalesce(ext.confirmed, 0), 30) / 30.0 * 1.5
      + least(coalesce(finals, 0) + coalesce(ext.c_finals, 0), 5) / 5.0 * 0.8 + least(reports + comm, 20) / 20.0 * 1.15
      - least(coalesce(rp.corrections_count, 0), 5) * 0.15 - least(coalesce(rp.verified_complaints, 0), 5) * 0.35))::numeric, 2),
    ranking_points = round(((coalesce(a.total, 0) + coalesce(ext.confirmed, 0)) * 2 + (coalesce(finals, 0) + coalesce(ext.c_finals, 0)) * 5 + base * 3 + (reports + comm) * 1.5 + coalesce(asm.cnt, 0) * 1
      - coalesce(rp.verified_complaints, 0) * 5)::numeric, 2),
    updated_at = now()
  where rp.id = p_referee_id;
end $$;

create or replace function private.skor_stats_from_row() returns trigger
language plpgsql security definer set search_path to '' as $$
declare v text; j jsonb := coalesce(to_jsonb(new), '{}'::jsonb); o jsonb := coalesce(to_jsonb(old), '{}'::jsonb);
begin
  for v in select distinct x from unnest(array[j->>'referee_profile_id', o->>'referee_profile_id', j->>'official_profile_id', o->>'official_profile_id',
      j->>'assessor_profile_id', o->>'assessor_profile_id', j->>'commissioner_profile_id', o->>'commissioner_profile_id']) x where x is not null loop
    perform public.recalculate_referee_stats(v);
  end loop;
  return coalesce(new, old);
end $$;
drop trigger if exists trg_external_match_stats on public.referee_external_matches;
create trigger trg_external_match_stats after insert or update or delete on public.referee_external_matches for each row execute function private.skor_stats_from_row();
drop trigger if exists trg_match_assessment_stats on public.match_assessments;
create trigger trg_match_assessment_stats after insert or update or delete on public.match_assessments for each row execute function private.skor_stats_from_row();
drop trigger if exists trg_commissioner_report_stats on public.commissioner_reports;
create trigger trg_commissioner_report_stats after insert or update or delete on public.commissioner_reports for each row execute function private.skor_stats_from_row();

-- Assessors and commissioners in match crews.
create or replace function public.skor_ref_assign(p_match_id text, p_role text, p_profile text default null, p_email text default null, p_name text default null, p_note text default null) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare m public.matches; rp public.referee_profiles; s public.tournament_referee_settings; em text := nullif(lower(trim(coalesce(p_email, ''))), ''); v_id text; v_status text;
begin
  select * into m from public.matches where id = p_match_id;
  if m.id is null then raise exception 'Match not found'; end if;
  if not (private.skor_ref_can_manage_t(m.tournament_id) or private.can_manage_match(p_match_id)) then raise exception 'Organisers only'; end if;
  if p_role not in ('referee', 'assistant_referee_1', 'assistant_referee_2', 'fourth_official', 'reserve_official', 'match_commissioner', 'referee_assessor') then raise exception 'Unknown official role'; end if;
  if p_profile is not null then
    select * into rp from public.referee_profiles where id = p_profile;
    if rp.id is null then raise exception 'Official not found'; end if;
  elsif em is not null then
    if em !~ '^[^\s@]+@[^\s@]+\.[^\s@]+$' then raise exception 'Enter a valid email'; end if;
    select * into rp from public.referee_profiles where lower(email) = em limit 1;
  else raise exception 'Choose an official or enter an email'; end if;
  if rp.id is not null and exists (select 1 from public.match_assignments a where a.match_id = p_match_id and a.referee_profile_id = rp.id and a.role <> p_role and lower(coalesce(a.status, '')) in ('pending', 'accepted', 'active')) then
    raise exception '% already has another role in this match (an assessor cannot also be in the crew)', rp.full_name;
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
  if rp.id is not null and not exists (select 1 from public.tournament_referees tr where tr.tournament_id = m.tournament_id and tr.referee_profile_id = rp.id) then
    insert into public.tournament_referees (tournament_id, name, email, phone, status, created_by, referee_profile_id, user_id, roles) values (m.tournament_id, rp.full_name, rp.email, rp.phone, 'active', auth.uid(), rp.id, rp.user_id, array[p_role]);
  end if;
  if rp.id is not null and not (p_role = any(rp.official_roles)) and p_role in ('match_commissioner', 'referee_assessor') then
    update public.referee_profiles set official_roles = array_append(official_roles, p_role) where id = rp.id;
  end if;
  if rp.user_id ~* '^[0-9a-f-]{36}$' then
    insert into public.app_notifications (user_id, type, title, body, action_url, entity_type, entity_id)
    values (rp.user_id::uuid, 'assignment', 'Match assignment', 'You are ' || replace(p_role, '_', ' ') || ' for ' || m.home_team_name || ' vs ' || m.away_team_name || coalesce(' on ' || m.match_date::text, '') || case when v_status = 'pending' then '. Please accept or decline.' else '.' end,
      '/referee-dashboard', 'match', p_match_id);
  end if;
  return jsonb_build_object('id', v_id, 'status', v_status);
end $$;

-- ---------- associations ----------
create or replace function public.skor_assoc_create(p jsonb) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare v_id uuid; v_slug text; em text := nullif(lower(trim(coalesce(p->>'admin_email', ''))), '');
begin
  if not coalesce(public.is_admin(), false) then raise exception 'SKOR admins only'; end if;
  if length(trim(coalesce(p->>'name', ''))) < 3 then raise exception 'Enter the association name'; end if;
  v_slug := trim(both '-' from lower(regexp_replace(coalesce(nullif(p->>'short_name', ''), p->>'name'), '[^a-zA-Z0-9]+', '-', 'g')));
  if exists (select 1 from public.referee_associations where slug = v_slug) then v_slug := v_slug || '-' || substr(gen_random_uuid()::text, 1, 4); end if;
  insert into public.referee_associations (name, short_name, slug, country, state, email, phone, website, logo_url)
  values (trim(p->>'name'), nullif(trim(coalesce(p->>'short_name', '')), ''), v_slug, coalesce(nullif(p->>'country', ''), 'Nigeria'), nullif(p->>'state', ''),
    nullif(lower(trim(coalesce(p->>'email', ''))), ''), nullif(trim(coalesce(p->>'phone', '')), ''), nullif(trim(coalesce(p->>'website', '')), ''), case when p->>'logo_url' ~ '^https://' then p->>'logo_url' end)
  returning id into v_id;
  if em is not null then perform public.skor_assoc_add_staff(v_id, em, 'admin'); end if;
  return jsonb_build_object('id', v_id, 'slug', v_slug);
end $$;

-- Add staff by email (account or invitation). Admins: SKOR admin or association admin.
create or replace function public.skor_assoc_add_staff(p_assoc uuid, p_email text, p_role text) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare em text := lower(trim(coalesce(p_email, ''))); v_uid uuid; rp public.referee_profiles; v_id uuid; a public.referee_associations;
begin
  if not (coalesce(public.is_admin(), false) or private.skor_assoc_staff(p_assoc, array['admin'])) then raise exception 'Association admins only'; end if;
  if p_role not in ('admin', 'secretary', 'assessor', 'member') then raise exception 'Unknown role'; end if;
  if em !~ '^[^\s@]+@[^\s@]+\.[^\s@]+$' then raise exception 'Enter a valid email'; end if;
  select * into a from public.referee_associations where id = p_assoc;
  select id into v_uid from auth.users where lower(email) = em limit 1;
  select * into rp from public.referee_profiles where lower(email) = em or (v_uid is not null and user_id = v_uid::text) limit 1;
  if rp.id is not null then
    insert into public.referee_association_members (association_id, referee_profile_id, user_id, email, role, status, approved_by, approved_at)
    values (p_assoc, rp.id, rp.user_id, em, p_role, 'active', auth.uid(), now())
    on conflict (association_id, referee_profile_id) where referee_profile_id is not null do update set role = excluded.role, status = 'active', updated_at = now()
    returning id into v_id;
  elsif v_uid is not null then
    insert into public.referee_association_members (association_id, user_id, email, role, status, approved_by, approved_at)
    values (p_assoc, v_uid::text, em, p_role, 'active', auth.uid(), now())
    on conflict (association_id, user_id) where referee_profile_id is null and user_id is not null do update set role = excluded.role, status = 'active', updated_at = now()
    returning id into v_id;
  else
    insert into public.referee_association_members (association_id, email, role, status) values (p_assoc, em, p_role, 'invited') returning id into v_id;
  end if;
  perform private.skor_ref_queue_email('association.invited', em, null, 'association-invite',
    jsonb_build_object('association', a.name, 'role', p_role, 'join_url', 'https://skor.africa/referee/credentials'), null);
  return jsonb_build_object('id', v_id);
end $$;

-- Invitations by email link to the account when the person signs in (called from the credentials page).
create or replace function private.skor_assoc_claim() returns void
language plpgsql security definer set search_path to '' as $$
declare me public.referee_profiles := private.skor_ref_me(); em text := private.skor_ref_my_email();
begin
  if em = '' then return; end if;
  update public.referee_association_members m set user_id = auth.uid()::text, referee_profile_id = coalesce(m.referee_profile_id, me.id),
    status = case when m.status = 'invited' then case when m.role = 'member' then 'pending' else 'active' end else m.status end, updated_at = now()
  where lower(m.email) = em and (m.user_id is null or m.user_id = auth.uid()::text)
    and not exists (select 1 from public.referee_association_members x where x.association_id = m.association_id and x.id <> m.id and x.referee_profile_id = me.id);
end $$;

create or replace function public.skor_assoc_list() returns jsonb
language sql stable security definer set search_path to '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', a.id, 'name', a.name, 'short_name', a.short_name, 'slug', a.slug, 'state', a.state, 'country', a.country, 'logo_url', a.logo_url, 'grades', a.grades,
      'members', (select count(*) from public.referee_association_members m where m.association_id = a.id and m.status = 'active' and m.referee_profile_id is not null)) order by a.name), '[]'::jsonb)
  from public.referee_associations a where a.status = 'active';
$$;

-- My credentials: memberships, licences, season assessments, match assessments received.
create or replace function public.skor_ref_credentials() returns jsonb
language plpgsql security definer set search_path to '' as $$
declare me public.referee_profiles;
begin
  if auth.uid() is null then return null; end if;
  perform private.skor_assoc_claim();
  me := private.skor_ref_me();
  return jsonb_build_object('profile_id', me.id, 'official_roles', me.official_roles,
    'memberships', coalesce((select jsonb_agg(jsonb_build_object('id', m.id, 'association_id', a.id, 'association', a.name, 'short_name', a.short_name, 'slug', a.slug, 'logo_url', a.logo_url, 'grades', a.grades,
        'role', m.role, 'status', m.status, 'member_no', m.member_no, 'grade', m.grade)) from public.referee_association_members m join public.referee_associations a on a.id = m.association_id
      where m.user_id = auth.uid()::text or (me.id is not null and m.referee_profile_id = me.id)), '[]'::jsonb),
    'licences', coalesce((select jsonb_agg(jsonb_build_object('id', l.id, 'association', a.name, 'association_id', l.association_id, 'licence_no', l.licence_no, 'grade', l.grade, 'issued_on', l.issued_on, 'expires_on', l.expires_on,
        'status', l.status, 'review_note', l.review_note, 'document_path', l.document_path, 'expired', l.expires_on is not null and l.expires_on < current_date) order by l.created_at desc)
      from public.referee_licences l left join public.referee_associations a on a.id = l.association_id where l.referee_profile_id = me.id), '[]'::jsonb),
    'seasons', coalesce((select jsonb_agg(jsonb_build_object('season', s.season, 'association', a.name, 'fitness_result', s.fitness_result, 'fitness_passed', s.fitness_passed, 'exam_score', s.exam_score,
        'practical_avg', s.practical_avg, 'cpd_sessions', s.cpd_sessions, 'matches_count', s.matches_count, 'decision', s.decision, 'grade_before', s.grade_before, 'grade_after', s.grade_after, 'notes', s.notes) order by s.season desc)
      from public.referee_season_assessments s join public.referee_associations a on a.id = s.association_id where s.referee_profile_id = me.id and s.decision <> 'pending'), '[]'::jsonb),
    'assessments', coalesce((select jsonb_agg(jsonb_build_object('id', x.id, 'match_id', x.match_id, 'home', m.home_team_name, 'away', m.away_team_name, 'date', m.match_date, 'role', x.official_role, 'overall', x.overall,
        'scores', x.scores, 'key_incidents', x.key_incidents, 'development_points', x.development_points, 'assessor', ap.full_name) order by m.match_date desc nulls last)
      from public.match_assessments x join public.matches m on m.id = x.match_id left join public.referee_profiles ap on ap.id = x.assessor_profile_id
      where x.official_profile_id = me.id and x.status = 'submitted'), '[]'::jsonb));
end $$;

create or replace function public.skor_assoc_join(p_assoc uuid, p_member_no text default null, p_grade text default null) returns void
language plpgsql security definer set search_path to '' as $$
declare me public.referee_profiles := private.skor_ref_me();
begin
  if me.id is null then raise exception 'Create your referee profile first'; end if;
  insert into public.referee_association_members (association_id, referee_profile_id, user_id, email, role, status, member_no, grade)
  values (p_assoc, me.id, auth.uid()::text, me.email, 'member', 'pending', nullif(trim(coalesce(p_member_no, '')), ''), nullif(trim(coalesce(p_grade, '')), ''))
  on conflict (association_id, referee_profile_id) where referee_profile_id is not null do update set status = case when public.referee_association_members.status in ('left') then 'pending' else public.referee_association_members.status end,
    member_no = coalesce(excluded.member_no, public.referee_association_members.member_no), grade = coalesce(excluded.grade, public.referee_association_members.grade), updated_at = now();
end $$;

-- ---------- licences ----------
create or replace function public.skor_ref_licence_submit(p jsonb) returns uuid
language plpgsql security definer set search_path to '' as $$
declare me public.referee_profiles := private.skor_ref_me(); v_id uuid;
begin
  if me.id is null then raise exception 'Create your referee profile first'; end if;
  if coalesce(p->>'document_path', '') = '' or split_part(p->>'document_path', '/', 1) <> auth.uid()::text then raise exception 'Upload your licence document'; end if;
  if nullif(p->>'association_id', '') is not null and not exists (select 1 from public.referee_association_members m where m.association_id = (p->>'association_id')::uuid and m.referee_profile_id = me.id and m.status in ('active', 'pending')) then
    raise exception 'Join the association first';
  end if;
  insert into public.referee_licences (referee_profile_id, association_id, licence_no, grade, issued_on, expires_on, document_path)
  values (me.id, nullif(p->>'association_id', '')::uuid, nullif(left(trim(coalesce(p->>'licence_no', '')), 60), ''), nullif(left(trim(coalesce(p->>'grade', '')), 40), ''),
    nullif(p->>'issued_on', '')::date, nullif(p->>'expires_on', '')::date, p->>'document_path')
  returning id into v_id;
  return v_id;
end $$;

create or replace function public.skor_assoc_licence_review(p_licence uuid, p_approve boolean, p_note text default null) returns void
language plpgsql security definer set search_path to '' as $$
declare l public.referee_licences; rp public.referee_profiles;
begin
  select * into l from public.referee_licences where id = p_licence;
  if l.id is null then raise exception 'Licence not found'; end if;
  if not (coalesce(public.is_admin(), false) or (l.association_id is not null and private.skor_assoc_staff(l.association_id))) then raise exception 'Association staff only'; end if;
  update public.referee_licences set status = case when p_approve then 'verified' else 'rejected' end, review_note = nullif(trim(coalesce(p_note, '')), ''), verified_by = auth.uid(), verified_at = now() where id = p_licence;
  if p_approve then
    update public.referee_profiles set license_no = coalesce(l.licence_no, license_no), badge_level = coalesce(l.grade, badge_level), is_verified = true,
      association = coalesce((select name from public.referee_associations where id = l.association_id), association), updated_at = now() where id = l.referee_profile_id;
    update public.referee_association_members set grade = coalesce(l.grade, grade), status = case when status = 'pending' then 'active' else status end, updated_at = now()
    where association_id = l.association_id and referee_profile_id = l.referee_profile_id;
  end if;
  select * into rp from public.referee_profiles where id = l.referee_profile_id;
  if rp.user_id ~* '^[0-9a-f-]{36}$' then
    insert into public.app_notifications (user_id, type, title, body, action_url, entity_type, entity_id)
    values (rp.user_id::uuid, 'licence', case when p_approve then 'Licence verified' else 'Licence not verified' end,
      case when p_approve then 'Your licence is verified. Your profile now shows the verified badge.' else 'Your licence was not verified' || coalesce(': ' || nullif(trim(p_note), ''), '.') end, '/referee/credentials', 'licence', l.id::text);
  end if;
end $$;

-- ---------- outside matches + leads ----------
create or replace function private.skor_lead_touch(x public.referee_external_matches) returns uuid
language plpgsql security definer set search_path to '' as $$
declare k text; v_id uuid;
begin
  if not x.contact_consent or (coalesce(x.organiser_email, '') = '' and coalesce(x.organiser_phone, '') = '') then return x.lead_id; end if;
  k := lower(regexp_replace(x.competition_name, '[^a-zA-Z0-9]', '', 'g')) || '|' || lower(coalesce(x.location_state, x.location_city, ''));
  insert into public.competition_leads as l (lead_key, competition_name, competition_level, location_city, location_state, organiser_name, organiser_email, organiser_phone, referee_count, match_count)
  values (k, x.competition_name, x.competition_level, x.location_city, x.location_state, x.organiser_name, lower(x.organiser_email), x.organiser_phone, 1, 1)
  on conflict (lead_key) do update set last_reported_at = now(), updated_at = now(),
    organiser_name = coalesce(l.organiser_name, excluded.organiser_name), organiser_email = coalesce(l.organiser_email, excluded.organiser_email), organiser_phone = coalesce(l.organiser_phone, excluded.organiser_phone),
    competition_level = coalesce(l.competition_level, excluded.competition_level)
  returning id into v_id;
  update public.competition_leads set
    referee_count = (select count(distinct referee_profile_id) from public.referee_external_matches where lead_id = v_id or id = x.id),
    match_count = (select count(*) from public.referee_external_matches where lead_id = v_id or id = x.id)
  where id = v_id;
  return v_id;
end $$;

create or replace function public.skor_ref_external_save(p jsonb) returns uuid
language plpgsql security definer set search_path to '' as $$
declare me public.referee_profiles := private.skor_ref_me(); x public.referee_external_matches; v_id uuid := nullif(p->>'id', '')::uuid;
begin
  if me.id is null then raise exception 'Create your referee profile first'; end if;
  if nullif(p->>'match_date', '') is null or length(trim(coalesce(p->>'home_team', ''))) < 2 or length(trim(coalesce(p->>'away_team', ''))) < 2 or length(trim(coalesce(p->>'competition_name', ''))) < 3 then
    raise exception 'Enter the date, both teams and the competition';
  end if;
  if (p->>'match_date')::date > current_date then raise exception 'Only matches already played can be added'; end if;
  if nullif(p->>'organiser_email', '') is not null and p->>'organiser_email' !~ '^[^\s@]+@[^\s@]+\.[^\s@]+$' then raise exception 'Enter a valid organiser email'; end if;
  if v_id is not null then
    select * into x from public.referee_external_matches where id = v_id and referee_profile_id = me.id;
    if x.id is null then raise exception 'Record not found'; end if;
    if x.status = 'confirmed' then raise exception 'Confirmed records cannot be edited'; end if;
    update public.referee_external_matches set role = coalesce(nullif(p->>'role', ''), role), match_date = (p->>'match_date')::date, home_team = left(trim(p->>'home_team'), 120), away_team = left(trim(p->>'away_team'), 120),
      home_score = nullif(p->>'home_score', '')::int, away_score = nullif(p->>'away_score', '')::int, venue = left(nullif(trim(coalesce(p->>'venue', '')), ''), 160),
      competition_name = left(trim(p->>'competition_name'), 160), competition_level = left(nullif(p->>'competition_level', ''), 60), round = left(nullif(p->>'round', ''), 60),
      location_city = left(nullif(trim(coalesce(p->>'location_city', '')), ''), 80), location_state = left(nullif(trim(coalesce(p->>'location_state', '')), ''), 80),
      organiser_name = left(nullif(trim(coalesce(p->>'organiser_name', '')), ''), 120), organiser_email = lower(nullif(trim(coalesce(p->>'organiser_email', '')), '')), organiser_phone = left(nullif(trim(coalesce(p->>'organiser_phone', '')), ''), 30),
      contact_consent = coalesce((p->>'contact_consent')::boolean, false), notes = left(nullif(p->>'notes', ''), 2000), status = case when status = 'rejected' then 'self_reported' else status end, updated_at = now()
    where id = v_id returning * into x;
  else
    insert into public.referee_external_matches (referee_profile_id, role, match_date, home_team, away_team, home_score, away_score, venue, competition_name, competition_level, round, location_city, location_state,
      organiser_name, organiser_email, organiser_phone, contact_consent, notes)
    values (me.id, coalesce(nullif(p->>'role', ''), 'referee'), (p->>'match_date')::date, left(trim(p->>'home_team'), 120), left(trim(p->>'away_team'), 120), nullif(p->>'home_score', '')::int, nullif(p->>'away_score', '')::int,
      left(nullif(trim(coalesce(p->>'venue', '')), ''), 160), left(trim(p->>'competition_name'), 160), left(nullif(p->>'competition_level', ''), 60), left(nullif(p->>'round', ''), 60),
      left(nullif(trim(coalesce(p->>'location_city', '')), ''), 80), left(nullif(trim(coalesce(p->>'location_state', '')), ''), 80), left(nullif(trim(coalesce(p->>'organiser_name', '')), ''), 120),
      lower(nullif(trim(coalesce(p->>'organiser_email', '')), '')), left(nullif(trim(coalesce(p->>'organiser_phone', '')), ''), 30), coalesce((p->>'contact_consent')::boolean, false), left(nullif(p->>'notes', ''), 2000))
    returning * into x;
  end if;
  update public.referee_external_matches set lead_id = private.skor_lead_touch(x) where id = x.id;
  return x.id;
end $$;

create or replace function public.skor_ref_external_add_document(p_match uuid, p_path text, p_name text, p_kind text default 'other') returns void
language plpgsql security definer set search_path to '' as $$
declare me public.referee_profiles := private.skor_ref_me(); x public.referee_external_matches;
begin
  select * into x from public.referee_external_matches where id = p_match and referee_profile_id = me.id;
  if x.id is null then raise exception 'Record not found'; end if;
  if split_part(coalesce(p_path, ''), '/', 1) <> auth.uid()::text then raise exception 'Upload the file first'; end if;
  insert into public.referee_external_documents (external_match_id, path, file_name, kind) values (p_match, p_path, left(p_name, 200), case when p_kind in ('appointment', 'report', 'team_sheet', 'photo', 'other') then p_kind else 'other' end);
  update public.referee_external_matches set status = case when status = 'self_reported' then 'evidence' else status end, updated_at = now() where id = p_match;
end $$;

create or replace function public.skor_ref_external_delete(p_match uuid) returns void
language plpgsql security definer set search_path to '' as $$
begin
  delete from public.referee_external_matches where id = p_match and referee_profile_id = (select id from private.skor_ref_me());
end $$;

create or replace function public.skor_ref_external_list() returns jsonb
language sql stable security definer set search_path to '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'role', x.role, 'match_date', x.match_date, 'home_team', x.home_team, 'away_team', x.away_team, 'home_score', x.home_score, 'away_score', x.away_score,
      'venue', x.venue, 'competition_name', x.competition_name, 'competition_level', x.competition_level, 'round', x.round, 'location_city', x.location_city, 'location_state', x.location_state,
      'organiser_name', x.organiser_name, 'organiser_email', x.organiser_email, 'organiser_phone', x.organiser_phone, 'contact_consent', x.contact_consent, 'notes', x.notes,
      'status', x.status, 'confirm_sent_at', x.confirm_sent_at, 'confirm_send_count', x.confirm_send_count, 'confirmed_at', x.confirmed_at, 'confirmed_by_type', x.confirmed_by_type, 'review_note', x.review_note,
      'documents', coalesce((select jsonb_agg(jsonb_build_object('id', d.id, 'path', d.path, 'file_name', d.file_name, 'kind', d.kind)) from public.referee_external_documents d where d.external_match_id = x.id), '[]'::jsonb))
    order by x.match_date desc, x.created_at desc), '[]'::jsonb)
  from public.referee_external_matches x where x.referee_profile_id = (select id from private.skor_ref_me());
$$;

-- Email the organiser a one-tap confirmation link (also SKOR's introduction). At most 3 sends, 3 days apart.
create or replace function public.skor_ref_external_request(p_match uuid) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare me public.referee_profiles := private.skor_ref_me(); x public.referee_external_matches; tok text; l public.competition_leads;
begin
  select * into x from public.referee_external_matches where id = p_match and referee_profile_id = me.id;
  if x.id is null then raise exception 'Record not found'; end if;
  if x.status = 'confirmed' then raise exception 'Already confirmed'; end if;
  if coalesce(x.organiser_email, '') = '' then raise exception 'Add the organiser''s email first'; end if;
  if not x.contact_consent then raise exception 'Tick that the organiser agreed to be contacted'; end if;
  if x.lead_id is not null then select * into l from public.competition_leads where id = x.lead_id; end if;
  if coalesce(l.opted_out, false) then raise exception 'This organiser has asked not to be contacted. Ask your association to review the record instead.'; end if;
  if x.confirm_send_count >= 3 then raise exception 'The organiser has been emailed 3 times. Ask your association to review the record instead.'; end if;
  if x.confirm_sent_at is not null and x.confirm_sent_at > now() - interval '3 days' then raise exception 'You can send a reminder 3 days after the last email'; end if;
  tok := replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '');
  update public.referee_external_matches set confirm_token_hash = encode(sha256(convert_to(tok, 'UTF8')), 'hex'), confirm_sent_at = now(), confirm_send_count = confirm_send_count + 1, updated_at = now() where id = x.id;
  perform private.skor_ref_queue_email('official.match.confirm', x.organiser_email, x.organiser_name, 'official-match-confirm',
    jsonb_build_object('referee', me.full_name, 'role', replace(x.role, '_', ' '), 'match', x.home_team || ' vs ' || x.away_team, 'date', to_char(x.match_date, 'DD Mon YYYY'),
      'competition', x.competition_name, 'organiser', coalesce(x.organiser_name, ''), 'confirm_url', 'https://skor.africa/confirm-official/' || tok), null);
  if x.lead_id is not null then update public.competition_leads set intro_sent_at = coalesce(intro_sent_at, now()), status = case when status = 'new' then 'contacted' else status end, updated_at = now() where id = x.lead_id; end if;
  return jsonb_build_object('sent', true);
end $$;

-- Public (no account): what the organiser sees, and their answer.
create or replace function public.skor_external_confirm_view(p_token text) returns jsonb
language sql stable security definer set search_path to '' as $$
  select jsonb_build_object('status', x.status, 'referee', rp.full_name, 'photo_url', rp.photo_url, 'badge_level', rp.badge_level, 'association', rp.association, 'role', x.role,
    'match_date', x.match_date, 'home_team', x.home_team, 'away_team', x.away_team, 'home_score', x.home_score, 'away_score', x.away_score, 'venue', x.venue,
    'competition_name', x.competition_name, 'round', x.round, 'organiser_name', x.organiser_name)
  from public.referee_external_matches x join public.referee_profiles rp on rp.id = x.referee_profile_id
  where x.confirm_token_hash = encode(sha256(convert_to(coalesce(p_token, ''), 'UTF8')), 'hex') and length(coalesce(p_token, '')) >= 40;
$$;

create or replace function public.skor_external_confirm(p_token text, p_confirm boolean, p_note text default null, p_opt_out boolean default false, p_interested boolean default false) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare x public.referee_external_matches; rp public.referee_profiles;
begin
  if length(coalesce(p_token, '')) < 40 then raise exception 'Invalid link'; end if;
  select * into x from public.referee_external_matches where confirm_token_hash = encode(sha256(convert_to(p_token, 'UTF8')), 'hex');
  if x.id is null then raise exception 'This link is no longer valid'; end if;
  if x.status in ('confirmed', 'rejected') and x.confirmed_by_type = 'organiser' then return jsonb_build_object('status', x.status, 'already', true); end if;
  update public.referee_external_matches set status = case when p_confirm then 'confirmed' else 'rejected' end, confirmed_at = now(), confirmed_by_type = 'organiser',
    review_note = left(nullif(trim(coalesce(p_note, '')), ''), 1000), updated_at = now() where id = x.id;
  if x.lead_id is not null then
    update public.competition_leads set confirmed_by_organiser = confirmed_by_organiser or p_confirm, opted_out = opted_out or p_opt_out,
      status = case when p_opt_out then 'opted_out' when p_interested and status in ('new', 'contacted') then 'demo' else status end,
      notes = case when p_interested then concat_ws(E'\n', notes, 'Organiser asked to hear about SKOR (' || to_char(now(), 'DD Mon YYYY') || ')') else notes end, updated_at = now()
    where id = x.lead_id;
  end if;
  select * into rp from public.referee_profiles where id = x.referee_profile_id;
  if rp.user_id ~* '^[0-9a-f-]{36}$' then
    insert into public.app_notifications (user_id, type, title, body, action_url, entity_type, entity_id)
    values (rp.user_id::uuid, 'external_match', case when p_confirm then 'Match confirmed by the organiser' else 'Organiser did not confirm a match' end,
      x.home_team || ' vs ' || x.away_team || ' (' || x.competition_name || ')' || case when p_confirm then ' now counts in your record.' else coalesce(': ' || nullif(trim(p_note), ''), '.') end, '/referee/records', 'external_match', x.id::text);
  end if;
  return jsonb_build_object('status', case when p_confirm then 'confirmed' else 'rejected' end);
end $$;

-- Association staff or SKOR admin confirm / reject an outside record.
create or replace function public.skor_assoc_external_review(p_match uuid, p_approve boolean, p_note text default null) returns void
language plpgsql security definer set search_path to '' as $$
declare x public.referee_external_matches;
begin
  select * into x from public.referee_external_matches where id = p_match;
  if x.id is null then raise exception 'Record not found'; end if;
  if not private.skor_assoc_staff_of(x.referee_profile_id, array['admin', 'secretary', 'assessor']) then raise exception 'Association staff only'; end if;
  update public.referee_external_matches set status = case when p_approve then 'confirmed' else 'rejected' end, confirmed_at = now(),
    confirmed_by_type = case when coalesce(public.is_admin(), false) and not exists (select 1 from public.referee_association_members m where m.referee_profile_id = x.referee_profile_id and private.skor_assoc_staff(m.association_id, array['admin', 'secretary', 'assessor'])) then 'admin' else 'association' end,
    confirmed_by = auth.uid(), review_note = left(nullif(trim(coalesce(p_note, '')), ''), 1000), updated_at = now() where id = p_match;
end $$;

-- Organisers who start a competition on SKOR mark their lead as joined.
create or replace function private.skor_lead_joined() returns trigger
language plpgsql security definer set search_path to '' as $$
declare em text;
begin
  select lower(email) into em from auth.users where id = new.created_by;
  if em is not null then
    update public.competition_leads set status = 'joined', joined_tournament_id = coalesce(joined_tournament_id, new.id), updated_at = now()
    where lower(organiser_email) = em and status not in ('joined', 'opted_out');
  end if;
  return new;
exception when others then return new;
end $$;
drop trigger if exists zz_skor_lead_joined on public.tournaments;
create trigger zz_skor_lead_joined after insert on public.tournaments for each row execute function private.skor_lead_joined();

create or replace function public.skor_leads(p_status text default null) returns jsonb
language plpgsql stable security definer set search_path to '' as $$
begin
  if not coalesce(public.is_admin(), false) then raise exception 'SKOR admins only'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', l.id, 'competition_name', l.competition_name, 'competition_level', l.competition_level, 'location_city', l.location_city, 'location_state', l.location_state,
      'organiser_name', l.organiser_name, 'organiser_email', l.organiser_email, 'organiser_phone', l.organiser_phone, 'referee_count', l.referee_count, 'match_count', l.match_count,
      'status', l.status, 'intro_sent_at', l.intro_sent_at, 'confirmed_by_organiser', l.confirmed_by_organiser, 'opted_out', l.opted_out, 'joined_tournament_id', l.joined_tournament_id,
      'notes', l.notes, 'first_reported_at', l.first_reported_at, 'last_reported_at', l.last_reported_at,
      'referees', (select jsonb_agg(distinct rp.full_name) from public.referee_external_matches x join public.referee_profiles rp on rp.id = x.referee_profile_id where x.lead_id = l.id))
    order by (l.status = 'new') desc, l.referee_count desc, l.last_reported_at desc)
    from public.competition_leads l where p_status is null or l.status = p_status), '[]'::jsonb);
end $$;

create or replace function public.skor_lead_update(p_id uuid, p_status text, p_notes text default null) returns void
language plpgsql security definer set search_path to '' as $$
begin
  if not coalesce(public.is_admin(), false) then raise exception 'SKOR admins only'; end if;
  update public.competition_leads set status = case when p_status in ('new', 'contacted', 'demo', 'joined', 'not_interested', 'opted_out') then p_status else status end,
    notes = coalesce(p_notes, notes), owner_user = coalesce(owner_user, auth.uid()), updated_at = now() where id = p_id;
end $$;

-- ---------- association workspace ----------
create or replace function public.skor_assoc_dashboard(p_assoc uuid) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare a public.referee_associations; r text; v_season text := extract(year from current_date)::text;
begin
  select * into a from public.referee_associations where id = p_assoc;
  if a.id is null then raise exception 'Association not found'; end if;
  r := private.skor_assoc_role(p_assoc);
  if r is null or r = 'member' then raise exception 'Association staff only'; end if;
  return jsonb_build_object('association', to_jsonb(a) - 'created_by', 'my_role', r, 'season', v_season,
    'members', coalesce((select jsonb_agg(jsonb_build_object('id', m.id, 'role', m.role, 'status', m.status, 'member_no', m.member_no, 'grade', m.grade, 'email', m.email, 'referee_profile_id', m.referee_profile_id,
        'name', coalesce(rp.full_name, m.email), 'photo_url', rp.photo_url, 'phone', rp.phone, 'city', coalesce(rp.location_city, rp.location_state), 'skor_rating', rp.skor_rating, 'matches_total', rp.matches_officiated,
        'matches_season', (select count(*) from public.match_assignments ma join public.matches mm on mm.id = ma.match_id where ma.referee_profile_id = rp.id and lower(coalesce(ma.status, '')) in ('active', 'accepted', 'completed') and lower(coalesce(mm.status, '')) = 'completed' and extract(year from mm.match_date)::text = v_season)
          + (select count(*) from public.referee_external_matches x where x.referee_profile_id = rp.id and x.status = 'confirmed' and extract(year from x.match_date)::text = v_season),
        'licence', (select jsonb_build_object('id', l.id, 'status', l.status, 'expires_on', l.expires_on, 'grade', l.grade, 'licence_no', l.licence_no) from public.referee_licences l where l.referee_profile_id = rp.id and l.association_id = p_assoc order by l.created_at desc limit 1),
        'assessment_avg', rp.assessment_avg, 'season_decision', (select s.decision from public.referee_season_assessments s where s.association_id = p_assoc and s.referee_profile_id = rp.id and s.season = v_season))
      order by m.status = 'pending' desc, array_position(array['admin', 'secretary', 'assessor', 'member'], m.role), coalesce(rp.full_name, m.email))
      from public.referee_association_members m left join public.referee_profiles rp on rp.id = m.referee_profile_id where m.association_id = p_assoc and m.status <> 'left'), '[]'::jsonb),
    'licences_pending', coalesce((select jsonb_agg(jsonb_build_object('id', l.id, 'name', rp.full_name, 'referee_profile_id', rp.id, 'licence_no', l.licence_no, 'grade', l.grade, 'issued_on', l.issued_on, 'expires_on', l.expires_on, 'document_path', l.document_path, 'created_at', l.created_at) order by l.created_at)
      from public.referee_licences l join public.referee_profiles rp on rp.id = l.referee_profile_id where l.association_id = p_assoc and l.status = 'pending'), '[]'::jsonb),
    'licences_expiring', coalesce((select jsonb_agg(jsonb_build_object('name', rp.full_name, 'expires_on', l.expires_on, 'grade', l.grade) order by l.expires_on)
      from public.referee_licences l join public.referee_profiles rp on rp.id = l.referee_profile_id where l.association_id = p_assoc and l.status = 'verified' and l.expires_on between current_date - 30 and current_date + 60), '[]'::jsonb),
    'external_pending', coalesce((select jsonb_agg(jsonb_build_object('id', x.id, 'name', rp.full_name, 'role', x.role, 'match_date', x.match_date, 'home_team', x.home_team, 'away_team', x.away_team, 'home_score', x.home_score, 'away_score', x.away_score,
        'competition_name', x.competition_name, 'round', x.round, 'venue', x.venue, 'organiser_name', x.organiser_name, 'organiser_email', x.organiser_email, 'organiser_phone', x.organiser_phone, 'status', x.status, 'confirm_sent_at', x.confirm_sent_at,
        'documents', coalesce((select jsonb_agg(jsonb_build_object('path', d.path, 'file_name', d.file_name, 'kind', d.kind)) from public.referee_external_documents d where d.external_match_id = x.id), '[]'::jsonb)) order by x.created_at)
      from public.referee_external_matches x join public.referee_profiles rp on rp.id = x.referee_profile_id
      where x.status in ('self_reported', 'evidence') and exists (select 1 from public.referee_association_members m where m.association_id = p_assoc and m.referee_profile_id = x.referee_profile_id and m.status = 'active')), '[]'::jsonb),
    'incidents', coalesce((select jsonb_agg(jsonb_build_object('match', mm.home_team_name || ' vs ' || mm.away_team_name, 'date', mm.match_date, 'type', i.incident_type, 'severity', i.severity, 'description', i.description) order by i.created_at desc)
      from public.match_official_incidents i join public.matches mm on mm.id = i.match_id
      where i.created_at > now() - interval '120 days' and exists (select 1 from public.match_assignments ma join public.referee_association_members m on m.referee_profile_id = ma.referee_profile_id and m.association_id = p_assoc and m.status = 'active' where ma.match_id = i.match_id)), '[]'::jsonb),
    'counts', jsonb_build_object(
      'active', (select count(*) from public.referee_association_members m where m.association_id = p_assoc and m.status = 'active' and m.referee_profile_id is not null),
      'pending', (select count(*) from public.referee_association_members m where m.association_id = p_assoc and m.status = 'pending'),
      'verified_licences', (select count(distinct l.referee_profile_id) from public.referee_licences l where l.association_id = p_assoc and l.status = 'verified' and (l.expires_on is null or l.expires_on >= current_date))));
end $$;

create or replace function public.skor_assoc_member_update(p_member uuid, p jsonb) returns void
language plpgsql security definer set search_path to '' as $$
declare m public.referee_association_members;
begin
  select * into m from public.referee_association_members where id = p_member;
  if m.id is null then raise exception 'Member not found'; end if;
  if not private.skor_assoc_staff(m.association_id) then raise exception 'Association staff only'; end if;
  if p ? 'role' and not private.skor_assoc_staff(m.association_id, array['admin']) then raise exception 'Only association admins change roles'; end if;
  update public.referee_association_members set
    status = case when p->>'status' in ('active', 'suspended', 'left', 'pending') then p->>'status' else status end,
    role = case when p->>'role' in ('member', 'admin', 'secretary', 'assessor') then p->>'role' else role end,
    grade = coalesce(nullif(p->>'grade', ''), grade), member_no = coalesce(nullif(p->>'member_no', ''), member_no),
    approved_by = case when p->>'status' = 'active' and status <> 'active' then auth.uid() else approved_by end, approved_at = case when p->>'status' = 'active' and status <> 'active' then now() else approved_at end, updated_at = now()
  where id = p_member;
  if p->>'role' = 'assessor' and m.referee_profile_id is not null then
    update public.referee_profiles set official_roles = array_append(official_roles, 'referee_assessor') where id = m.referee_profile_id and not ('referee_assessor' = any(official_roles));
  end if;
end $$;

create or replace function public.skor_assoc_update(p_assoc uuid, p jsonb) returns void
language plpgsql security definer set search_path to '' as $$
begin
  if not private.skor_assoc_staff(p_assoc, array['admin']) then raise exception 'Association admins only'; end if;
  update public.referee_associations set name = coalesce(nullif(trim(p->>'name'), ''), name), short_name = coalesce(nullif(trim(p->>'short_name'), ''), short_name), state = coalesce(nullif(p->>'state', ''), state),
    email = coalesce(nullif(lower(trim(p->>'email')), ''), email), phone = coalesce(nullif(trim(p->>'phone'), ''), phone), website = coalesce(nullif(trim(p->>'website'), ''), website),
    logo_url = case when p->>'logo_url' ~ '^https://' then p->>'logo_url' else logo_url end, fitness_test = coalesce(nullif(trim(p->>'fitness_test'), ''), fitness_test),
    grades = coalesce((select array_agg(trim(g)) from jsonb_array_elements_text(p->'grades') g where trim(g) <> ''), grades)
  where id = p_assoc;
end $$;

-- ---------- season assessments ----------
create or replace function public.skor_assoc_season(p_assoc uuid, p_season text) returns jsonb
language plpgsql security definer set search_path to '' as $$
begin
  if not private.skor_assoc_staff(p_assoc, array['admin', 'secretary', 'assessor']) then raise exception 'Association staff only'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('referee_profile_id', rp.id, 'name', rp.full_name, 'grade', coalesce(m.grade, rp.badge_level), 'photo_url', rp.photo_url,
      'matches', (select count(*) from public.match_assignments ma join public.matches mm on mm.id = ma.match_id where ma.referee_profile_id = rp.id and lower(coalesce(ma.status, '')) in ('active', 'accepted', 'completed') and lower(coalesce(mm.status, '')) = 'completed' and extract(year from mm.match_date)::text = p_season)
        + (select count(*) from public.referee_external_matches x where x.referee_profile_id = rp.id and x.status = 'confirmed' and extract(year from x.match_date)::text = p_season),
      'practical', (select round(avg(x.overall)::numeric, 2) from public.match_assessments x join public.matches mm on mm.id = x.match_id where x.official_profile_id = rp.id and x.status = 'submitted' and extract(year from mm.match_date)::text = p_season),
      'practical_count', (select count(*) from public.match_assessments x join public.matches mm on mm.id = x.match_id where x.official_profile_id = rp.id and x.status = 'submitted' and extract(year from mm.match_date)::text = p_season),
      'licence_valid', exists (select 1 from public.referee_licences l where l.referee_profile_id = rp.id and l.association_id = p_assoc and l.status = 'verified' and (l.expires_on is null or l.expires_on >= current_date)),
      'record', (select to_jsonb(s) - 'decided_by' from public.referee_season_assessments s where s.association_id = p_assoc and s.referee_profile_id = rp.id and s.season = p_season)) order by rp.full_name)
    from public.referee_association_members m join public.referee_profiles rp on rp.id = m.referee_profile_id where m.association_id = p_assoc and m.status = 'active'), '[]'::jsonb);
end $$;

create or replace function public.skor_assoc_season_save(p_assoc uuid, p_profile text, p_season text, p jsonb) returns void
language plpgsql security definer set search_path to '' as $$
declare v_grade text; v_prac numeric; v_matches int; dec text := case when p->>'decision' in ('pending', 'promote', 'retain', 'demote') then p->>'decision' else 'pending' end;
begin
  if not private.skor_assoc_staff(p_assoc) then raise exception 'Association admins or secretaries only'; end if;
  if not exists (select 1 from public.referee_association_members m where m.association_id = p_assoc and m.referee_profile_id = p_profile and m.status = 'active') then raise exception 'Not an active member'; end if;
  if p_season !~ '^\d{4}$' then raise exception 'Season must be a year'; end if;
  select coalesce(m.grade, rp.badge_level) into v_grade from public.referee_association_members m join public.referee_profiles rp on rp.id = m.referee_profile_id where m.association_id = p_assoc and m.referee_profile_id = p_profile;
  select round(avg(x.overall)::numeric, 2) into v_prac from public.match_assessments x join public.matches mm on mm.id = x.match_id where x.official_profile_id = p_profile and x.status = 'submitted' and extract(year from mm.match_date)::text = p_season;
  select (select count(*) from public.match_assignments ma join public.matches mm on mm.id = ma.match_id where ma.referee_profile_id = p_profile and lower(coalesce(ma.status, '')) in ('active', 'accepted', 'completed') and lower(coalesce(mm.status, '')) = 'completed' and extract(year from mm.match_date)::text = p_season)
    + (select count(*) from public.referee_external_matches x where x.referee_profile_id = p_profile and x.status = 'confirmed' and extract(year from x.match_date)::text = p_season) into v_matches;
  insert into public.referee_season_assessments as s (association_id, referee_profile_id, season, fitness_result, fitness_passed, exam_score, cpd_sessions, practical_avg, matches_count, decision, grade_before, grade_after, notes, decided_by, decided_at)
  values (p_assoc, p_profile, p_season, left(p->>'fitness_result', 120), (p->>'fitness_passed')::boolean, nullif(p->>'exam_score', '')::numeric, coalesce(nullif(p->>'cpd_sessions', '')::int, 0), v_prac, v_matches, dec,
    v_grade, case when dec in ('promote', 'demote') then nullif(p->>'grade_after', '') else v_grade end, left(p->>'notes', 2000), case when dec <> 'pending' then auth.uid() end, case when dec <> 'pending' then now() end)
  on conflict (association_id, referee_profile_id, season) do update set fitness_result = excluded.fitness_result, fitness_passed = excluded.fitness_passed, exam_score = excluded.exam_score, cpd_sessions = excluded.cpd_sessions,
    practical_avg = excluded.practical_avg, matches_count = excluded.matches_count, decision = excluded.decision, grade_after = excluded.grade_after, notes = excluded.notes,
    decided_by = excluded.decided_by, decided_at = excluded.decided_at, updated_at = now();
  if dec in ('promote', 'demote') and nullif(p->>'grade_after', '') is not null then
    update public.referee_association_members set grade = p->>'grade_after', updated_at = now() where association_id = p_assoc and referee_profile_id = p_profile;
    update public.referee_profiles set badge_level = p->>'grade_after', updated_at = now() where id = p_profile;
  end if;
end $$;

-- ---------- match assessments (assessor) ----------
create or replace function public.skor_assess_form(p_match text) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare m public.matches; me public.referee_profiles := private.skor_ref_me(); a public.match_assignments; can_manage boolean;
begin
  select * into m from public.matches where id = p_match;
  if m.id is null then raise exception 'Match not found'; end if;
  can_manage := private.skor_ref_can_manage_t(m.tournament_id);
  select * into a from public.match_assignments x where x.match_id = p_match and x.role = 'referee_assessor' and private.skor_ref_is_mine(x) and lower(coalesce(x.status, '')) in ('accepted', 'active', 'completed') limit 1;
  if a.id is null and not can_manage then raise exception 'Only the match assessor or the organiser can open assessments'; end if;
  return jsonb_build_object('is_assessor', a.id is not null, 'can_manage', can_manage,
    'match', jsonb_build_object('id', m.id, 'home', m.home_team_name, 'away', m.away_team_name, 'home_score', m.home_score, 'away_score', m.away_score, 'status', m.status, 'date', m.match_date, 'venue', m.venue,
      'tournament', (select name from public.tournaments where id = m.tournament_id)),
    'officials', coalesce((select jsonb_agg(jsonb_build_object('referee_profile_id', b.referee_profile_id, 'name', coalesce(bp.full_name, b.official_display_name), 'role', b.role,
        'assessment', (select to_jsonb(x) from public.match_assessments x where x.match_id = p_match and x.official_profile_id = b.referee_profile_id and (a.id is null or x.assessor_profile_id = me.id) order by x.updated_at desc limit 1))
      order by array_position(array['referee', 'centre_referee', 'assistant_referee_1', 'assistant_referee_2', 'fourth_official'], b.role))
      from public.match_assignments b left join public.referee_profiles bp on bp.id = b.referee_profile_id
      where b.match_id = p_match and b.referee_profile_id is not null and b.role in ('referee', 'centre_referee', 'assistant_referee_1', 'assistant_referee_2', 'fourth_official') and lower(coalesce(b.status, '')) in ('accepted', 'active', 'completed')), '[]'::jsonb),
    'referee_report', (select jsonb_build_object('status', r.status, 'referee_comments', r.referee_comments, 'disciplinary_notes', r.disciplinary_notes, 'incidents', r.incidents) from public.referee_match_reports r where r.match_id = p_match order by r.created_at desc limit 1),
    'commissioner_report', (select jsonb_build_object('status', c.status, 'payload', c.payload, 'recommendation', c.recommendation) from public.commissioner_reports c where c.match_id = p_match and c.status in ('submitted', 'verified') limit 1));
end $$;

create or replace function public.skor_assess_save(p_match text, p_official text, p jsonb, p_submit boolean default false) returns void
language plpgsql security definer set search_path to '' as $$
declare m public.matches; me public.referee_profiles := private.skor_ref_me(); a public.match_assignments; b public.match_assignments; sc jsonb; o numeric; x public.match_assessments;
begin
  select * into m from public.matches where id = p_match;
  if m.id is null then raise exception 'Match not found'; end if;
  if lower(coalesce(m.status, '')) <> 'completed' then raise exception 'Assess after the match is completed'; end if;
  select * into a from public.match_assignments z where z.match_id = p_match and z.role = 'referee_assessor' and private.skor_ref_is_mine(z) and lower(coalesce(z.status, '')) in ('accepted', 'active', 'completed') limit 1;
  if a.id is null or me.id is null then raise exception 'Only the match assessor can assess'; end if;
  if p_official = me.id then raise exception 'You cannot assess yourself'; end if;
  select * into b from public.match_assignments z where z.match_id = p_match and z.referee_profile_id = p_official and z.role in ('referee', 'centre_referee', 'assistant_referee_1', 'assistant_referee_2', 'fourth_official') and lower(coalesce(z.status, '')) in ('accepted', 'active', 'completed') limit 1;
  if b.id is null then raise exception 'This official was not in the crew'; end if;
  select * into x from public.match_assessments where match_id = p_match and assessor_profile_id = me.id and official_profile_id = p_official;
  if x.status = 'submitted' then raise exception 'This assessment has been submitted'; end if;
  sc := jsonb_build_object('control', least(10, greatest(1, coalesce((p->'scores'->>'control')::numeric, 7))), 'positioning', least(10, greatest(1, coalesce((p->'scores'->>'positioning')::numeric, 7))),
    'decisions', least(10, greatest(1, coalesce((p->'scores'->>'decisions')::numeric, 7))), 'fitness', least(10, greatest(1, coalesce((p->'scores'->>'fitness')::numeric, 7))),
    'teamwork', least(10, greatest(1, coalesce((p->'scores'->>'teamwork')::numeric, 7))));
  o := round(((sc->>'control')::numeric + (sc->>'positioning')::numeric + (sc->>'decisions')::numeric * 2 + (sc->>'fitness')::numeric + (sc->>'teamwork')::numeric) / 6.0, 2);
  insert into public.match_assessments (match_id, tournament_id, assessor_profile_id, official_profile_id, official_role, scores, overall, key_incidents, development_points, status, submitted_at)
  values (p_match, m.tournament_id, me.id, p_official, b.role, sc, o, left(p->>'key_incidents', 4000), left(p->>'development_points', 4000), case when p_submit then 'submitted' else 'draft' end, case when p_submit then now() end)
  on conflict (match_id, assessor_profile_id, official_profile_id) do update set scores = excluded.scores, overall = excluded.overall, key_incidents = excluded.key_incidents, development_points = excluded.development_points,
    status = excluded.status, submitted_at = excluded.submitted_at, updated_at = now();
  if p_submit then
    insert into public.app_notifications (user_id, type, title, body, action_url, entity_type, entity_id)
    select rp.user_id::uuid, 'assessment', 'New match assessment', 'Your assessment for ' || m.home_team_name || ' vs ' || m.away_team_name || ' is ready (' || o || '/10).', '/referee/credentials', 'match', p_match
    from public.referee_profiles rp where rp.id = p_official and rp.user_id ~* '^[0-9a-f-]{36}$';
  end if;
end $$;

-- ---------- commissioner report ----------
create or replace function public.skor_comm_report(p_match text) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare m public.matches; me public.referee_profiles := private.skor_ref_me(); a public.match_assignments; r public.commissioner_reports; can_manage boolean;
begin
  select * into m from public.matches where id = p_match;
  if m.id is null then raise exception 'Match not found'; end if;
  can_manage := private.skor_ref_can_manage_t(m.tournament_id);
  select * into a from public.match_assignments x where x.match_id = p_match and x.role = 'match_commissioner' and private.skor_ref_is_mine(x) and lower(coalesce(x.status, '')) in ('accepted', 'active', 'completed') limit 1;
  if a.id is null and not can_manage and not exists (select 1 from public.match_assignments x where x.match_id = p_match and x.role = 'referee_assessor' and private.skor_ref_is_mine(x)) then raise exception 'Only the match commissioner or the organiser can open this report'; end if;
  select * into r from public.commissioner_reports x where x.match_id = p_match and (a.id is null or x.commissioner_profile_id = me.id) order by x.updated_at desc limit 1;
  return jsonb_build_object('can_manage', can_manage, 'can_edit', a.id is not null and me.id is not null and (r.id is null or r.status in ('draft', 'returned')),
    'match', jsonb_build_object('id', m.id, 'home', m.home_team_name, 'away', m.away_team_name, 'home_score', m.home_score, 'away_score', m.away_score, 'status', m.status, 'date', m.match_date, 'time', m.match_time, 'venue', m.venue,
      'tournament', (select name from public.tournaments where id = m.tournament_id)),
    'report', case when r.id is not null then to_jsonb(r) end, 'commissioner', (select full_name from public.referee_profiles where id = r.commissioner_profile_id));
end $$;

create or replace function public.skor_comm_report_save(p_match text, p jsonb, p_submit boolean default false) returns void
language plpgsql security definer set search_path to '' as $$
declare m public.matches; me public.referee_profiles := private.skor_ref_me(); a public.match_assignments; r public.commissioner_reports;
begin
  select * into m from public.matches where id = p_match;
  if m.id is null then raise exception 'Match not found'; end if;
  select * into a from public.match_assignments x where x.match_id = p_match and x.role = 'match_commissioner' and private.skor_ref_is_mine(x) and lower(coalesce(x.status, '')) in ('accepted', 'active', 'completed') limit 1;
  if a.id is null or me.id is null then raise exception 'Only the match commissioner can write this report'; end if;
  select * into r from public.commissioner_reports where match_id = p_match and commissioner_profile_id = me.id;
  if r.id is not null and r.status not in ('draft', 'returned') then raise exception 'This report has been submitted'; end if;
  insert into public.commissioner_reports (match_id, tournament_id, commissioner_profile_id, payload, recommendation, status, submitted_at)
  values (p_match, m.tournament_id, me.id, coalesce(p->'payload', '{}'::jsonb), case when p->>'recommendation' in ('no_action', 'warning', 'disciplinary') then p->>'recommendation' else 'no_action' end,
    case when p_submit then 'submitted' else 'draft' end, case when p_submit then now() end)
  on conflict (match_id, commissioner_profile_id) do update set payload = excluded.payload, recommendation = excluded.recommendation, status = excluded.status, submitted_at = excluded.submitted_at,
    return_note = case when p_submit then null else public.commissioner_reports.return_note end, updated_at = now();
  if p_submit then
    insert into public.app_notifications (user_id, type, title, body, action_url, entity_type, entity_id)
    select t.created_by, 'commissioner_report', 'Commissioner report submitted', coalesce(me.full_name, 'The commissioner') || ' submitted the report for ' || m.home_team_name || ' vs ' || m.away_team_name || '.',
      '/referee/commissioner/' || m.id, 'match', m.id
    from public.tournaments t where t.id = m.tournament_id and t.created_by is not null;
  end if;
end $$;

create or replace function public.skor_comm_report_review(p_report uuid, p_accept boolean, p_note text default null) returns void
language plpgsql security definer set search_path to '' as $$
declare r public.commissioner_reports; rp public.referee_profiles;
begin
  select * into r from public.commissioner_reports where id = p_report;
  if r.id is null then raise exception 'Report not found'; end if;
  if not private.skor_ref_can_manage_t(r.tournament_id) then raise exception 'Organisers only'; end if;
  if r.status <> 'submitted' then raise exception 'Only submitted reports can be reviewed'; end if;
  if not p_accept and length(trim(coalesce(p_note, ''))) < 3 then raise exception 'Say what needs changing'; end if;
  update public.commissioner_reports set status = case when p_accept then 'verified' else 'returned' end, return_note = case when p_accept then null else trim(p_note) end, reviewed_by = auth.uid(), reviewed_at = now(), updated_at = now() where id = p_report;
  select * into rp from public.referee_profiles where id = r.commissioner_profile_id;
  if rp.user_id ~* '^[0-9a-f-]{36}$' then
    insert into public.app_notifications (user_id, type, title, body, action_url, entity_type, entity_id)
    values (rp.user_id::uuid, 'commissioner_report', case when p_accept then 'Commissioner report accepted' else 'Commissioner report returned' end, case when p_accept then 'Your report was accepted.' else 'Changes needed: ' || trim(p_note) end, '/referee/commissioner/' || r.match_id, 'match', r.match_id);
  end if;
end $$;

-- Organiser reviews list now includes commissioner reports and assessments.
create or replace function public.skor_ref_reviews(p_tournament text) returns jsonb
language plpgsql stable security definer set search_path to '' as $$
begin
  if not private.skor_ref_can_manage_t(p_tournament) then raise exception 'Organisers only'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('match_id', m.id, 'home', m.home_team_name, 'away', m.away_team_name, 'home_score', m.home_score, 'away_score', m.away_score, 'date', m.match_date,
      'report', (select jsonb_build_object('id', r.id, 'status', r.status, 'submitted_at', r.submitted_at, 'referee', rp.full_name) from public.referee_match_reports r left join public.referee_profiles rp on rp.id = r.referee_profile_id where r.match_id = m.id order by r.created_at desc limit 1),
      'commissioner_report', (select jsonb_build_object('id', c.id, 'status', c.status, 'recommendation', c.recommendation) from public.commissioner_reports c where c.match_id = m.id order by c.updated_at desc limit 1),
      'has_commissioner', exists (select 1 from public.match_assignments z where z.match_id = m.id and z.role = 'match_commissioner' and lower(coalesce(z.status, '')) in ('accepted', 'active', 'completed')),
      'assessments', (select count(*) from public.match_assessments x where x.match_id = m.id and x.status = 'submitted'),
      'has_assessor', exists (select 1 from public.match_assignments z where z.match_id = m.id and z.role = 'referee_assessor' and lower(coalesce(z.status, '')) in ('accepted', 'active', 'completed')),
      'officials', coalesce((select jsonb_agg(jsonb_build_object('referee_profile_id', a.referee_profile_id, 'name', coalesce(rp.full_name, a.official_display_name), 'role', a.role,
          'my_rating', (select to_jsonb(rr) - 'rated_by' from public.referee_ratings rr where rr.match_id = m.id and rr.referee_profile_id = a.referee_profile_id and rr.rated_by = auth.uid())))
        from public.match_assignments a left join public.referee_profiles rp on rp.id = a.referee_profile_id
        where a.match_id = m.id and a.role <> 'referee_assessor' and lower(coalesce(a.status, '')) in ('accepted', 'active', 'completed')), '[]'::jsonb))
    order by m.match_date desc nulls last)
    from public.matches m where m.tournament_id = p_tournament and lower(coalesce(m.status, '')) = 'completed'
      and exists (select 1 from public.match_assignments a where a.match_id = m.id and lower(coalesce(a.status, '')) in ('accepted', 'active', 'completed'))), '[]'::jsonb);
end $$;

-- Public official profile (licence badge, associations, experience by role). No contact details.
create or replace function public.skor_ref_public_profile(p_id text) returns jsonb
language sql stable security definer set search_path to '' as $$
  select jsonb_build_object('official_roles', rp.official_roles, 'commissioner_matches', rp.commissioner_matches, 'assessments_done', rp.assessments_done,
    'external_matches_confirmed', rp.external_matches_confirmed, 'assessment_count', rp.assessment_count,
    'licence', (select jsonb_build_object('association', a.name, 'grade', l.grade, 'expires_on', l.expires_on, 'valid', l.expires_on is null or l.expires_on >= current_date)
      from public.referee_licences l left join public.referee_associations a on a.id = l.association_id where l.referee_profile_id = rp.id and l.status = 'verified' order by l.verified_at desc nulls last limit 1),
    'associations', coalesce((select jsonb_agg(jsonb_build_object('name', a.name, 'short_name', a.short_name, 'grade', m.grade)) from public.referee_association_members m join public.referee_associations a on a.id = m.association_id
      where m.referee_profile_id = rp.id and m.status = 'active'), '[]'::jsonb),
    'outside', coalesce((select jsonb_agg(jsonb_build_object('match_date', x.match_date, 'home_team', x.home_team, 'away_team', x.away_team, 'competition_name', x.competition_name, 'role', x.role, 'confirmed_by', x.confirmed_by_type) order by x.match_date desc)
      from (select * from public.referee_external_matches where referee_profile_id = rp.id and status = 'confirmed' order by match_date desc limit 30) x), '[]'::jsonb))
  from public.referee_profiles rp where rp.id = p_id and coalesce(rp.is_public, true);
$$;


-- Assessors are private: never in the public crew. Status counts commissioner reports and assessments due.
create or replace function public.skor_ref_public_crew(p_match_id text) returns jsonb
language sql stable security definer set search_path to '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('role', a.role, 'name', coalesce(rp.full_name, a.official_display_name), 'referee_profile_id', case when coalesce(rp.is_public, false) then rp.id end, 'badge_level', rp.badge_level,
      'licence_verified', exists (select 1 from public.referee_licences l where l.referee_profile_id = rp.id and l.status = 'verified' and (l.expires_on is null or l.expires_on >= current_date)))
    order by array_position(array['referee', 'centre_referee', 'assistant_referee_1', 'assistant_referee_2', 'fourth_official', 'reserve_official', 'match_commissioner'], a.role)), '[]'::jsonb)
  from public.match_assignments a join public.matches m on m.id = a.match_id left join public.referee_profiles rp on rp.id = a.referee_profile_id
  left join public.tournament_referee_settings s on s.tournament_id = m.tournament_id
  where a.match_id = p_match_id and a.role <> 'referee_assessor' and lower(coalesce(a.status, '')) in ('accepted', 'active', 'completed') and coalesce(s.show_crew_publicly, true);
$$;

create or replace function public.skor_ref_status() returns jsonb
language sql stable security definer set search_path to '' as $$
  select jsonb_build_object('has_profile', (select id from private.skor_ref_me()) is not null,
    'pending', (select count(*) from public.match_assignments a where private.skor_ref_is_mine(a) and lower(coalesce(a.status, '')) = 'pending'),
    'upcoming', (select count(*) from public.match_assignments a join public.matches m on m.id = a.match_id where private.skor_ref_is_mine(a) and lower(coalesce(a.status, 'active')) in ('pending', 'accepted', 'active') and lower(coalesce(m.status, '')) <> 'completed'),
    'reports_due', (select count(*) from public.match_assignments a join public.matches m on m.id = a.match_id where private.skor_ref_is_mine(a) and lower(coalesce(a.status, '')) in ('accepted', 'active', 'completed') and lower(coalesce(m.status, '')) = 'completed' and (
       (a.role in ('referee', 'centre_referee') and not exists (select 1 from public.referee_match_reports r where r.match_id = m.id and r.status in ('submitted', 'verified')))
       or (a.role = 'match_commissioner' and not exists (select 1 from public.commissioner_reports c where c.match_id = m.id and c.commissioner_profile_id = a.referee_profile_id and c.status in ('submitted', 'verified')))
       or (a.role = 'referee_assessor' and not exists (select 1 from public.match_assessments x where x.match_id = m.id and x.assessor_profile_id = a.referee_profile_id and x.status = 'submitted')))),
    'invites', (select count(*) from public.tournament_referees tr where tr.status = 'invited' and (tr.user_id = auth.uid()::text or lower(tr.email) = private.skor_ref_my_email() or tr.referee_profile_id = (select id from private.skor_ref_me()))),
    'association_staff', coalesce((select jsonb_agg(jsonb_build_object('id', a.id, 'name', coalesce(a.short_name, a.name), 'role', m.role)) from public.referee_association_members m join public.referee_associations a on a.id = m.association_id
      where m.status = 'active' and m.role in ('admin', 'secretary', 'assessor') and (m.user_id = auth.uid()::text or m.referee_profile_id = (select id from private.skor_ref_me()))), '[]'::jsonb));
$$;

-- Dashboard: commissioner report and assessment status per assignment; the assessor stays hidden from the rest of the crew.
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
        'comm_report', case when a.role = 'match_commissioner' then (select jsonb_build_object('id', c.id, 'status', c.status, 'return_note', c.return_note) from public.commissioner_reports c where c.match_id = m.id and c.commissioner_profile_id = coalesce(a.referee_profile_id, me.id)) end,
        'assessed', case when a.role = 'referee_assessor' then (select count(*) from public.match_assessments x where x.match_id = m.id and x.assessor_profile_id = coalesce(a.referee_profile_id, me.id) and x.status = 'submitted') end,
        'to_assess', case when a.role = 'referee_assessor' then (select count(*) from public.match_assignments z where z.match_id = m.id and z.referee_profile_id is not null and z.role in ('referee', 'centre_referee', 'assistant_referee_1', 'assistant_referee_2', 'fourth_official') and lower(coalesce(z.status, '')) in ('accepted', 'active', 'completed')) end,
        'crew', (select jsonb_agg(jsonb_build_object('role', b.role, 'name', coalesce(bp.full_name, b.official_display_name), 'status', lower(coalesce(b.status, '')))) from public.match_assignments b left join public.referee_profiles bp on bp.id = b.referee_profile_id
          where b.match_id = m.id and (b.role <> 'referee_assessor' or a.role = 'referee_assessor') and lower(coalesce(b.status, 'active')) in ('pending', 'accepted', 'active', 'completed')))
      order by m.match_date desc nulls last, m.match_time desc nulls last)
      from public.match_assignments a join public.matches m on m.id = a.match_id left join public.tournaments t on t.id = m.tournament_id
      left join public.tournament_referee_settings s on s.tournament_id = m.tournament_id
      where private.skor_ref_is_mine(a) and lower(coalesce(a.status, 'active')) in ('pending', 'accepted', 'active', 'completed', 'declined')), '[]'::jsonb));
end $$;

-- ---------- emails ----------
insert into public.email_templates (id, name, category, audience, trigger_event, subject_template, description, status, is_transactional, preheader_template, title_template, body_template, button_label_template, button_url_template, variables, channels)
values
 ('official-match-confirm', 'Confirm a match official', 'officials', 'organisers', 'official.match.confirm', 'Please confirm: {{referee}} officiated {{match}}',
  'One-tap confirmation of a match officiated outside SKOR.', 'active', true, 'One tap to confirm, no account needed', 'Did {{referee}} officiate at your competition?',
  '{{referee}} says they were the {{role}} for {{match}} on {{date}} ({{competition}}). Please confirm or correct it with one tap, no account needed. SKOR Africa keeps verified records for match officials and also runs competitions like yours for free: live scores, player records, referee crews and ready-to-post graphics.',
  'Confirm or correct', '{{confirm_url}}', '["referee","role","match","date","competition","organiser","confirm_url"]'::jsonb, '["email"]'::jsonb),
 ('association-invite', 'Association invitation', 'officials', 'referees', 'association.invited', 'You have been added to {{association}} on SKOR Africa',
  'Invitation to a referees'' association workspace.', 'active', true, 'Your association is on SKOR Africa', 'Welcome to {{association}} on SKOR',
  '{{association}} has added you on SKOR Africa as {{role}}. Sign in or create a free account with this email to see your association, verify your licence and keep your officiating record.',
  'Open SKOR', '{{join_url}}', '["association","role","join_url"]'::jsonb, '["email"]'::jsonb)
on conflict (id) do update set subject_template = excluded.subject_template, title_template = excluded.title_template, body_template = excluded.body_template,
  button_label_template = excluded.button_label_template, button_url_template = excluded.button_url_template, status = 'active', updated_at = now();

-- ---------- grants ----------
grant execute on function public.skor_assoc_create(jsonb) to authenticated;
grant execute on function public.skor_assoc_add_staff(uuid, text, text) to authenticated;
grant execute on function public.skor_assoc_list() to anon, authenticated;
grant execute on function public.skor_ref_credentials() to authenticated;
grant execute on function public.skor_assoc_join(uuid, text, text) to authenticated;
grant execute on function public.skor_ref_licence_submit(jsonb) to authenticated;
grant execute on function public.skor_assoc_licence_review(uuid, boolean, text) to authenticated;
grant execute on function public.skor_ref_external_save(jsonb) to authenticated;
grant execute on function public.skor_ref_external_add_document(uuid, text, text, text) to authenticated;
grant execute on function public.skor_ref_external_delete(uuid) to authenticated;
grant execute on function public.skor_ref_external_list() to authenticated;
grant execute on function public.skor_ref_external_request(uuid) to authenticated;
grant execute on function public.skor_external_confirm_view(text) to anon, authenticated;
grant execute on function public.skor_external_confirm(text, boolean, text, boolean, boolean) to anon, authenticated;
grant execute on function public.skor_assoc_external_review(uuid, boolean, text) to authenticated;
grant execute on function public.skor_leads(text) to authenticated;
grant execute on function public.skor_lead_update(uuid, text, text) to authenticated;
grant execute on function public.skor_assoc_dashboard(uuid) to authenticated;
grant execute on function public.skor_assoc_member_update(uuid, jsonb) to authenticated;
grant execute on function public.skor_assoc_update(uuid, jsonb) to authenticated;
grant execute on function public.skor_assoc_season(uuid, text) to authenticated;
grant execute on function public.skor_assoc_season_save(uuid, text, text, jsonb) to authenticated;
grant execute on function public.skor_assess_form(text) to authenticated;
grant execute on function public.skor_assess_save(text, text, jsonb, boolean) to authenticated;
grant execute on function public.skor_comm_report(text) to authenticated;
grant execute on function public.skor_comm_report_save(text, jsonb, boolean) to authenticated;
grant execute on function public.skor_comm_report_review(uuid, boolean, text) to authenticated;
grant execute on function public.skor_ref_public_profile(text) to anon, authenticated;
revoke execute on function private.skor_evidence_can_read(text) from public, anon;
grant execute on function private.skor_evidence_can_read(text) to authenticated;

-- Refresh stats for linked profiles.
do $$ declare r record; begin for r in select id from public.referee_profiles loop perform public.recalculate_referee_stats(r.id); end loop; end $$;
