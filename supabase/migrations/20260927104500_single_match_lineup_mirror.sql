-- Keep the shared match lineup synchronized with the standalone match roster.
create or replace function private.mirror_single_match_lineup()
returns trigger language plpgsql security definer set search_path = '' as $$
declare e public.single_match_events%rowtype;
begin
  if tg_op = 'DELETE' then
    delete from public.match_lineup_players where id=old.id and match_id=old.match_id;
    return old;
  end if;
  select * into e from public.single_match_events where id=new.event_id;
  if not found or e.match_id is null then return new; end if;
  if new.match_id is distinct from e.match_id then
    update public.single_match_lineups set match_id=e.match_id where id=new.id;
  end if;
  insert into public.match_lineup_players (id,match_id,team_id,player_id,display_name,photo_url,
    position,jersey_number,is_starting,is_substitute,is_captain,order_index,created_by)
  values (new.id,e.match_id,
    case when new.team_side='home' then coalesce(nullif(e.home_club_id,''),nullif(e.home_team_id,''),'home')
         else coalesce(nullif(e.away_club_id,''),nullif(e.away_team_id,''),'away') end,
    nullif(new.player_id,''),new.player_name,new.photo_url,new.position,new.jersey_number,
    coalesce(new.is_starter,false),not coalesce(new.is_starter,false),coalesce(new.is_captain,false),99,new.created_by)
  on conflict (id) do update set match_id=excluded.match_id,team_id=excluded.team_id,
    player_id=excluded.player_id,display_name=excluded.display_name,photo_url=excluded.photo_url,
    position=excluded.position,jersey_number=excluded.jersey_number,is_starting=excluded.is_starting,
    is_substitute=excluded.is_substitute,is_captain=excluded.is_captain;
  return new;
end $$;
revoke all on function private.mirror_single_match_lineup() from public, anon, authenticated;
drop trigger if exists single_match_lineup_mirror on public.single_match_lineups;
create trigger single_match_lineup_mirror after insert or update or delete on public.single_match_lineups
for each row execute function private.mirror_single_match_lineup();

-- Existing rosters, including the TASFUED match, are mirrored without re-entry.
do $$ declare r public.single_match_lineups%rowtype; begin
  for r in select * from public.single_match_lineups l
    where exists(select 1 from public.single_match_events e where e.id=l.event_id and e.match_id is not null)
  loop
    update public.single_match_lineups set match_id=match_id where id=r.id;
  end loop;
end $$;
