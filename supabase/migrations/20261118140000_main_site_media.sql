-- Media on the main site (replaces the media.skor.africa WordPress Media Room).
-- Photos are compressed in the browser before upload (max 1600 px, WebP) and a 480 px thumbnail is stored next to them.
-- The 'skor-media' bucket refuses anything over 1 MB, so oversized originals can never be stored.
-- Videos are links (YouTube, TikTok, Instagram, Facebook), never uploaded files.
-- Who can add media to a match / competition: its organiser and moderators, SKOR admins. To a club: club managers.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('skor-media', 'skor-media', true, 1048576, array['image/webp', 'image/jpeg'])
on conflict (id) do update set public = true, file_size_limit = 1048576, allowed_mime_types = array['image/webp', 'image/jpeg'];

-- Uploads go under the uploader's own folder: <user id>/<file>. Registering the file on a page is a separate checked step.
drop policy if exists skor_media_upload_own on storage.objects;
create policy skor_media_upload_own on storage.objects for insert to authenticated
  with check (bucket_id = 'skor-media' and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists skor_media_delete_own on storage.objects;
create policy skor_media_delete_own on storage.objects for delete to authenticated
  using (bucket_id = 'skor-media' and (storage.foldername(name))[1] = auth.uid()::text);

create table if not exists public.skor_media (
  id uuid primary key default gen_random_uuid(),
  kind text not null default 'photo' check (kind in ('photo', 'video')),
  storage_path text,
  url text not null,
  thumb_url text,
  width int, height int, bytes int,
  original_bytes int,
  video_provider text,
  caption text check (caption is null or length(caption) <= 300),
  credit text check (credit is null or length(credit) <= 120),
  competition_id text, tournament_id text, match_id text, club_id text,
  player_profile_ids text[] not null default '{}',
  status text not null default 'published' check (status in ('published', 'hidden')),
  source text not null default 'upload',
  source_ref text,
  sort_order int not null default 0,
  uploaded_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (coalesce(match_id, tournament_id, competition_id, club_id) is not null or cardinality(player_profile_ids) > 0)
);
create index if not exists skor_media_match on public.skor_media (match_id, created_at desc) where status = 'published';
create index if not exists skor_media_tournament on public.skor_media (tournament_id, created_at desc) where status = 'published';
create index if not exists skor_media_competition on public.skor_media (competition_id, created_at desc) where status = 'published';
create index if not exists skor_media_club on public.skor_media (club_id, created_at desc) where status = 'published';
create index if not exists skor_media_players on public.skor_media using gin (player_profile_ids);
create unique index if not exists skor_media_source_ref on public.skor_media (source, source_ref) where source_ref is not null;
alter table public.skor_media enable row level security;
drop policy if exists skor_media_public_read on public.skor_media;
create policy skor_media_public_read on public.skor_media for select using (status = 'published');
grant select on public.skor_media to anon, authenticated;

-- May the signed-in user add media to this scope?
create or replace function private.skor_media_can_manage(p_match text, p_tournament text, p_competition text, p_club text)
returns boolean language plpgsql stable security definer set search_path to '' as $$
declare t text := p_tournament;
begin
  if auth.uid() is null then return false; end if;
  if coalesce(public.is_admin(), false) then return true; end if;
  if p_match is not null then select coalesce(t, m.tournament_id) into t from public.matches m where m.id = p_match; end if;
  if t is not null and private.can_manage_tournament(t) then return true; end if;
  if p_competition is not null and coalesce(private.can_manage_competition(p_competition), false) then return true; end if;
  if p_club is not null and private.can_manage_club(p_club) then return true; end if;
  return false;
end $$;

create or replace function public.skor_media_can_upload(p_match_id text default null, p_tournament_id text default null, p_competition_id text default null, p_club_id text default null)
returns boolean language sql stable security definer set search_path to '' as $$
  select private.skor_media_can_manage(nullif(p_match_id, ''), nullif(p_tournament_id, ''), nullif(p_competition_id, ''), nullif(p_club_id, ''))
$$;
grant execute on function public.skor_media_can_upload(text, text, text, text) to anon, authenticated;

-- Register uploaded photos or video links on a page. p_items: [{kind, storage_path, thumb_path, width, height, bytes, original_bytes,
-- url (video), caption, credit, player_profile_ids}]. Scope ids are filled in from the match when possible.
create or replace function public.skor_media_add(p_scope jsonb, p_items jsonb)
returns jsonb language plpgsql security definer set search_path to '' as $$
declare s_match text := nullif(p_scope ->> 'match_id', ''); s_t text := nullif(p_scope ->> 'tournament_id', '');
  s_c text := nullif(p_scope ->> 'competition_id', ''); s_club text := nullif(p_scope ->> 'club_id', '');
  it jsonb; n int := 0; base text; v_url text; v_thumb text; v_provider text; v_path text;
begin
  if not private.skor_media_can_manage(s_match, s_t, s_c, s_club) then raise exception 'You cannot add media here' using errcode = '42501'; end if;
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 or jsonb_array_length(p_items) > 60 then raise exception 'Send 1 to 60 items'; end if;
  if s_match is not null then
    select coalesce(s_t, m.tournament_id), coalesce(s_c, m.competition_id) into s_t, s_c from public.matches m where m.id = s_match;
  end if;
  if s_t is not null and s_c is null then select t.competition_id into s_c from public.tournaments t where t.id = s_t; end if;
  base := current_setting('app.settings.supabase_url', true);
  base := coalesce(nullif(base, ''), 'https://cqnvtzzenifzeojeotcx.supabase.co') || '/storage/v1/object/public/skor-media/';
  for it in select value from jsonb_array_elements(p_items) loop
    if coalesce(it ->> 'kind', 'photo') = 'video' then
      v_url := trim(coalesce(it ->> 'url', ''));
      v_provider := case when v_url ~* '^https://(www\.|m\.)?(youtube\.com|youtu\.be)/' then 'youtube'
                         when v_url ~* '^https://(www\.|vm\.)?tiktok\.com/' then 'tiktok'
                         when v_url ~* '^https://(www\.)?instagram\.com/' then 'instagram'
                         when v_url ~* '^https://(www\.|m\.|fb\.)?(facebook\.com|fb\.watch)/' then 'facebook' end;
      if v_provider is null then raise exception 'Video links must be YouTube, TikTok, Instagram or Facebook'; end if;
      insert into public.skor_media (kind, url, video_provider, caption, credit, competition_id, tournament_id, match_id, club_id, player_profile_ids)
      values ('video', v_url, v_provider, nullif(trim(it ->> 'caption'), ''), nullif(trim(it ->> 'credit'), ''), s_c, s_t, s_match, s_club,
              coalesce(array(select jsonb_array_elements_text(it -> 'player_profile_ids')), '{}'));
    else
      v_path := it ->> 'storage_path';
      if v_path is null or split_part(v_path, '/', 1) <> auth.uid()::text then raise exception 'Upload the photo first'; end if;
      if not exists (select 1 from storage.objects o where o.bucket_id = 'skor-media' and o.name = v_path) then raise exception 'Photo file not found'; end if;
      v_thumb := nullif(it ->> 'thumb_path', '');
      insert into public.skor_media (kind, storage_path, url, thumb_url, width, height, bytes, original_bytes, caption, credit,
                                     competition_id, tournament_id, match_id, club_id, player_profile_ids)
      values ('photo', v_path, base || v_path, case when v_thumb is not null then base || v_thumb end,
              nullif(it ->> 'width', '')::int, nullif(it ->> 'height', '')::int, nullif(it ->> 'bytes', '')::int, nullif(it ->> 'original_bytes', '')::int,
              nullif(trim(it ->> 'caption'), ''), nullif(trim(it ->> 'credit'), ''), s_c, s_t, s_match, s_club,
              coalesce(array(select jsonb_array_elements_text(it -> 'player_profile_ids')), '{}'));
    end if;
    n := n + 1;
  end loop;
  return jsonb_build_object('added', n);
end $$;
revoke all on function public.skor_media_add(jsonb, jsonb) from public, anon;
grant execute on function public.skor_media_add(jsonb, jsonb) to authenticated;

-- Hide, show, caption or delete one item (people who can manage its page).
create or replace function public.skor_media_update(p_id uuid, p_action text, p_caption text default null)
returns jsonb language plpgsql security definer set search_path to '' as $$
declare m public.skor_media;
begin
  select * into m from public.skor_media where id = p_id;
  if m.id is null then raise exception 'Media not found'; end if;
  if not private.skor_media_can_manage(m.match_id, m.tournament_id, m.competition_id, m.club_id) then raise exception 'You cannot change this media' using errcode = '42501'; end if;
  if p_action = 'hide' then update public.skor_media set status = 'hidden', updated_at = now() where id = p_id;
  elsif p_action = 'show' then update public.skor_media set status = 'published', updated_at = now() where id = p_id;
  elsif p_action = 'caption' then update public.skor_media set caption = left(nullif(trim(p_caption), ''), 300), updated_at = now() where id = p_id;
  elsif p_action = 'delete' then delete from public.skor_media where id = p_id;
  else raise exception 'Unknown action'; end if;
  return jsonb_build_object('ok', true, 'storage_path', m.storage_path);
end $$;
revoke all on function public.skor_media_update(uuid, text, text) from public, anon;
grant execute on function public.skor_media_update(uuid, text, text) to authenticated;
