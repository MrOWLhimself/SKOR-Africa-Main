set local lock_timeout='5s';set local statement_timeout='30s';
select set_config('request.jwt.claim.sub','2593fc42-5ce1-47fa-a32f-4a1b588d8f5b',true);
select set_config('request.jwt.claims','{"sub":"2593fc42-5ce1-47fa-a32f-4a1b588d8f5b","email":"skorafrica.app@gmail.com","role":"authenticated"}',true);
do $$
declare m public.matches%rowtype; m2 public.matches%rowtype; t text; homep text[]:='{}'; awayp text[]:='{}'; pl text; i int; x jsonb; rejected boolean; ev text;
begin
 select * into m from public.matches where id='f421671c-23f3-48a1-b919-66f52a729efd';
 m.id:='football-rules-test-'||gen_random_uuid();m.home_team_id:='rules-home-'||gen_random_uuid();m.away_team_id:='rules-away-'||gen_random_uuid();m.status:='Scheduled';m.match_period:='PRE_MATCH';m.actual_kickoff_at:=null;m.home_score:=0;m.away_score:=0;m.match_minute:=0;m.match_clock_running:=false;m.official_verified_lock:=false;m.locked:=false;
 insert into public.teams(id,name,tournament_id,competition_id,season_id,registration_status) values(m.home_team_id,'Rules home test',m.tournament_id,m.competition_id,m.season_id,'Confirmed'),(m.away_team_id,'Rules away test',m.tournament_id,m.competition_id,m.season_id,'Confirmed');
 insert into public.matches select m.*;
 perform public.football_match_rules(m.tournament_id,'{"max_substitutions":1,"max_windows":1,"max_named_substitutes":2,"extra_time_substitutes":0,"strict_lineup":true}');
 rejected:=false;
 begin perform public.core_start_match_v1(m.id);exception when others then if sqlerrm like 'Each team needs%' then rejected:=true;else raise;end if;end;
 if not rejected then raise exception 'Kickoff accepted empty lineups';end if;
 foreach t in array array[m.home_team_id,m.away_team_id] loop
  for i in 1..9 loop
   pl:='rules-player-'||gen_random_uuid();
   insert into public.player_profiles(id,full_name) values(pl,'Rules test '||i);
   insert into public.tournament_players(id,profile_id,tournament_id,team_id,season_id,display_name,position,jersey_number) values(pl,pl,m.tournament_id,t,m.season_id,'Rules player '||i,case when i=1 then 'GK' else 'CM' end,i);
   insert into public.match_lineup_players(id,match_id,team_id,tournament_player_id,player_id,display_name,jersey_number,position,is_starting,is_substitute,is_goalkeeper) values(gen_random_uuid()::text,m.id,t,pl,pl,'Rules player '||i,i,case when i=1 then 'GK' else 'CM' end,i<=7,i>7,i=1);
   if t=m.home_team_id then homep:=array_append(homep,pl);else awayp:=array_append(awayp,pl);end if;
  end loop;
 end loop;
 perform public.core_start_match_v1(m.id);
 if not exists(select 1 from public.matches where id=m.id and (football_rule_snapshot->>'max_substitutions')::int=1) then raise exception 'Rules not saved at kickoff';end if;
 perform public.football_match_rules(m.tournament_id,'{"max_substitutions":5,"max_windows":3,"max_named_substitutes":9,"extra_time_substitutes":1,"strict_lineup":true}');
 update public.matches set match_minute=10,match_clock_running=false where id=m.id;
 x:=public.core_record_match_event_v1(m.id,m.home_team_id,homep[8],null,homep[2],null,'substitution',10,0,'{"substitution_window_id":"test-window"}');
 if not exists(select 1 from public.match_lineup_players where match_id=m.id and tournament_player_id=homep[2] and subbed_out_minute=10) or not exists(select 1 from public.match_lineup_players where match_id=m.id and tournament_player_id=homep[8] and subbed_in_minute=10) then raise exception 'Paired substitution failed';end if;
 rejected:=false;begin perform public.core_record_match_event_v1(m.id,m.home_team_id,homep[9],null,homep[3],null,'substitution',11,0,'{"substitution_window_id":"test-window-2"}');exception when others then if sqlerrm like 'Approved substitution limit%' then rejected:=true;else raise;end if;end;
 if not rejected then raise exception 'Mid-match rule change bypassed substitution limit';end if;
 perform public.core_record_match_event_v1(m.id,m.away_team_id,awayp[2],null,null,null,'yellow_card',12,0,'{}');
 x:=public.core_record_match_event_v1(m.id,m.away_team_id,awayp[2],null,null,null,'yellow_card',13,0,'{}');
 if x->'event'->>'event_type'<>'second_yellow_red' then raise exception 'Second yellow not converted';end if;
 rejected:=false;begin perform public.core_record_match_event_v1(m.id,m.away_team_id,awayp[2],null,null,null,'goal',14,0,'{}');exception when others then if sqlerrm like 'Sent-off player%' then rejected:=true;else raise;end if;end;
 if not rejected then raise exception 'Sent-off player recorded goal';end if;
 perform public.core_record_match_event_v1(m.id,m.away_team_id,awayp[3],null,null,null,'own_goal',15,0,'{}');
 perform public.core_record_match_event_v1(m.id,m.home_team_id,homep[9],null,null,null,'yellow_card',16,0,'{}');
 update public.matches set match_minute=20,match_clock_running=false where id=m.id;
 x:=private.phase8_recalculate_match_stats(m.id);
 if x->>'status'<>'CURRENT' or x->>'coverage_level'<>'BASIC' then raise exception 'Basic engine unavailable';end if;
 if not exists(select 1 from public.match_team_statistics_v2 where match_id=m.id and team_id=m.home_team_id and goals=1 and shots is null) then raise exception 'Own-goal attribution or unknown stats incorrect';end if;
 if exists(select 1 from public.player_match_records where match_id=m.id and tournament_player_id=awayp[3] and goals>0) then raise exception 'Own goal credited as scorer goal';end if;
 if exists(select 1 from public.player_match_records where match_id=m.id and tournament_player_id=homep[9] and (appearance_confirmed or minutes_played>0)) then raise exception 'Unused substitute credited appearance';end if;
 if exists(select 1 from public.player_match_records where match_id=m.id and tournament_player_id=awayp[2] and minutes_played>13) then raise exception 'Dismissed player credited extra minutes';end if;
 if exists(select 1 from public.player_match_records where match_id=m.id and minutes_played>20) then raise exception 'Live match credited full match minutes';end if;

 -- A second match proves shared and exhausted opportunities separately from the player limit.
 m2:=m;m2.id:='football-window-test-'||gen_random_uuid();
 insert into public.matches select m2.*;
 insert into public.match_lineup_players(id,match_id,team_id,tournament_player_id,player_id,display_name,jersey_number,position,is_starting,is_substitute,is_goalkeeper)
 select gen_random_uuid()::text,m2.id,team_id,tournament_player_id,player_id,display_name,jersey_number,position,case when tournament_player_id=awayp[8] then true else is_starting end,case when tournament_player_id=awayp[8] then false else is_substitute end,is_goalkeeper from public.match_lineup_players where match_id=m.id and tournament_player_id<>awayp[2];
 perform public.football_match_rules(m.tournament_id,'{"max_substitutions":5,"max_windows":1,"max_named_substitutes":9,"extra_time_substitutes":0,"strict_lineup":true}');
 update public.match_lineup_players set jersey_number=2 where match_id=m2.id and tournament_player_id=homep[1];
 rejected:=false;begin perform public.core_start_match_v1(m2.id);exception when others then if sqlerrm like 'Duplicate shirt%' then rejected:=true;else raise;end if;end;
 if not rejected then raise exception 'Duplicate lineup shirt accepted';end if;
 update public.match_lineup_players set jersey_number=1 where match_id=m2.id and tournament_player_id=homep[1];
 perform public.core_start_match_v1(m2.id);
 perform public.core_record_match_event_v1(m2.id,m2.home_team_id,homep[8],null,homep[2],null,'substitution',10,0,'{"substitution_window_id":"shared-window"}');
 rejected:=false;begin perform public.core_record_match_event_v1(m2.id,m2.home_team_id,homep[9],null,homep[3],null,'substitution',10,0,'{"substitution_window_id":"new-window"}');exception when others then if sqlerrm like 'Approved substitution opportunities%' then rejected:=true;else raise;end if;end;
 if not rejected then raise exception 'Extra opportunity accepted';end if;
 perform public.core_record_match_event_v1(m2.id,m2.home_team_id,homep[9],null,homep[3],null,'substitution',10,0,'{"substitution_window_id":"shared-window"}');
 update public.matches set match_period='SECOND_HALF',match_minute=90,match_clock_running=false where id=m.id;
 x:=public.core_full_time_publish_v1(m.id);
 if x->>'status'<>'Completed' then raise exception 'Full-time publication failed';end if;
 if not exists(select 1 from public.tournament_players where id=homep[1] and clean_sheets=1) then raise exception 'Participating goalkeeper missing clean sheet';end if;
end $$;
