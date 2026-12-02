begin;
select set_config('skor.waug_operation','enabled',true);
with g as(select id from public.multi_sport_games where slug='waug-2026'), evidence as (
select e.game_id,e.sport_id,v.institution_id,lower(e.gender) gender
from public.game_events e cross join lateral(values(e.home_institution_id),(e.away_institution_id),(e.winner_institution_id))v(institution_id)
where e.game_id=(select id from g) and e.status in('completed','full_time','finished') and e.verification_status in('submitted','verified','official')
union
select e.game_id,e.sport_id,p.institution_id,lower(e.gender) from public.game_events e join public.game_event_participants p on p.event_id=e.id
where e.game_id=(select id from g) and e.status in('completed','full_time','finished') and e.verification_status in('submitted','verified','official')
union
select e.game_id,e.sport_id,m.institution_id,lower(e.gender) from public.game_events e join public.game_medals m on m.event_id=e.id where e.game_id=(select id from g) and e.verification_status='official' and e.published_at is not null
union
select en.game_id,en.sport_id,en.institution_id,lower(a.gender) from public.game_athlete_sport_entries en join public.game_athletes a on a.id=en.athlete_id
where en.game_id=(select id from g) and a.registration_status='approved' and en.status in('registered','approved','confirmed','active')
), grouped as(select x.game_id,x.institution_id,x.sport_id,bool_or(x.gender in('male','men')) male_entry,bool_or(x.gender in('female','women')) female_entry,bool_or(x.gender='mixed') mixed_entry from evidence x join public.game_institutions i on i.id=x.institution_id and i.game_id=x.game_id and i.accreditation_status='accredited' join public.game_sports s on s.id=x.sport_id and s.game_id=x.game_id where s.status not in('draft','cancelled') group by x.game_id,x.institution_id,x.sport_id)
insert into public.game_institution_sport_entries(game_id,institution_id,sport_id,status,male_entry,female_entry,mixed_entry,notes)
select game_id,institution_id,sport_id,'confirmed',coalesce(male_entry,false),coalesce(female_entry,false),coalesce(mixed_entry,false),'Participation reconciled from completed WAUG events, published medals and approved athlete sport entries on 14 October 2026; not a delegation-size declaration.'
from grouped
on conflict(game_id,institution_id,sport_id) do update set
male_entry=public.game_institution_sport_entries.male_entry or excluded.male_entry,
female_entry=public.game_institution_sport_entries.female_entry or excluded.female_entry,
mixed_entry=public.game_institution_sport_entries.mixed_entry or excluded.mixed_entry,
status=case when public.game_institution_sport_entries.status in('rejected','withdrawn') then 'confirmed' else public.game_institution_sport_entries.status end;
insert into public.game_athlete_sport_entries(game_id,institution_id,athlete_id,sport_id,status)
select distinct a.game_id,a.institution_id,a.id,e.sport_id,'confirmed' from public.game_athletes a
join public.game_event_participants p on p.athlete_id=a.id and p.institution_id=a.institution_id
join public.game_events e on e.id=p.event_id and e.game_id=a.game_id
where a.game_id=(select id from public.multi_sport_games where slug='waug-2026') and a.registration_status='approved'
and e.status in('completed','finished','full_time') and e.verification_status in('submitted','verified','official')
and not exists(select 1 from public.game_athlete_sport_entries en where en.athlete_id=a.id and en.sport_id=e.sport_id);
commit;
select jsonb_build_object('institutions',(public.waug_public_v1('institutions')->'rows'),'medal_total',(select sum((x->>'total')::integer) from jsonb_array_elements(public.waug_public_v1('medals')->'rows')x));
