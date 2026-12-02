begin;
set local statement_timeout='30s';
select set_config('request.jwt.claim.sub',(select id from public.app_users where lower(role) in ('admin','super_admin') limit 1),true);
create temporary table bracket_test_result(result jsonb);
do $test$
declare tid text:=gen_random_uuid()::text; ids text[]:='{}'; id1 text; i integer; result jsonb; sf text; nxt text; wid text; before_count integer;
begin
 insert into public.tournaments(id,name,created_by) values(tid,'Bracket rollback verification',auth.uid());
 for i in 1..4 loop
  id1:=gen_random_uuid()::text; ids:=array_append(ids,id1);
  insert into public.teams(id,tournament_id,name,registration_status) values(id1,tid,'Test team '||i,'Confirmed');
 end loop;
 insert into public.matches(id,tournament_id,stage,status,home_team_id,away_team_id) values(gen_random_uuid()::text,tid,'league','Cancelled',ids[1],ids[2]);
 delete from public.standings where tournament_id=tid;
 for i in 1..4 loop insert into public.standings(tournament_id,team_id,team_name,points,group_name,stage_type) values(tid,ids[i],'Test team '||i,20-i,'','league');end loop;
 result:=public.create_progression_bracket_v188(tid,'{"scopes":[{"group_name":"","direct_qualifiers":4,"playoff_pairs":[]}],"field":4,"third_place":true,"protected_groups":false,"method":"position","matches":[{"key":"SF1","round":1,"slot":1,"round_name":"Semi-finals","home":{"group_name":"","rank":1},"away":{"group_name":"","rank":4}},{"key":"SF2","round":1,"slot":2,"round_name":"Semi-finals","home":{"group_name":"","rank":2},"away":{"group_name":"","rank":3}},{"key":"FINAL","round":2,"slot":1,"round_name":"Final","home":{"winner":"SF1"},"away":{"winner":"SF2"}},{"key":"3RD","round":3,"slot":1,"round_name":"Third place","home":{"loser":"SF1"},"away":{"loser":"SF2"}}]}'::jsonb);
 if (result->>'fixtures_count')::int<>4 then raise exception 'Unexpected fixture count %',result;end if;
 select id into sf from public.matches where tournament_id=tid and match_label='SF1';
 select id into nxt from public.matches where tournament_id=tid and match_label='FINAL';
 update public.matches set status='Completed',publication_status='PUBLISHED',home_score=1,away_score=0 where id=sf;
 select home_team_id into wid from public.matches where id=nxt;
 if wid is distinct from ids[1] then raise exception 'Winner did not advance: %',wid;end if;
 if (select home_team_id from public.matches where tournament_id=tid and match_label='3RD') is distinct from ids[4] then raise exception 'Loser did not enter third place';end if;
 update public.matches set publication_status='DRAFT' where id=sf;
 if (select home_team_id from public.matches where id=nxt) is not null then raise exception 'Retracted winner remained';end if;
 update public.matches set publication_status='PUBLISHED',home_score=0,away_score=0,went_to_pens=true,home_score_pens=3,away_score_pens=4 where id=sf;
 if (select home_team_id from public.matches where id=nxt) is distinct from ids[4] then raise exception 'Penalty winner failed';end if;
 insert into bracket_test_result values(result||jsonb_build_object('normal_win',true,'penalty_win',true,'retraction',true,'third_place',true));
end $test$;
select * from bracket_test_result;
rollback;