create or replace function private.waug_honours_quality() returns trigger language plpgsql security definer set search_path='' as $$
declare awards jsonb;x jsonb;a public.game_athletes%rowtype;begin
 if not private.is_waug_game(new.game_id) then return new;end if;
 awards:=coalesce(new.score_detail->'awards','[]'::jsonb);
 if jsonb_typeof(awards) is distinct from 'array' or jsonb_array_length(awards)>50 then raise exception 'Awards must be an array of at most 50 entries';end if;
 for x in select value from jsonb_array_elements(awards) loop
 if jsonb_typeof(x) is distinct from 'object' or exists(select 1 from jsonb_object_keys(x) k where k not in('athlete_id','award_code','award_label','reference')) then raise exception 'Unsupported award field';end if;
 if coalesce(x->>'award_code','') !~ '^[a-z][a-z0-9_]{1,59}$' or length(trim(coalesce(x->>'award_label','')))=0 or length(x->>'award_label')>120 or length(coalesce(x->>'reference',''))>500 then raise exception 'Supply a valid award code, label and reference';end if;
 select * into a from public.game_athletes where id=nullif(x->>'athlete_id','')::uuid and game_id=new.game_id and registration_status='approved';
 if not found or a.sport_person_id is null then raise exception 'Award requires an approved athlete with a canonical identity';end if;
 if not exists(select 1 from public.game_event_participants where event_id=new.id and athlete_id=a.id) then raise exception 'Award recipient must be entered in this event';end if;
 end loop;
 if exists(select 1 from jsonb_array_elements(awards) j(value) group by j.value->>'award_code',j.value->>'athlete_id' having count(*)>1) then raise exception 'Duplicate athlete award';end if;
 if exists(select 1 from jsonb_array_elements(awards) j(value) where j.value->>'award_code' in ('motm','player_of_match') group by j.value->>'award_code' having count(*)>1) or (awards @> '[{"award_code":"motm"}]' and awards @> '[{"award_code":"player_of_match"}]') then raise exception 'Select one player of the match';end if;
 return new;
end$$;
