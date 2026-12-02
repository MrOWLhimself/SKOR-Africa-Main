-- Awards remain in the versioned result, never in a second manual statistics source.
do $$declare f text;begin
 f:=pg_get_functiondef('public.waug_result_action_v1(uuid,text,jsonb,text,integer)'::regprocedure);
 if position('''shootout'',coalesce(p_payload->''shootout'',''{}''))' in f)=0 then raise exception 'Result workflow changed; review before migration';end if;
 f:=replace(f,'''shootout'',coalesce(p_payload->''shootout'',''{}''))','''shootout'',coalesce(p_payload->''shootout'',''{}''),''awards'',coalesce(p_payload->''awards'',e.score_detail->''awards'',''[]''))');
 execute f;
end$$;

create function private.waug_honours_quality() returns trigger language plpgsql security definer set search_path='' as $$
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
 if exists(select 1 from jsonb_array_elements(awards) x group by x->>'award_code',x->>'athlete_id' having count(*)>1) then raise exception 'Duplicate athlete award';end if;
 if exists(select 1 from jsonb_array_elements(awards) x where x->>'award_code' in ('motm','player_of_match') group by x->>'award_code' having count(*)>1) or (awards @> '[{"award_code":"motm"}]' and awards @> '[{"award_code":"player_of_match"}]') then raise exception 'Select one player of the match';end if;
 return new;
end$$;
create trigger zzzz_waug_honours_quality before insert or update of score_detail,verification_status,published_at on public.game_events for each row execute function private.waug_honours_quality();
revoke all on function private.waug_honours_quality() from public,anon,authenticated;

-- Explicit public fields only. Approval and publication apply equally to awards and records.
create function public.waug_honours_v1(p_athlete uuid default null,p_person uuid default null,p_institution uuid default null,p_event uuid default null,p_sport uuid default null,p_offset integer default 0) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare result jsonb;total bigint;begin
 with honours as (
 select e.id event_id,e.title,e.event_date,e.category,e.gender,s.id sport_id,s.name sport_name,s.slug sport_slug,v.name venue_name,
 a.id athlete_id,a.sport_person_id,a.full_name athlete_name,i.id institution_id,i.name institution_name,
 'award'::text kind,x->>'award_code' code,x->>'award_label' label,null::text mark,null::text unit,null::text previous_record,null::text previous_holder
 from public.game_events e join public.multi_sport_games g on g.id=e.game_id and g.slug='waug-2026' and g.is_public join public.game_sports s on s.id=e.sport_id left join public.game_venues v on v.id=e.venue_id
 cross join lateral jsonb_array_elements(coalesce(e.score_detail->'awards','[]')) x
 join public.game_athletes a on a.id=(x->>'athlete_id')::uuid and a.game_id=e.game_id and a.registration_status='approved' join public.game_institutions i on i.id=a.institution_id
 where e.verification_status='official' and e.published_at is not null and e.status='completed'
 union all
 select e.id,e.title,e.event_date,e.category,e.gender,s.id,s.name,s.slug,v.name,a.id,a.sport_person_id,coalesce(a.full_name,i.name),i.id,i.name,
 'record',x->>'record','WAUG 2026 record',x->>'mark',x->>'unit',left(x->>'previous_record',200),left(x->>'record_holder',200)
 from public.game_events e join public.multi_sport_games g on g.id=e.game_id and g.slug='waug-2026' and g.is_public join public.game_sports s on s.id=e.sport_id left join public.game_venues v on v.id=e.venue_id
 cross join lateral jsonb_array_elements(coalesce(e.score_detail->'performances','[]')) x
 left join public.game_athletes a on a.id=nullif(x->>'athlete_id','')::uuid and a.game_id=e.game_id
 join public.game_institutions i on i.id=coalesce(a.institution_id,nullif(x->>'institution_id','')::uuid) and i.game_id=e.game_id
 where e.verification_status='official' and e.published_at is not null and e.status='completed' and x->>'record' in ('games_record','waug_2026_record')
 ),filtered as(select * from honours h where (p_athlete is null or h.athlete_id=p_athlete) and (p_person is null or h.sport_person_id=p_person) and (p_institution is null or h.institution_id=p_institution) and (p_event is null or h.event_id=p_event) and (p_sport is null or h.sport_id=p_sport))
 select (select count(*) from filtered),coalesce((select jsonb_agg(to_jsonb(r)) from (select * from filtered order by event_date desc,event_id,kind,code,athlete_id limit 50 offset greatest(0,least(coalesce(p_offset,0),100000)))r),'[]'::jsonb) into total,result;
 return jsonb_build_object('rows',result,'total',total);
end$$;
revoke all on function public.waug_honours_v1(uuid,uuid,uuid,uuid,uuid,integer) from public;
grant execute on function public.waug_honours_v1(uuid,uuid,uuid,uuid,uuid,integer) to anon,authenticated;

-- Match awards must not bypass the separate WAUG result approval boundary.
create function private.waug_award_readable(p_match text) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.matches m join public.game_events e on e.id=m.waug_event_id join public.multi_sport_games g on g.id=e.game_id where m.id=p_match and (private.waug_can(e.game_id,'view',e.sport_id) or (g.is_public and e.status='completed' and e.verification_status='official' and e.published_at is not null)));
$$;
revoke all on function private.waug_award_readable(text) from public;
grant execute on function private.waug_award_readable(text) to anon,authenticated;
create policy waug_award_publication_boundary on public.match_player_awards as restrictive for select to anon,authenticated using(not exists(select 1 from public.matches m where m.id=match_id and m.waug_event_id is not null) or private.waug_award_readable(match_id));
