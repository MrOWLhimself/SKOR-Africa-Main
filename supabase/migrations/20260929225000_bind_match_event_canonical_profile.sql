-- Resolve only explicit player IDs. Name-only events remain unlinked until reviewed.
create or replace function public.skor_bind_event_player()
returns trigger language plpgsql set search_path='' as $$
declare rid text; rprof uuid;
begin
  if new.player_id is null then
    rid := public.skor_resolve_match_player(new.match_id,new.team_id,new.player_name,null);
    new.player_id := rid;
  end if;
  if new.player_id is not null and new.profile_id is null then
    select p.profile_id into rprof from public.players p where p.id::text=new.player_id::text limit 1;
    if rprof is null then
      select tp.profile_id into rprof from public.tournament_players tp
      where tp.id=new.player_id and tp.team_id=new.team_id
        and tp.tournament_id=new.tournament_id limit 1;
    end if;
    if rprof is null then
      select pp.id into rprof from public.player_profiles pp where pp.id::text=new.player_id limit 1;
    end if;
    new.profile_id := rprof;
  end if;
  if new.related_player_id is null and nullif(trim(coalesce(new.related_player_name,'')),'') is not null then
    new.related_player_id := public.skor_resolve_match_player(new.match_id,new.team_id,new.related_player_name,null);
  end if;
  return new;
end$$;
