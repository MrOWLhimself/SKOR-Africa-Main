create function private.waug_individual_fixture_identity() returns trigger language plpgsql security definer set search_path='' as $$
declare a public.game_athletes%rowtype;begin
 if not private.is_waug_game(new.game_id) or new.event_type='team' then return new;end if;
 if tg_op='UPDATE' and (old.home_athlete_id is distinct from new.home_athlete_id or old.away_athlete_id is distinct from new.away_athlete_id) and old.status not in('scheduled','upcoming','delayed','postponed') then raise exception 'Competitors are locked after play starts. Resolve the result workflow before changing the draw';end if;
 if new.home_athlete_id is not null then
 select * into a from public.game_athletes where id=new.home_athlete_id and game_id=new.game_id;
 if not found then raise exception 'Home competitor must belong to these Games';end if;
 if new.home_institution_id is not null and new.home_institution_id<>a.institution_id then raise exception 'Home competitor institution disagrees';end if;
 new.home_institution_id:=a.institution_id;new.home_name:=a.full_name;
 end if;
 if new.away_athlete_id is not null then
 select * into a from public.game_athletes where id=new.away_athlete_id and game_id=new.game_id;
 if not found then raise exception 'Away competitor must belong to these Games';end if;
 if new.away_institution_id is not null and new.away_institution_id<>a.institution_id then raise exception 'Away competitor institution disagrees';end if;
 new.away_institution_id:=a.institution_id;new.away_name:=a.full_name;
 end if;
 return new;
end$$;
create trigger aa_waug_individual_fixture_identity before insert or update on public.game_events for each row execute function private.waug_individual_fixture_identity();
create function private.waug_individual_fixture_entries() returns trigger language plpgsql security definer set search_path='' as $$
declare a uuid;previous text;begin
 if not private.is_waug_game(new.game_id) or new.event_type='team' then return new;end if;
 previous:=current_setting('skor.waug_operation',true);perform set_config('skor.waug_operation','enabled',true);
 delete from public.game_event_participants where event_id=new.id and role='waug_draw_competitor' and athlete_id is distinct from new.home_athlete_id and athlete_id is distinct from new.away_athlete_id;
 for a in select value from unnest(array[new.home_athlete_id,new.away_athlete_id]) value where value is not null loop
 if not exists(select 1 from public.game_event_participants where event_id=new.id and athlete_id=a) then
 insert into public.game_event_participants(game_id,event_id,institution_id,athlete_id,role) select new.game_id,new.id,institution_id,id,'waug_draw_competitor' from public.game_athletes where id=a;
 end if;
 end loop;
 perform set_config('skor.waug_operation',coalesce(previous,''),true);return new;
end$$;
create trigger waug_individual_fixture_entries after insert or update of home_athlete_id,away_athlete_id on public.game_events for each row execute function private.waug_individual_fixture_entries();
revoke all on function private.waug_individual_fixture_identity(),private.waug_individual_fixture_entries() from public,anon,authenticated;
