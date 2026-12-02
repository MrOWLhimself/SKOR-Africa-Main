begin;
do $$
declare r public.team_registrations; uid uuid; org uuid; mid text; payload jsonb; result jsonb; pid text; denied boolean:=false;
begin
 select * into r from public.team_registrations where id::text='7f23c183-6a31-4150-827e-9485073f0b2f';
 select created_by into org from public.tournaments where id=r.tournament_id;
 select claimed_by_user_id,id into uid,pid from public.tournament_players where team_id=r.team_id and claimed_by_user_id is not null limit 1;
 select id into mid from public.matches where tournament_id=r.tournament_id and r.team_id in(home_team_id,away_team_id) and lower(status)='scheduled' and not exists(select 1 from public.match_lineup_submissions s where s.match_id=matches.id and s.team_id=r.team_id) limit 1;
 if mid is null or uid is null then raise exception 'Test fixture or player missing'; end if;
 perform set_config('request.jwt.claim.sub',uid::text,true);
 perform public.edit_competition_player_v183(pid,jsonb_build_object('position','Midfielder'));
 insert into public.club_roles(club_id,user_id,user_email,role,status) values(r.club_id,uid::text,'','coach','active');
 select jsonb_agg(jsonb_build_object('tournament_player_id',id,'player_id',profile_id,'display_name',display_name,'position',position,'jersey_number',rn,'is_starting',true,'is_substitute',false,'is_captain',rn=1,'is_goalkeeper',rn=1)) into payload from (select id,profile_id,display_name,position,row_number() over(order by id) rn from public.tournament_players where team_id=r.team_id limit 11) p;
 begin perform public.submit_lineup(mid,r.team_id,payload,null);
 exception when others then if lower(sqlerrm) like '%eligible%' then denied:=true; else raise; end if; end;
 if not denied then raise exception 'Pending players incorrectly accepted'; end if;
 perform set_config('request.jwt.claim.sub',org::text,true);
 perform public.review_competition_squad_v182(r.id::text,'approved');
 perform set_config('request.jwt.claim.sub',uid::text,true);
 denied:=false;
 begin perform public.edit_competition_player_v183(pid,jsonb_build_object('position','Forward'));
 exception when others then if sqlerrm like '%approved and locked%' then denied:=true; else raise; end if; end;
 if not denied then raise exception 'Approved entry editable'; end if;
 result:=public.submit_lineup(mid,r.team_id,payload,null);
 perform set_config('request.jwt.claim.sub',org::text,true);
 perform public.review_lineup((result->>'submission_id')::uuid,'APPROVE_AND_LOCK',null);
 if not exists(select 1 from public.match_lineup_submissions where id::text=result->>'submission_id' and status='LOCKED') then raise exception 'Lineup failed to lock'; end if;
end $$;
rollback;
