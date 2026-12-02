with final_table(pos,club_id,team_name,p,w,d,l,gf,ga,gd,pts) as (values
(1,'npfl-club-rangers','Rangers International FC',38,19,11,8,47,27,20,68),
(2,'npfl-club-rivers-united','Rivers United FC',38,19,10,9,44,31,13,67),
(3,'npfl-club-3sc','Shooting Stars Sports Club (3SC)',38,18,6,14,41,40,1,60),
(4,'npfl-club-ikorodu-city','Ikorodu City FC',38,16,10,12,43,39,4,58),
(5,'npfl-club-bendel-insurance','Bendel Insurance FC',38,14,14,10,44,38,6,56),
(6,'npfl-club-nasarawa-united','Nasarawa United FC',38,16,8,14,37,34,3,56),
(7,'npfl-club-abia-warriors','Abia Warriors FC',38,16,7,15,31,34,-3,55),
(8,'npfl-club-barau','Barau FC',38,13,13,12,33,30,2,52),
(9,'npfl-club-katsina-united','Katsina United FC',38,14,10,14,36,39,-3,52),
(10,'npfl-club-plateau-united','Plateau United FC',38,15,5,18,39,40,-1,50),
(11,'npfl-club-enyimba','Enyimba FC',38,13,10,15,44,42,2,49),
(12,'npfl-club-kun-khalifat','Kun Khalifat FC',38,13,10,15,42,43,-1,49),
(13,'npfl-club-warri-wolves','Warri Wolves',38,13,10,15,36,41,-5,49),
(14,'npfl-club-niger-tornadoes','Niger Tornadoes FC',38,13,9,16,37,36,1,48),
(15,'npfl-club-kano-pillars','Kano Pillars FC',38,15,6,17,34,39,-5,48),
(16,'npfl-club-kwara-united','Kwara United FC',38,13,11,14,32,36,-4,47),
(17,'npfl-club-remo-stars','Remo Stars FC',38,14,5,19,42,47,-5,47),
(18,'npfl-club-el-kanemi-warriors','El-Kanemi Warriors FC',38,13,8,17,30,46,-16,47),
(19,'npfl-club-bayelsa-united','Bayelsa United FC',38,11,10,17,37,42,-5,43),
(20,'npfl-club-wikki-tourists','Wikki Tourists FC',38,9,13,16,36,48,-12,40)
), ins_teams as (
 insert into public.teams(id,tournament_id,season_id,competition_id,club_id,name,registration_status)
 select 'npfl-2025-26-team-'||regexp_replace(lower(team_name),'[^a-z0-9]+','-','g'),'npfl-2025-26','npfl-2025-26-season','npfl',club_id,team_name,'Approved' from final_table
 on conflict (id) do update set club_id=excluded.club_id,name=excluded.name,competition_id=excluded.competition_id,season_id=excluded.season_id returning id,club_id,name
)
insert into public.standings(id,tournament_id,season_id,competition_id,team_id,team_name,played,won,drawn,lost,goals_for,goals_against,goal_difference,points,updated_at)
select 'stand-npfl-2025-26-'||t.id,'npfl-2025-26','npfl-2025-26-season','npfl',t.id,f.team_name,f.p,f.w,f.d,f.l,f.gf,f.ga,f.gd,f.pts,now() from final_table f join ins_teams t on t.club_id=f.club_id
on conflict (id) do update set team_name=excluded.team_name,played=excluded.played,won=excluded.won,drawn=excluded.drawn,lost=excluded.lost,goals_for=excluded.goals_for,goals_against=excluded.goals_against,goal_difference=excluded.goal_difference,points=excluded.points,updated_at=now();
update public.seasons set top_scorer_name='Godwin Obaje / Victor Mbaoma / Jonathan Mairiga',top_scorer_goals=14,champion_team_name='Rangers International FC' where id='npfl-2025-26-season';
