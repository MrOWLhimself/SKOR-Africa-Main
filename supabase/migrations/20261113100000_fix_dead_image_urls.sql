-- Image links that can never load (applied live 2026-11-09):
-- 1) tgcsbtpvxmnnltmvkysv.supabase.co is a deleted Supabase project (DNS no longer resolves). Links cleared so
--    crests/initials show instead of broken images. Old values kept in private.image_url_backup.
-- 2) 1xcup.ng/_next/image?url=...&amp;w=... links were stored HTML-escaped and returned 400. Stored the direct image URL.
create table if not exists private.image_url_backup (tbl text, row_id text, col text, old_url text, saved_at timestamptz default now());

do $$ declare r record; begin
 for r in select * from (values ('teams','logo_url'),('clubs','logo_url'),('sport_organizations','logo_url'),('player_profiles','photo_url'),
   ('tournament_players','photo_url'),('team_players','photo_url'),('sport_people','photo_url'),('match_lineup_players','photo_url')) v(t,c) loop
   execute format('insert into private.image_url_backup (tbl,row_id,col,old_url) select %L, id::text, %L, %I from public.%I where %I like %L', r.t, r.c, r.c, r.t, r.c, '%tgcsbtpvxmnnltmvkysv%');
   execute format('update public.%I set %I = null where %I like %L', r.t, r.c, r.c, '%tgcsbtpvxmnnltmvkysv%');
 end loop;
end $$;

insert into private.image_url_backup (tbl, row_id, col, old_url)
select 'player_profiles', id::text, 'photo_url', photo_url from public.player_profiles where photo_url like 'https://1xcup.ng/_next/image?url=%';
update public.player_profiles
set photo_url = replace(replace(replace(substring(photo_url from 'url=([^&]+)'), '%3A', ':'), '%2F', '/'), '%2f', '/')
where photo_url like 'https://1xcup.ng/_next/image?url=%' and substring(photo_url from 'url=([^&]+)') is not null;
