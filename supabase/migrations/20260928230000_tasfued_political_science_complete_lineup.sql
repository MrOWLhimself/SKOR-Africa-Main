-- Complete the Political Science side using the organizer-supplied roster.
-- Yaya Tobiloba and Olamide Israel were both supplied as #3; preserve the
-- source values pending organizer correction rather than silently renumbering.
with supplied(display_name,jersey_number,position) as (
 values ('Okpo David',2,'Defender'),('Richard Adeniyi',4,null),('Olamide Israel',3,null)
)
insert into public.player_profiles(id,full_name,jersey_number,primary_position,is_public)
select md5('tsc26-profile:tsc26-polsci:'||lower(display_name))::uuid::text,
 display_name,jersey_number,position,true from supplied
on conflict(id) do nothing;

with supplied(display_name,jersey_number,position) as (
 values ('Okpo David',2,'Defender'),('Richard Adeniyi',4,null),('Olamide Israel',3,null)
)
insert into public.players(id,display_name,profile_id,jersey_number,position)
select 'tsc26-player-'||md5('tsc26-polsci:'||lower(display_name)),display_name,
 md5('tsc26-profile:tsc26-polsci:'||lower(display_name))::uuid::text,jersey_number,position
from supplied on conflict(id) do nothing;

with supplied(display_name,jersey_number,position) as (
 values ('Okpo David',2,'Defender'),('Richard Adeniyi',4,null),('Olamide Israel',3,null)
)
insert into public.tournament_players(id,tournament_id,season_id,competition_id,team_id,club_id,profile_id,display_name,jersey_number,position,status,registration_status,identity_status)
select 'tsc26-player-'||md5('tsc26-polsci:'||lower(display_name)),
 'tournament-b166e1c1-ec48-4e94-a2ab-d06b0b765c0f',
 'season-b166e1c1-ec48-4e94-a2ab-d06b0b765c0f','tsc25-competition',
 'tsc26-polsci','6a1e7ad0863c3145501469fd',
 md5('tsc26-profile:tsc26-polsci:'||lower(display_name))::uuid::text,
 display_name,jersey_number,position,'active','approved','linked'
from supplied on conflict(id) do nothing;

with supplied(display_name,jersey_number,position,order_index) as (
 values ('Okpo David',2,'Defender',11),('Richard Adeniyi',4,null,12),('Olamide Israel',3,null,13)
)
insert into public.match_lineup_players(id,lineup_id,match_id,team_id,player_id,tournament_player_id,display_name,jersey_number,position,is_starting,is_substitute,order_index,season_id,competition_id)
select 'tsc26-lineup-'||md5('polsci:'||md5('tsc26-profile:tsc26-polsci:'||lower(s.display_name))::uuid::text),
 sub.id::text,sub.match_id,'tsc26-polsci',
 md5('tsc26-profile:tsc26-polsci:'||lower(s.display_name))::uuid::text,
 'tsc26-player-'||md5('tsc26-polsci:'||lower(s.display_name)),
 s.display_name,s.jersey_number,s.position,true,false,s.order_index,
 'season-b166e1c1-ec48-4e94-a2ab-d06b0b765c0f','tsc25-competition'
from supplied s join public.match_lineup_submissions sub
 on sub.match_id='2a405da6-c70f-427f-bd07-727fa48c00b0' and sub.team_id='tsc26-polsci'
on conflict(id) do nothing;

update public.match_lineup_players set position='Goalkeeper',is_goalkeeper=true,jersey_number=1
 where match_id='2a405da6-c70f-427f-bd07-727fa48c00b0' and team_id='tsc26-polsci' and display_name='Olawale Sekere';
update public.match_lineup_players set position='Defender',jersey_number=6
 where match_id='2a405da6-c70f-427f-bd07-727fa48c00b0' and team_id='tsc26-polsci' and display_name='Boniface Daniel';
