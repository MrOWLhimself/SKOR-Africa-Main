-- All writes below target session-local temporary tables. Production records are read only as row templates.
begin;
create temp table stage_test_templates as select
 (select to_jsonb(x) from public.matches x where tournament_id='74e77cd2-57cb-4b07-9934-6cf2ae9f7681' limit 1) m,
 (select to_jsonb(x) from public.competition_stages x where id='5074667e-cf99-482a-8206-0c35a826eb8a') g,
 (select to_jsonb(x) from public.competition_stages x where id='54fac161-7b3b-479a-8639-07ce30df20f0') k,
 (select to_jsonb(x) from public.tournament_groups x limit 1) grp,
 (select to_jsonb(x) from public.group_teams x limit 1) member,
 (select to_jsonb(x) from public.standings x limit 1) standing,
 (select to_jsonb(x) from public.knockout_slots x limit 1) slot;
create temp table matches(like public.matches including defaults);
create temp table competition_stages(like public.competition_stages including defaults);
create temp table tournament_groups(like public.tournament_groups including defaults);
create temp table group_teams(like public.group_teams including defaults);
create temp table standings(like public.standings including defaults);
create temp table knockout_slots(like public.knockout_slots including defaults);
do $test$
declare tmpl record;group_id text;gi int;ti int;mi int;stagejson jsonb;result jsonb;definition text;
begin
 select * into tmpl from stage_test_templates;
 definition:=pg_get_functiondef('private.advance_group_stage_v155(text)'::regprocedure);
 definition:=replace(replace(definition,'private.advance_group_stage_v155','pg_temp.advance_group_stage_v155'),'public.','pg_temp.');
 execute definition;
 insert into pg_temp.competition_stages select * from jsonb_populate_record(null::pg_temp.competition_stages,tmpl.g||jsonb_build_object('id','test-g','tournament_id','test-tourney','season_id','test-season','is_current',true,'is_active',true,'auto_advance',true,'groups_count',8,'qualifiers_per_group',2,'order_index',0));
 insert into pg_temp.competition_stages select * from jsonb_populate_record(null::pg_temp.competition_stages,tmpl.k||jsonb_build_object('id','test-k','tournament_id','test-tourney','season_id','test-season','order_index',1));
 for gi in 1..8 loop
  group_id:=gen_random_uuid()::text;
  insert into pg_temp.tournament_groups select * from jsonb_populate_record(null::pg_temp.tournament_groups,tmpl.grp||jsonb_build_object('id',group_id,'tournament_id','test-tourney','group_name','Group '||chr(64+gi),'group_order',gi));
  for ti in 1..4 loop
   insert into pg_temp.group_teams select * from jsonb_populate_record(null::pg_temp.group_teams,tmpl.member||jsonb_build_object('id',gen_random_uuid()::text,'tournament_id','test-tourney','group_id',group_id,'team_id','team-'||gi||'-'||ti));
   insert into pg_temp.standings select * from jsonb_populate_record(null::pg_temp.standings,tmpl.standing||jsonb_build_object('id',gen_random_uuid()::text,'tournament_id','test-tourney','stage_id','test-g','team_id','team-'||gi||'-'||ti,'team_name','Team '||gi||'/'||ti,'group_name','Group '||chr(64+gi),'points',12-ti*3,'goal_difference',8-ti,'goals_for',10-ti,'goals_against',ti,'won',4-ti));
  end loop;
  for mi in 1..6 loop
   insert into pg_temp.matches select * from jsonb_populate_record(null::pg_temp.matches,tmpl.m||jsonb_build_object('id',gen_random_uuid()::text,'tournament_id','test-tourney','stage_id','test-g','stage','Group Stage','group_name','Group '||chr(64+gi),'status','Completed','publication_status','PUBLISHED','result_under_review',false,'waug_event_id',null));
  end loop;
 end loop;
 for mi in 1..14 loop
  insert into pg_temp.matches select * from jsonb_populate_record(null::pg_temp.matches,tmpl.m||jsonb_build_object('id',gen_random_uuid()::text,'tournament_id','test-tourney','stage_id','stage-projection-test-k','stage','knockout','group_name',null,'round_name',case when mi<=8 then 'Round of 16' when mi<=12 then 'Semi-finals' when mi=13 then 'Final' else '3rd Place Playoff' end,'status','Scheduled','home_team_id',null,'away_team_id',null,'waug_event_id',null));
 end loop;
 update pg_temp.matches set status='Scheduled' where id=(select id from pg_temp.matches where stage='Group Stage' limit 1);
 result:=pg_temp.advance_group_stage_v155('test-tourney');
 if result->>'reason'<>'group_stage_incomplete' then raise exception 'Incomplete groups advanced: %',result;end if;
 update pg_temp.matches set status='Completed' where stage='Group Stage';
 update pg_temp.standings set points=6,goal_difference=6,goals_for=8,goals_against=2,won=2 where team_id='team-1-1';
 result:=pg_temp.advance_group_stage_v155('test-tourney');
 if result->>'advanced'<>'false' or result->>'reason' not like 'Resolve tied%' then raise exception 'Unresolved tie advanced: %',result;end if;
 update pg_temp.standings set points=9,goal_difference=7,goals_for=9,goals_against=1,won=3 where team_id='team-1-1';
 result:=pg_temp.advance_group_stage_v155('test-tourney');
 if result->>'advanced'<>'true' then raise exception 'Progression failed: %',result;end if;
 if (select count(*) from pg_temp.knockout_slots)<>16 then raise exception 'Expected full 16-team bracket plus third place';end if;
 if (select count(*) from pg_temp.matches where stage='knockout' and round_name='Semi-finals')<>2 then raise exception 'Semi-final repair failed';end if;
 if (select count(*) from pg_temp.matches where stage='knockout' and round_name='Quarter-finals')<>4 then raise exception 'Quarter-finals missing';end if;
 if not exists(select 1 from pg_temp.competition_stages where id='test-k' and is_current and is_active) then raise exception 'Stage did not activate';end if;
 if exists(select 1 from pg_temp.knockout_slots where round_number=1 and home_team_id not like '%-1') or exists(select 1 from pg_temp.knockout_slots where round_number=1 and away_team_id not like '%-2') then raise exception 'Qualification seeding mismatch';end if;
 result:=pg_temp.advance_group_stage_v155('test-tourney');
 if result->>'advanced'<>'false' or (select count(*) from pg_temp.knockout_slots)<>16 then raise exception 'Progression not idempotent';end if;
end $test$;
select 'PASS: incomplete groups blocked; 16-team qualification, bracket repair, stage activation and repeat protection verified in temporary tables' result;
rollback;
