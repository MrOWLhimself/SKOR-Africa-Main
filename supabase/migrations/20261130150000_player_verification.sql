-- v333: Verified badge for players. Safe to re-run.
-- A player who has claimed their profile uploads an ID (national ID, passport, driver's licence, voter's card, school ID,
-- birth certificate) with their legal name and date of birth. An admin compares them and approves or rejects.
-- Approval marks the profile verified and records the date of birth (age on the CV). The document sits in a PRIVATE
-- bucket that only the player and admins can open, and the admin screen deletes it once the request is decided.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('player-verification', 'player-verification', false, 5242880, array['image/jpeg', 'image/png', 'image/webp', 'application/pdf'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists player_verification_owner_insert on storage.objects;
create policy player_verification_owner_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'player-verification' and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists player_verification_read on storage.objects;
create policy player_verification_read on storage.objects for select to authenticated
  using (bucket_id = 'player-verification' and ((storage.foldername(name))[1] = auth.uid()::text or private.current_user_is_admin()));
drop policy if exists player_verification_delete on storage.objects;
create policy player_verification_delete on storage.objects for delete to authenticated
  using (bucket_id = 'player-verification' and ((storage.foldername(name))[1] = auth.uid()::text or private.current_user_is_admin()));

create table if not exists public.player_verification_requests (
  id uuid primary key default gen_random_uuid(),
  profile_id text not null,
  user_id uuid not null,
  legal_name text not null,
  date_of_birth date not null,
  document_type text not null check (document_type in ('national_id', 'passport', 'drivers_licence', 'voters_card', 'school_id', 'birth_certificate')),
  document_path text,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected', 'cancelled')),
  decision_reason text,
  reviewed_by uuid,
  reviewed_at timestamptz,
  document_deleted_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists player_verification_requests_status_idx on public.player_verification_requests (status, created_at);
create unique index if not exists player_verification_one_pending on public.player_verification_requests (profile_id) where status = 'pending';
alter table public.player_verification_requests enable row level security; -- no policies: only through the functions below
revoke all on public.player_verification_requests from anon, authenticated;

-- Player: send a request for a profile they own.
create or replace function public.skor_request_player_verification(p_profile_id text, p_legal_name text, p_date_of_birth date, p_document_type text, p_document_path text)
returns jsonb language plpgsql security definer set search_path to '' as $$
declare prof public.player_profiles%rowtype; rid uuid;
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  select * into prof from public.player_profiles where id::text = p_profile_id;
  if not found then raise exception 'Player profile not found'; end if;
  if prof.user_id is null or prof.user_id::text <> auth.uid()::text then raise exception 'Only the player who claimed this profile can ask for verification'; end if;
  if lower(coalesce(prof.verification_status, '')) in ('verified', 'approved') then raise exception 'This profile is already verified'; end if;
  if coalesce(trim(p_legal_name), '') = '' then raise exception 'Enter your full name as it is on the document'; end if;
  if p_date_of_birth is null or p_date_of_birth > current_date - interval '8 years' or p_date_of_birth < current_date - interval '80 years' then raise exception 'Enter a real date of birth'; end if;
  if p_document_type not in ('national_id', 'passport', 'drivers_licence', 'voters_card', 'school_id', 'birth_certificate') then raise exception 'Choose the type of document'; end if;
  if coalesce(p_document_path, '') = '' or split_part(p_document_path, '/', 1) <> auth.uid()::text then raise exception 'Upload a photo or scan of the document'; end if;
  if exists (select 1 from public.player_verification_requests where profile_id = p_profile_id and status = 'pending') then
    raise exception 'Your verification request is already waiting for review';
  end if;
  insert into public.player_verification_requests (profile_id, user_id, legal_name, date_of_birth, document_type, document_path)
  values (p_profile_id, auth.uid(), trim(p_legal_name), p_date_of_birth, p_document_type, p_document_path) returning id into rid;
  return jsonb_build_object('id', rid, 'status', 'pending');
end $$;

-- Player: their latest request for a profile (status + reason only).
create or replace function public.skor_my_player_verification(p_profile_id text) returns jsonb
language sql stable security definer set search_path to '' as $$
  select jsonb_build_object('status', r.status, 'reason', r.decision_reason, 'requested_at', r.created_at, 'reviewed_at', r.reviewed_at)
  from public.player_verification_requests r
  where r.profile_id = p_profile_id and r.user_id = auth.uid()
  order by r.created_at desc limit 1;
$$;

-- Admin: the review queue.
create or replace function public.skor_player_verification_queue(p_status text default 'pending') returns jsonb
language plpgsql stable security definer set search_path to '' as $$
begin
  if not coalesce(private.current_user_is_admin(), false) then raise exception 'Admins only' using errcode = '42501'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object(
      'id', r.id, 'profile_id', r.profile_id, 'profile_name', p.full_name, 'slug', coalesce(p.public_slug, p.id::text), 'photo', p.photo_url,
      'legal_name', r.legal_name, 'date_of_birth', r.date_of_birth, 'age', private.age_on(r.date_of_birth),
      'dob_on_record', (select sp.date_of_birth from public.sport_people sp where sp.id::text = p.sport_person_id::text),
      'document_type', r.document_type, 'document_path', case when r.document_deleted_at is null then r.document_path end,
      'status', r.status, 'reason', r.decision_reason, 'requested_at', r.created_at, 'reviewed_at', r.reviewed_at,
      'teams', (select string_agg(distinct coalesce(tm.name, '') || ' (' || coalesce(t.name, '') || ')', '; ')
                from public.tournament_players tp left join public.teams tm on tm.id = tp.team_id left join public.tournaments t on t.id = tp.tournament_id
                where tp.profile_id::text = r.profile_id),
      'matches', (select count(distinct pmr.match_id) from public.player_match_records pmr where pmr.profile_id::text = r.profile_id))
    order by r.created_at)
    from public.player_verification_requests r left join public.player_profiles p on p.id::text = r.profile_id
    where r.status = coalesce(nullif(p_status, ''), 'pending') or (p_status = 'all')), '[]'::jsonb);
end $$;

-- Admin: approve or reject.
create or replace function public.skor_review_player_verification(p_request_id uuid, p_approve boolean, p_reason text default null)
returns jsonb language plpgsql security definer set search_path to '' as $$
declare r public.player_verification_requests%rowtype; prof public.player_profiles%rowtype;
begin
  if not coalesce(private.current_user_is_admin(), false) then raise exception 'Admins only' using errcode = '42501'; end if;
  select * into r from public.player_verification_requests where id = p_request_id for update;
  if not found then raise exception 'Request not found'; end if;
  if r.status <> 'pending' then raise exception 'This request was already %', r.status; end if;
  if not p_approve and coalesce(trim(p_reason), '') = '' then raise exception 'Give the player a reason (e.g. the photo is unreadable)'; end if;
  update public.player_verification_requests set status = case when p_approve then 'approved' else 'rejected' end,
    decision_reason = nullif(trim(p_reason), ''), reviewed_by = auth.uid(), reviewed_at = now() where id = r.id;
  if p_approve then
    select * into prof from public.player_profiles where id::text = r.profile_id;
    update public.player_profiles set verification_status = 'verified', age = private.age_on(r.date_of_birth) where id::text = r.profile_id;
    if prof.sport_person_id is not null then
      update public.sport_people set date_of_birth = r.date_of_birth where id::text = prof.sport_person_id::text;
    end if;
  end if;
  return jsonb_build_object('id', r.id, 'status', case when p_approve then 'approved' else 'rejected' end, 'document_path', r.document_path);
end $$;

-- Admin: record that the document file was deleted after the decision.
create or replace function public.skor_mark_verification_document_deleted(p_request_id uuid) returns void
language plpgsql security definer set search_path to '' as $$
begin
  if not coalesce(private.current_user_is_admin(), false) then raise exception 'Admins only' using errcode = '42501'; end if;
  update public.player_verification_requests set document_deleted_at = now() where id = p_request_id and status <> 'pending';
end $$;

revoke execute on function public.skor_request_player_verification(text, text, date, text, text) from public, anon;
revoke execute on function public.skor_my_player_verification(text) from public, anon;
revoke execute on function public.skor_player_verification_queue(text) from public, anon;
revoke execute on function public.skor_review_player_verification(uuid, boolean, text) from public, anon;
revoke execute on function public.skor_mark_verification_document_deleted(uuid) from public, anon;
grant execute on function public.skor_request_player_verification(text, text, date, text, text) to authenticated;
grant execute on function public.skor_my_player_verification(text) to authenticated;
grant execute on function public.skor_player_verification_queue(text) to authenticated;
grant execute on function public.skor_review_player_verification(uuid, boolean, text) to authenticated;
grant execute on function public.skor_mark_verification_document_deleted(uuid) to authenticated;

-- Check
select (select public from storage.buckets where id = 'player-verification') as bucket_public,
  to_regclass('public.player_verification_requests') is not null as requests_table;
