-- Write for SKOR (newsroom writers) and Campus Rep applications.
-- The table is reached only through the functions below: anyone can apply, newsroom publishers review
-- writers, platform admins review both. Approving a writer creates their author page and writer access.

create table if not exists public.skor_applications (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('writer', 'campus_rep')),
  status text not null default 'new' check (status in ('new', 'shortlisted', 'approved', 'declined')),
  full_name text not null,
  email text not null,
  phone text,
  institution text,
  city text,
  country_code text,
  details jsonb not null default '{}'::jsonb,
  user_id text,
  author_slug text,
  review_note text,
  reviewed_by text,
  reviewed_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists skor_applications_kind_status on public.skor_applications (kind, status, created_at desc);
create index if not exists skor_applications_email on public.skor_applications (lower(email), kind);
alter table public.skor_applications enable row level security;
revoke all on public.skor_applications from anon, authenticated;

create or replace function private.skor_application_can_review(p_kind text)
returns boolean language sql stable security definer set search_path = '' as $$
  select case
    when auth.uid() is null then false
    when private.current_user_is_admin() then true
    when p_kind = 'writer' then coalesce(private.newsroom_role(), '') = 'publisher'
    else false end
$$;

create or replace function public.skor_apply(p_kind text, p_data jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  d jsonb := coalesce(p_data, '{}'::jsonb);
  v_name text := left(trim(coalesce(d->>'full_name', '')), 120);
  v_email text := lower(left(trim(coalesce(d->>'email', '')), 180));
  v_inst text := nullif(left(trim(coalesce(d->>'institution', '')), 180), '');
  v_details jsonb := '{}'::jsonb;
  k text;
  v_id uuid;
begin
  if p_kind not in ('writer', 'campus_rep') then raise exception 'Unknown application type'; end if;
  if length(v_name) < 2 or v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'Please enter your full name and a valid email address.'; end if;
  if p_kind = 'campus_rep' and v_inst is null then raise exception 'Please enter your institution.'; end if;
  if p_kind = 'campus_rep' and length(trim(coalesce(d->>'phone', ''))) < 7 then raise exception 'Please enter a phone or WhatsApp number.'; end if;
  if p_kind = 'writer' and length(trim(coalesce(d->>'experience', ''))) < 20 then raise exception 'Tell us a little about your writing experience.'; end if;
  if p_kind = 'campus_rep' and length(trim(coalesce(d->>'motivation', ''))) < 20 then raise exception 'Tell us why you want to be a Campus Rep.'; end if;
  if exists (select 1 from public.skor_applications a where lower(a.email) = v_email and a.kind = p_kind
             and a.status in ('new', 'shortlisted') and a.created_at > now() - interval '30 days') then
    raise exception 'You already have an application in review. We will reply by email.';
  end if;
  if (select count(*) from public.skor_applications where created_at > now() - interval '1 hour') >= 60 then
    raise exception 'We are receiving a lot of applications right now. Please try again in an hour.';
  end if;
  -- Keep only known answer fields, each trimmed to a sensible length.
  foreach k in array array['beats','competitions','experience','samples','bio','x_handle','faculty','level','campus_competitions','involvement','motivation','socials'] loop
    if nullif(trim(coalesce(d->>k, '')), '') is not null then
      v_details := v_details || jsonb_build_object(k, left(trim(d->>k), 3000));
    end if;
  end loop;
  insert into public.skor_applications (kind, full_name, email, phone, institution, city, country_code, details, user_id)
  values (p_kind, v_name, v_email,
          nullif(left(trim(coalesce(d->>'phone', '')), 80), ''), v_inst,
          nullif(left(trim(coalesce(d->>'city', '')), 120), ''),
          nullif(upper(left(trim(coalesce(d->>'country_code', '')), 2)), ''),
          v_details, auth.uid()::text)
  returning id into v_id;
  return jsonb_build_object('id', v_id);
end $$;

create or replace function public.skor_applications_list(p_kind text)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.skor_application_can_review(p_kind) then raise exception 'Review access required' using errcode = '42501'; end if;
  return coalesce((
    select jsonb_agg(to_jsonb(a) || jsonb_build_object('has_account', exists (select 1 from public.app_users u where lower(u.email) = lower(a.email)))
                     order by (a.status in ('new', 'shortlisted')) desc, a.created_at desc)
    from public.skor_applications a where a.kind = p_kind), '[]'::jsonb);
end $$;

create or replace function public.skor_application_review(p_id uuid, p_status text, p_note text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  a public.skor_applications;
  uid text;
  v_slug text;
  base text;
  n int := 1;
begin
  select * into a from public.skor_applications where id = p_id for update;
  if not found then raise exception 'Application not found'; end if;
  if not private.skor_application_can_review(a.kind) then raise exception 'Review access required' using errcode = '42501'; end if;
  if p_status not in ('new', 'shortlisted', 'approved', 'declined') then raise exception 'Invalid status'; end if;

  if a.kind = 'writer' and p_status = 'approved' then
    select id into uid from public.app_users where lower(email) = lower(a.email) limit 1;
    if uid is null then
      raise exception 'No SKOR account uses % yet. Ask them to sign up with that email, then approve again.', a.email;
    end if;
    select author_slug into v_slug from public.newsroom_staff where user_id = uid;
    if v_slug is null then
      select slug into v_slug from public.newsroom_authors where user_id = uid limit 1;
    end if;
    if v_slug is null then
      base := coalesce(nullif(private.newsroom_slugify(a.full_name), ''), 'writer');
      v_slug := base;
      while exists (select 1 from public.newsroom_authors where slug = v_slug) loop
        n := n + 1; v_slug := base || '-' || n;
      end loop;
      insert into public.newsroom_authors (slug, display_name, role_title, bio, x_handle, user_id, is_house, is_active)
      values (v_slug, a.full_name, 'Contributor', nullif(a.details->>'bio', ''),
              nullif(regexp_replace(coalesce(a.details->>'x_handle', ''), '^@', ''), ''), uid, false, true);
    end if;
    insert into public.newsroom_staff (user_id, role, author_slug, added_by)
    values (uid, 'writer', v_slug, auth.uid()::text)
    on conflict (user_id) do update set author_slug = coalesce(public.newsroom_staff.author_slug, excluded.author_slug);
    update public.skor_applications set author_slug = v_slug, user_id = uid where id = a.id;
  end if;

  update public.skor_applications
     set status = p_status, review_note = nullif(left(trim(coalesce(p_note, '')), 2000), ''),
         reviewed_by = auth.uid()::text, reviewed_at = now()
   where id = a.id;
  return jsonb_build_object('status', p_status, 'author_slug', v_slug);
end $$;

revoke all on function public.skor_apply(text, jsonb) from public;
revoke all on function public.skor_applications_list(text) from public;
revoke all on function public.skor_application_review(uuid, text, text) from public;
revoke all on function private.skor_application_can_review(text) from public;
grant execute on function public.skor_apply(text, jsonb) to anon, authenticated;
grant execute on function public.skor_applications_list(text) to authenticated;
grant execute on function public.skor_application_review(uuid, text, text) to authenticated;
