begin; set local statement_timeout='40s';
select set_config('request.jwt.claim.sub',(select id from public.app_users where lower(role) in ('admin','super_admin') limit 1),true);
create temporary table early_test_result(result jsonb);
do $test$
declare tid text:=gen_random_uuid()::text; ids text[]:='{}'; mid text[]:='{}'; x text;i int;plan jsonb;res jsonb;sf text;blocked boolean:=false;
begin
insert into public.tournaments(id,name,created_by) values(tid,'Early bracket rollback verification',auth.uid());
for i in 1..4 loop x:=gen_random_uuid()::text;ids:=array_append(ids,x);
insert into public.teams(id,tournament_id,name,registration_status) values(x,tid,'Test team '||i,'Confirmed');end loop;
for i in 1..2 loop x:=gen_random_uuid()::text;mid:=array_append(mid,x);
insert into public.matches(id,tournament_id,stage,group_name,status,publication_status,home_team_id,away_team_id)
values(x,tid,'Group Stage',case i when 1 then 'Group A' else 'Group B' end,'Scheduled','LIVE',ids[i*2-1],ids[i*2]);end loop;
plan:='{"scopes":[{"group_name":"Group A","direct_qualifiers":2},{"group_name":"Group B","direct_qualifiers":2}],"matches":[{"round":1,"slot":1,"home":{"group_name":"Group A","rank":1},"away":{"group_name":"Group B","rank":2}},{"round":1,"slot":2,"home":{"group_name":"Group B","rank":1},"away":{"group_name":"Group A","rank":2}}]}'::jsonb;
res:=public.create_progression_bracket_v188(tid,plan);
if (res->>'fixtures_count')::int<>3 then raise exception 'Incorrect field';end if;
if exists(select 1 from public.knockout_slots where tournament_id=tid and (home_team_id is not null or away_team_id is not null)) then raise exception 'Premature qualifiers';end if;
select match_id into sf from public.knockout_slots where tournament_id=tid and round_number=1 and slot_number=1;
begin update public.matches set status='Live' where id=sf;exception when raise_exception then if sqlerrm like '%qualifiers must be confirmed%' then blocked:=true;else raise;end if;end;
if not blocked then raise exception 'Premature kickoff allowed';end if;
update public.matches set status='Completed',publication_status='PUBLISHED',home_score=1,away_score=0 where id=mid[1];
delete from public.standings where tournament_id=tid;
for i in 1..4 loop
insert into public.standings(tournament_id,team_id,team_name,points,rank_position,group_name,stage_type)
values(tid,ids[i],'Test team '||i,case when i%2=1 then 3 else 0 end,case when i%2=1 then 1 else 2 end,case when i<=2 then 'Group A' else 'Group B' end,'group');
end loop;
set constraints all immediate;
if (select home_team_id from public.matches where id=sf) is distinct from ids[1] then raise exception 'Group A did not auto-fill';end if;
if (select away_team_id from public.matches where id=sf) is not null then raise exception 'Group B filled early';end if;
set constraints all deferred;
update public.matches set publication_status='DRAFT' where id=mid[1];
set constraints all immediate;
if (select home_team_id from public.matches where id=sf) is not null then raise exception 'Retraction did not clear qualifier';end if;
insert into early_test_result values(res||jsonb_build_object('pending_creation',true,'group_auto_fill',true,'other_group_waits',true,'kickoff_guard',true,'retraction',true));
end $test$;
select * from early_test_result;rollback;
