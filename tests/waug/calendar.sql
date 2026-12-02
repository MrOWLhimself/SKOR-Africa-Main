begin;
create function pg_temp.assert_true(ok boolean,message text) returns void language plpgsql as $$begin if ok is distinct from true then raise exception 'ASSERT: %',message;end if;end$$;
do $$declare r record;actual text[];cal jsonb;begin
for r in select * from(values
(3,'Football'),(4,'Football,Basketball,Tennis,Table Tennis,Chess,Scrabble,Swimming,Judo,Taekwondo'),(5,'Football,Basketball,Volleyball,Tennis,Table Tennis,Chess,Scrabble,Swimming,Judo,Taekwondo'),(6,'Football,Basketball,Volleyball,Tennis,Table Tennis,Squash,Chess,Scrabble,Swimming,Judo,Taekwondo,Athletics'),(7,'Football,Basketball,Volleyball,Hockey,Handball,Cricket,Tennis,Table Tennis,Squash,Chess,Scrabble,Esports,Swimming,Judo,Taekwondo,Athletics'),(8,'Football,Basketball,Volleyball,Hockey,Handball,Cricket,Tennis,Badminton,Table Tennis,Squash,Chess,Scrabble,Esports,Swimming,Athletics'),(9,'Football,Basketball,Volleyball,Hockey,Handball,Cricket,Tennis,Badminton,Table Tennis,Squash,Chess,Scrabble,Esports,Swimming,Athletics'),(10,'Football,Basketball,Volleyball,Hockey,Handball,Cricket,Tennis,Badminton,Table Tennis,Squash,Chess,Scrabble,Esports,Athletics'),(11,'Football'))v(day,names) loop
cal:=public.waug_calendar_v1(make_date(2026,10,r.day));
select array_agg(x->>'name' order by x->>'name') into actual from jsonb_array_elements(cal->'sports')x where (x->>'active_on_date')::boolean;
perform pg_temp.assert_true(actual=(select array_agg(n order by n) from unnest(string_to_array(r.names,','))n),'Exact active sports on October '||r.day);
end loop;
cal:=public.waug_calendar_v1('2026-10-03');
perform pg_temp.assert_true(jsonb_array_length(cal->'sports')=17,'All 17 supplied sports retained');
perform pg_temp.assert_true((select count(*) from jsonb_array_elements(cal->'sports')x where (x->>'starts_tomorrow')::boolean)=8,'Eight sports start tomorrow');
perform pg_temp.assert_true(jsonb_array_length(cal->'activities')=2,'Meetings remain internal');
perform pg_temp.assert_true(not cal::text like '%source_reference%','Internal provenance excluded');
cal:=public.waug_calendar_v1('2026-10-12');
perform pg_temp.assert_true(not exists(select 1 from jsonb_array_elements(cal->'sports')x where x->>'status'='completed'),'Calendar dates alone do not complete sports');
perform pg_temp.assert_true((select start_date='2026-10-02' and end_date='2026-10-12' and competition_start_date='2026-10-03' and closing_date='2026-10-11' from public.multi_sport_games where slug='waug-2026'),'Broader metadata preserved');
end$$;
set local role anon;
select pg_temp.assert_true(jsonb_array_length(public.waug_calendar_v1('2026-10-03')->'sports')=17,'Anonymous approved calendar read');
do $$begin
begin perform public.waug_calendar_operations_v1();raise exception 'Anonymous operations unexpectedly allowed';exception when insufficient_privilege then null;end;
begin perform 1 from public.game_calendar_activities;raise exception 'Anonymous raw activities unexpectedly allowed';exception when insufficient_privilege then null;end;
begin perform 1 from public.game_data_readiness;raise exception 'Anonymous readiness unexpectedly allowed';exception when insufficient_privilege then null;end;
end$$;
reset role;
select set_config('request.jwt.claims','{"role":"authenticated"}',true);
do $$begin begin perform public.waug_calendar_operations_v1();raise exception 'No-user operations unexpectedly allowed';exception when insufficient_privilege then null;end;end$$;
select set_config('request.jwt.claims','{"sub":"2593fc42-5ce1-47fa-a32f-4a1b588d8f5b","role":"authenticated"}',true);
do $$declare sid uuid;g uuid;ops jsonb;begin
select id into g from public.multi_sport_games where slug='waug-2026';select id into sid from public.game_sports where game_id=g and slug='football';
ops:=public.waug_calendar_operations_v1(sid);
perform pg_temp.assert_true(jsonb_array_length(ops->'activities')=4,'Operations sees all four supplied activities');
begin
perform set_config('skor.waug_operation','enabled',true);
insert into public.game_events(game_id,sport_id,title,event_date,status,verification_status)values(g,sid,'Controlled blocked event','2026-10-03','scheduled','draft');
raise exception 'Unconfigured calendar sport accepted detailed event';
exception when check_violation then null;end;

perform public.waug_calendar_operations_v1(sid,'event_programme','partial','Controlled readiness QA');
perform pg_temp.assert_true(exists(select 1 from public.game_data_readiness where sport_id=sid and requirement='event_programme' and status='partial' and updated_by=auth.uid()),'Readiness persisted with actor');
perform public.waug_calendar_operations_v1(sid,null,null,'',true,'Controlled authorised completion QA');
perform pg_temp.assert_true(exists(select 1 from jsonb_array_elements(public.waug_calendar_v1('2026-10-12')->'sports')x where x->>'id'=sid::text and x->>'status'='completed'),'Explicit completion shown');
perform pg_temp.assert_true(exists(select 1 from public.games_operations_audit where entity_id=sid and action='completion' and reason='Controlled authorised completion QA'),'Completion audited');
perform public.waug_calendar_operations_v1(sid,null,null,'',false,'Controlled reopening QA');
perform pg_temp.assert_true((select count(distinct platform_sport_id)=17 from public.game_sports where game_id=g),'Unique canonical sport identities');
end$$;
select 'PASS: exact nine-date programme, count, duration boundaries, private meetings, public reads, denied writes, readiness and completion audit' result;
rollback;
