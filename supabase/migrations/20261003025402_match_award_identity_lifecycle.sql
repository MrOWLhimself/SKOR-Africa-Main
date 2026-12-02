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
 if not exists(select 1 from public.game_event_participants where event_id=new.id and athlete_id=a.id) and not exists(select 1 from public.match_lineups l join public.waug_lineup_submissions sub on sub.match_id=l.match_id and sub.institution_id=a.institution_id and sub.state='submitted' where l.match_id=new.source_match_id and l.waug_athlete_id=a.id and a.institution_id in(new.home_institution_id,new.away_institution_id)) then raise exception 'Award recipient must be entered in this event';end if;
 end loop;
 if exists(select 1 from jsonb_array_elements(awards) j(value) group by j.value->>'award_code',j.value->>'athlete_id' having count(*)>1) then raise exception 'Duplicate athlete award';end if;
 if exists(select 1 from jsonb_array_elements(awards) j(value) where j.value->>'award_code' in ('motm','player_of_match') group by j.value->>'award_code' having count(*)>1) or (awards @> '[{"award_code":"motm"}]' and awards @> '[{"award_code":"player_of_match"}]') then raise exception 'Select one player of the match';end if;
 return new;
end$$;

create or replace function public.waug_admin_event_context_v1(p_event uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare e public.game_events%rowtype;begin
 select * into e from public.game_events where id=p_event;
 if not found or not private.waug_can(e.game_id,'view',e.sport_id) then raise exception 'Operator access required';end if;
 return jsonb_build_object('sport_rules',(select rules from public.game_sports where id=e.sport_id),
 'entries',coalesce((select jsonb_agg(to_jsonb(t)) from public.game_event_participants t where event_id=e.id),'[]'::jsonb),
 'athletes',coalesce((select jsonb_agg(jsonb_build_object('id',a.id,'full_name',a.full_name,'institution_id',a.institution_id)) from public.game_athletes a where exists(select 1 from public.game_event_participants ep where ep.event_id=e.id and ep.athlete_id=a.id)),'[]'::jsonb),
 'institutions',coalesce((select jsonb_agg(jsonb_build_object('id',i.id,'name',i.name)) from public.game_institutions i where exists(select 1 from public.game_event_participants ep where ep.event_id=e.id and ep.institution_id=i.id)),'[]'::jsonb),
 'award_entries',coalesce((select jsonb_agg(jsonb_build_object('athlete_id',a.id,'institution_id',a.institution_id)) from public.game_athletes a where a.game_id=e.game_id and a.registration_status='approved' and (exists(select 1 from public.game_event_participants ep where ep.event_id=e.id and ep.athlete_id=a.id) or exists(select 1 from public.match_lineups l join public.waug_lineup_submissions sub on sub.match_id=l.match_id and sub.institution_id=a.institution_id and sub.state='submitted' where l.match_id=e.source_match_id and l.waug_athlete_id=a.id and a.institution_id in(e.home_institution_id,e.away_institution_id)))),'[]'::jsonb),
 'award_athletes',coalesce((select jsonb_agg(jsonb_build_object('id',a.id,'full_name',a.full_name,'institution_id',a.institution_id)) from public.game_athletes a where a.game_id=e.game_id and a.registration_status='approved' and (exists(select 1 from public.game_event_participants ep where ep.event_id=e.id and ep.athlete_id=a.id) or exists(select 1 from public.match_lineups l join public.waug_lineup_submissions sub on sub.match_id=l.match_id and sub.institution_id=a.institution_id and sub.state='submitted' where l.match_id=e.source_match_id and l.waug_athlete_id=a.id and a.institution_id in(e.home_institution_id,e.away_institution_id)))),'[]'::jsonb));
end$$;

create function private.match_award_later_identity_sync() returns trigger language plpgsql security definer set search_path='' as $$begin
 if tg_table_name='tournament_players' then
 update public.match_player_awards set profile_id=null,updated_at=now() where tournament_player_id=new.id and profile_id is null;
 else
 update public.match_player_awards set person_id=new.sport_person_id,updated_at=now() where profile_id=new.id and person_id is null and new.sport_person_id is not null;
 end if;
 return new;
end$$;
create trigger match_award_roster_identity_sync after update of profile_id on public.tournament_players for each row when(old.profile_id is distinct from new.profile_id) execute function private.match_award_later_identity_sync();
create trigger match_award_person_identity_sync after update of sport_person_id on public.player_profiles for each row when(old.sport_person_id is distinct from new.sport_person_id) execute function private.match_award_later_identity_sync();
revoke all on function private.match_award_later_identity_sync() from public,anon,authenticated;
create or replace function public.waug_honours_v1(p_athlete uuid default null,p_person uuid default null,p_institution uuid default null,p_event uuid default null,p_sport uuid default null,p_offset integer default 0) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare result jsonb;total bigint;begin
 with honours as (
 select e.id event_id,e.title,e.event_date,e.category,e.gender,s.id sport_id,s.name sport_name,s.slug sport_slug,v.name venue_name,
 a.id athlete_id,a.sport_person_id,a.full_name athlete_name,i.id institution_id,i.name institution_name,
 'award'::text kind,x->>'award_code' code,x->>'award_label' label,null::text mark,null::text unit,null::text previous_record,null::text previous_holder
 from public.game_events e join public.multi_sport_games g on g.id=e.game_id and g.slug='waug-2026' and g.is_public join public.game_sports s on s.id=e.sport_id left join public.game_venues v on v.id=e.venue_id
 cross join lateral jsonb_array_elements(coalesce(e.score_detail->'awards','[]')) x
 join public.game_athletes a on a.id=(x->>'athlete_id')::uuid and a.game_id=e.game_id and a.registration_status='approved' join public.game_institutions i on i.id=a.institution_id
 where s.status not in('draft','cancelled') and i.status not in('draft','rejected') and (a.id is null or a.registration_status='approved') and e.verification_status='official' and e.published_at is not null and e.status='completed'
 union all
 select e.id,e.title,e.event_date,e.category,e.gender,s.id,s.name,s.slug,v.name,a.id,a.sport_person_id,coalesce(a.full_name,i.name),i.id,i.name,
 'record',x->>'record','WAUG 2026 record',x->>'mark',x->>'unit',left(x->>'previous_record',200),left(x->>'record_holder',200)
 from public.game_events e join public.multi_sport_games g on g.id=e.game_id and g.slug='waug-2026' and g.is_public join public.game_sports s on s.id=e.sport_id left join public.game_venues v on v.id=e.venue_id
 cross join lateral jsonb_array_elements(coalesce(e.score_detail->'performances','[]')) x
 left join public.game_athletes a on a.id=nullif(x->>'athlete_id','')::uuid and a.game_id=e.game_id
 join public.game_institutions i on i.id=coalesce(a.institution_id,nullif(x->>'institution_id','')::uuid) and i.game_id=e.game_id
 where s.status not in('draft','cancelled') and i.status not in('draft','rejected') and (a.id is null or a.registration_status='approved') and e.verification_status='official' and e.published_at is not null and e.status='completed' and x->>'record' in ('games_record','waug_2026_record')
 ),filtered as(select * from honours h where (p_athlete is null or h.athlete_id=p_athlete) and (p_person is null or h.sport_person_id=p_person) and (p_institution is null or h.institution_id=p_institution) and (p_event is null or h.event_id=p_event) and (p_sport is null or h.sport_id=p_sport))
 select (select count(*) from filtered),coalesce((select jsonb_agg(to_jsonb(r)) from (select * from filtered order by event_date desc,event_id,kind,code,athlete_id limit 50 offset greatest(0,least(coalesce(p_offset,0),100000)))r),'[]'::jsonb) into total,result;
 return jsonb_build_object('rows',result,'total',total);
end$$;
