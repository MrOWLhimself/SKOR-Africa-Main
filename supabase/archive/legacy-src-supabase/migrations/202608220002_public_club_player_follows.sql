begin;

alter table public.player_followers
  add column if not exists player_id text,
  add column if not exists user_id text;

update public.player_followers
set player_id = coalesce(player_id, nullif(data->>'player_id', '')),
    user_id = coalesce(user_id, nullif(data->>'user_id', ''), created_by::text)
where player_id is null or user_id is null;

create unique index if not exists player_followers_player_id_user_id_key
  on public.player_followers (player_id, user_id)
  where player_id is not null and user_id is not null;

drop policy if exists player_followers_creator_write on public.player_followers;
drop policy if exists player_followers_own_insert on public.player_followers;
drop policy if exists player_followers_own_delete on public.player_followers;

create policy player_followers_own_insert
on public.player_followers
for insert
to authenticated
with check (
  user_id = (select auth.uid())::text
  and created_by = (select auth.uid())
);

create policy player_followers_own_delete
on public.player_followers
for delete
to authenticated
using (
  user_id = (select auth.uid())::text
  and created_by = (select auth.uid())
);

commit;
