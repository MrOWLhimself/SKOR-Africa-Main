-- Reports library: organisers publish PDF reports (technical reports, season reviews, awards reports); anyone can
-- read them on the page and download them. (public.competition_reports is the separate auto-generated report feature.)

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('competition-reports', 'competition-reports', true, 31457280, array['application/pdf', 'image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update set public = true, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

-- Organisers of a competition, or of any of its editions, and platform admins.
create or replace function private.can_manage_competition_reports(p_competition_id text) returns boolean
language sql stable security definer set search_path = '' as $$
  select private.can_manage_competition(p_competition_id)
      or exists (select 1 from public.tournaments t where t.competition_id = p_competition_id and private.can_manage_tournament(t.id))
$$;

create table if not exists public.report_documents (
  id uuid primary key default gen_random_uuid(),
  competition_id text not null references public.competitions(id) on delete cascade,
  tournament_id text references public.tournaments(id) on delete set null,
  slug text not null unique,
  title text not null check (length(trim(title)) between 4 and 160),
  summary text check (summary is null or length(summary) <= 2000),
  report_type text not null default 'technical' check (report_type in ('technical', 'season_review', 'awards', 'statistics', 'financial', 'other')),
  season_label text check (season_label is null or length(season_label) <= 60),
  file_path text not null,
  file_size bigint,
  page_count int,
  cover_path text,
  status text not null default 'draft' check (status in ('draft', 'published')),
  published_at timestamptz,
  view_count int not null default 0,
  download_count int not null default 0,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists report_documents_comp_idx on public.report_documents (competition_id, status, published_at desc);
alter table public.report_documents enable row level security;

drop policy if exists report_documents_read on public.report_documents;
create policy report_documents_read on public.report_documents for select to anon, authenticated
  using (status = 'published' or private.can_manage_competition_reports(competition_id));
revoke insert, update, delete on public.report_documents from anon, authenticated;
grant select on public.report_documents to anon, authenticated;

-- Storage: files live under <competition_id>/...; only that competition's organisers can write.
drop policy if exists report_files_insert on storage.objects;
create policy report_files_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'competition-reports' and private.can_manage_competition_reports((storage.foldername(name))[1]));
drop policy if exists report_files_update on storage.objects;
create policy report_files_update on storage.objects for update to authenticated
  using (bucket_id = 'competition-reports' and private.can_manage_competition_reports((storage.foldername(name))[1]));
drop policy if exists report_files_delete on storage.objects;
create policy report_files_delete on storage.objects for delete to authenticated
  using (bucket_id = 'competition-reports' and private.can_manage_competition_reports((storage.foldername(name))[1]));

-- Create or update a report. p_data: id?, competition_id, tournament_id?, title, summary?, report_type?, season_label?,
-- file_path, file_size?, page_count?, cover_path?, status?
create or replace function public.skor_report_save(p_data jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  r public.report_documents; v_comp text := nullif(trim(p_data->>'competition_id'), ''); v_id uuid := nullif(p_data->>'id', '')::uuid;
  v_title text := regexp_replace(trim(coalesce(p_data->>'title', '')), '\s+', ' ', 'g'); v_status text := coalesce(nullif(p_data->>'status', ''), 'draft');
  v_file text := nullif(trim(p_data->>'file_path'), ''); v_cover text := nullif(trim(p_data->>'cover_path'), ''); v_tour text := nullif(trim(p_data->>'tournament_id'), '');
  base text; v_slug text; n int := 1;
begin
  if auth.uid() is null then raise exception 'Sign in to publish reports' using errcode = '42501'; end if;
  if v_id is not null then
    select * into r from public.report_documents where id = v_id for update;
    if r.id is null then raise exception 'Report not found' using errcode = 'P0002'; end if;
    v_comp := r.competition_id;
  end if;
  if v_comp is null or not private.can_manage_competition_reports(v_comp) then raise exception 'You do not manage this competition' using errcode = '42501'; end if;
  if length(v_title) < 4 then raise exception 'Give the report a title' using errcode = '22023'; end if;
  if v_status not in ('draft', 'published') then raise exception 'Unknown status' using errcode = '22023'; end if;
  v_file := coalesce(v_file, r.file_path);
  if v_file is null or split_part(v_file, '/', 1) <> v_comp or v_file !~* '\.pdf$' then raise exception 'Upload the report PDF first' using errcode = '22023'; end if;
  if v_cover is not null and split_part(v_cover, '/', 1) <> v_comp then raise exception 'Upload the cover from SKOR' using errcode = '22023'; end if;
  if v_tour is not null and not exists (select 1 from public.tournaments t where t.id = v_tour and t.competition_id = v_comp) then v_tour := null; end if;

  if r.id is null then
    base := coalesce(nullif(private.newsroom_slugify(v_title), ''), 'report');
    v_slug := base;
    while exists (select 1 from public.report_documents x where x.slug = v_slug) loop n := n + 1; v_slug := base || '-' || n; end loop;
    insert into public.report_documents (competition_id, tournament_id, slug, title, summary, report_type, season_label, file_path, file_size, page_count, cover_path, status, published_at)
    values (v_comp, v_tour, v_slug, v_title, nullif(trim(p_data->>'summary'), ''), coalesce(nullif(p_data->>'report_type', ''), 'technical'),
            nullif(trim(p_data->>'season_label'), ''), v_file, nullif(p_data->>'file_size', '')::bigint, nullif(p_data->>'page_count', '')::int, v_cover,
            v_status, case when v_status = 'published' then now() end)
    returning * into r;
  else
    update public.report_documents set
      tournament_id = case when p_data ? 'tournament_id' then v_tour else tournament_id end,
      title = v_title,
      summary = case when p_data ? 'summary' then nullif(trim(p_data->>'summary'), '') else summary end,
      report_type = coalesce(nullif(p_data->>'report_type', ''), report_type),
      season_label = case when p_data ? 'season_label' then nullif(trim(p_data->>'season_label'), '') else season_label end,
      file_path = v_file,
      file_size = coalesce(nullif(p_data->>'file_size', '')::bigint, file_size),
      page_count = coalesce(nullif(p_data->>'page_count', '')::int, page_count),
      cover_path = case when p_data ? 'cover_path' then v_cover else cover_path end,
      status = v_status,
      published_at = case when v_status = 'published' then coalesce(published_at, now()) else null end,
      updated_at = now()
    where id = r.id returning * into r;
  end if;
  return to_jsonb(r);
end $$;

create or replace function public.skor_report_delete(p_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare r public.report_documents;
begin
  select * into r from public.report_documents where id = p_id;
  if r.id is null then return jsonb_build_object('deleted', false); end if;
  if not private.can_manage_competition_reports(r.competition_id) then raise exception 'You do not manage this competition' using errcode = '42501'; end if;
  delete from public.report_documents where id = p_id;
  return jsonb_build_object('deleted', true, 'file_path', r.file_path, 'cover_path', r.cover_path);
end $$;

-- Public counters (views and downloads); published reports only.
create or replace function public.skor_report_track(p_id uuid, p_kind text) returns void
language sql security definer set search_path = '' as $$
  update public.report_documents
     set view_count = view_count + case when p_kind = 'view' then 1 else 0 end,
         download_count = download_count + case when p_kind = 'download' then 1 else 0 end
   where id = p_id and status = 'published' and p_kind in ('view', 'download');
$$;

revoke all on function public.skor_report_save(jsonb), public.skor_report_delete(uuid) from public, anon;
grant execute on function public.skor_report_save(jsonb), public.skor_report_delete(uuid) to authenticated;
revoke all on function public.skor_report_track(uuid, text) from public;
grant execute on function public.skor_report_track(uuid, text) to anon, authenticated;
