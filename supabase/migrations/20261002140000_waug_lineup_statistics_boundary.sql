-- A team sheet must not trigger reconstructed football minutes for Games sports.
do $$declare f text;begin
 f:=pg_get_functiondef('private.rebuild_player_match_records(text)'::regprocedure);
 if position('WAUG lineup boundary' in f)=0 then
 f:=regexp_replace(f,'begin',E'begin\n  -- WAUG lineup boundary: Games performances own confirmed statistics.\n  if exists(select 1 from public.matches where id=p_match_id and waug_event_id is not null) then return; end if;', 'i');
 execute f;
 end if;
end$$;
create or replace function private.sync_match_intelligence_v2_trigger() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if exists(select 1 from public.matches where id=coalesce(new.match_id,old.match_id) and waug_event_id is not null) then return coalesce(new,old);end if;
 insert into private.match_intelligence_refresh_queue(match_id,queued_at) values(coalesce(new.match_id,old.match_id),now()) on conflict(match_id) do update set queued_at=excluded.queued_at;
 return coalesce(new,old);
end$$;
-- Snapshot identity on a submitted match cannot silently change through athlete editing.
create function private.waug_lineup_athlete_identity_guard() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if private.is_waug_game(old.game_id) and (new.institution_id is distinct from old.institution_id or new.sport_person_id is distinct from old.sport_person_id) and exists(select 1 from public.match_lineups where waug_athlete_id=old.id) then raise exception 'Resolve the athlete lineup before changing identity or institution';end if;
 return new;
end$$;
create trigger zz_waug_lineup_athlete_identity_guard before update on public.game_athletes for each row execute function private.waug_lineup_athlete_identity_guard();
revoke all on function private.waug_lineup_athlete_identity_guard() from public;
