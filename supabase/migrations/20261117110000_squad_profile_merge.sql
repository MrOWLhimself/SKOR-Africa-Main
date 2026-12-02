-- Squad entries typed in by club managers were never linked to the player's own profile, so the same
-- person appeared twice (e.g. /athlete/<squad entry> and /player?id=<profile>). Merge them and prevent repeats.

create table if not exists private.team_players_merge_backup (like public.team_players);
alter table private.team_players_merge_backup add column if not exists merged_into_profile text, add column if not exists merged_at timestamptz default now();

-- Phone digits, last 10 (handles 0703..., +234703..., 234703...).
create or replace function private.phone_key(p text) returns text language sql immutable set search_path to '' as $$
  select nullif(right(regexp_replace(coalesce(p, ''), '\D', '', 'g'), 10), '')
$$;

-- 1. Duplicates: an unlinked manual entry for a player already linked in the same squad. Back up, then remove.
create temporary table _squad_dups on commit drop as
  select tp.id, p.id as pid from public.team_players tp
  join public.player_profiles p on private.phone_key(coalesce(p.whatsapp, p.phone_e164)) = private.phone_key(tp.player_phone)
  where tp.profile_id is null and length(private.phone_key(tp.player_phone)) = 10
    and (select count(*) from public.player_profiles p2 where private.phone_key(coalesce(p2.whatsapp, p2.phone_e164)) = private.phone_key(tp.player_phone)) = 1
    and coalesce(tp.goals,0) + coalesce(tp.assists,0) + coalesce(tp.appearances,0) + coalesce(tp.yellow_cards,0) + coalesce(tp.red_cards,0) = 0
    and exists (select 1 from public.team_players t2 where t2.profile_id = p.id and t2.id <> tp.id
                  and t2.club_id is not distinct from tp.club_id and t2.team_id is not distinct from tp.team_id);
insert into private.team_players_merge_backup select tp.*, d.pid, now() from public.team_players tp join _squad_dups d on d.id = tp.id;
delete from public.team_players where id in (select id from _squad_dups);

-- 2. Unlinked entries whose phone matches exactly one profile, with no other entry for that profile in the club: link them.
update public.team_players tp set profile_id = p.id, user_id = coalesce(tp.user_id, p.user_id)
from public.player_profiles p
where tp.profile_id is null and length(private.phone_key(tp.player_phone)) = 10
  and private.phone_key(coalesce(p.whatsapp, p.phone_e164)) = private.phone_key(tp.player_phone)
  and (select count(*) from public.player_profiles p2 where private.phone_key(coalesce(p2.whatsapp, p2.phone_e164)) = private.phone_key(tp.player_phone)) = 1
  and not exists (select 1 from public.team_players t2 where t2.profile_id = p.id and t2.id <> tp.id and t2.club_id is not distinct from tp.club_id
                    and coalesce(t2.status, 'active') not in ('released','rejected','declined'));

-- 3. Prevent repeats.
create or replace function private.team_player_link_profile() returns trigger
language plpgsql security definer set search_path to '' as $$
declare pid text; puser text; n int; key text := private.phone_key(new.player_phone);
begin
  -- Manager typed a player whose phone belongs to exactly one SKOR profile: link it.
  if new.profile_id is null and length(coalesce(key, '')) = 10 then
    select count(*), min(p.id) into n, pid from public.player_profiles p where private.phone_key(coalesce(p.whatsapp, p.phone_e164)) = key;
    if n = 1 then
      select user_id into puser from public.player_profiles where id = pid;
      new.profile_id := pid; new.user_id := coalesce(new.user_id, puser);
    end if;
  end if;
  if new.profile_id is not null and new.club_id is not null and coalesce(new.status, 'active') not in ('released','rejected','declined') then
    if exists (select 1 from public.team_players t where t.club_id = new.club_id and t.profile_id = new.profile_id and t.id <> new.id
                 and coalesce(t.status, 'active') not in ('released','rejected','declined')) then
      raise exception 'This player is already in your squad' using errcode = '23505';
    end if;
    -- Player joined after the manager had typed them in: fold the typed entry into this one.
    if tg_op = 'INSERT' and length(coalesce(key, '')) = 10 then
      update public.team_players t set status = 'released', released_date = current_date, profile_id = new.profile_id,
        review_note = left(concat_ws(' · ', nullif(t.review_note, ''), 'Merged with the player''s own registration'), 500)
      where t.club_id = new.club_id and t.profile_id is null and t.id <> new.id and private.phone_key(t.player_phone) = key
        and coalesce(t.status, 'active') not in ('released','rejected','declined');
      if new.jersey_number is null then
        select t.jersey_number into new.jersey_number from public.team_players t
         where t.club_id = new.club_id and t.profile_id = new.profile_id and t.status = 'released' and t.jersey_number is not null order by t.created_at desc limit 1;
      end if;
    end if;
  end if;
  return new;
end $$;
drop trigger if exists trg_10_link_profile_by_phone on public.team_players;
create trigger trg_10_link_profile_by_phone before insert or update of player_phone, profile_id, club_id, status on public.team_players
  for each row execute function private.team_player_link_profile();
