create function private.waug_lineup_event_guard() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if not private.is_waug_game(new.game_id) then return new;end if;
 if (new.home_institution_id is distinct from old.home_institution_id or new.away_institution_id is distinct from old.away_institution_id) and exists(select 1 from public.match_lineups l join public.matches m on m.id=l.match_id where m.waug_event_id=new.id) then raise exception 'Clear both lineups before changing fixture opponents';end if;
 if new.verification_status='official' and new.published_at is not null and exists(
 select 1 from public.match_lineups l join public.matches m on m.id=l.match_id join public.game_athletes a on a.id=l.waug_athlete_id
 where m.waug_event_id=new.id and (a.registration_status<>'approved' or not exists(select 1 from public.game_athlete_sport_entries r where r.athlete_id=a.id and r.sport_id=new.sport_id and r.institution_id=a.institution_id and r.status in ('registered','approved','confirmed')))
 ) then raise exception 'Review athlete approval and sport eligibility before publishing';end if;
 return new;
end$$;
create trigger zzz_waug_lineup_event_guard before update on public.game_events for each row execute function private.waug_lineup_event_guard();
revoke all on function private.waug_lineup_event_guard() from public;
create function public.waug_athlete_fixtures_v1(p_athlete uuid,p_offset integer default 0) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare a public.game_athletes%rowtype;begin
 select * into a from public.game_athletes where id=p_athlete and registration_status='approved';
 if a.id is null or not private.is_waug_game(a.game_id) then return jsonb_build_object('rows','[]'::jsonb);end if;
 return jsonb_build_object('rows',coalesce((select jsonb_agg(to_jsonb(q)) from (
 select v.id as event_id,m.id as match_id,v.home_name,v.away_name,v.title,v.event_date,v.start_time,v.status,v.verification_status,v.published_at,v.home_score,v.away_score,l.is_starter,l.jersey_number,l.position
 from public.match_lineups l join public.matches m on m.id=l.match_id join private.waug_public_events v on v.id=m.waug_event_id
 join public.waug_lineup_submissions s on s.match_id=m.id and s.institution_id=a.institution_id and s.state='submitted'
 where l.waug_athlete_id=a.id and v.game_id=a.game_id order by v.event_date desc,v.start_time desc,m.id limit 50 offset greatest(0,least(coalesce(p_offset,0),100000))
 )q),'[]'::jsonb));
end$$;
revoke all on function public.waug_athlete_fixtures_v1(uuid,integer) from public;
grant execute on function public.waug_athlete_fixtures_v1(uuid,integer) to anon,authenticated;
