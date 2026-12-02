-- Restore identifiable TASFUED participants without merging similarly named clubs.
create temporary table tasfued_identity_source on commit drop as
with raw as (
 select l.team_id,l.player_name name from public.match_lineups l where l.match_id='2a405da6-c70f-427f-bd07-727fa48c00b0'
 union all
 select e.team_id,e.player_name from public.match_events e where e.match_id in ('2a405da6-c70f-427f-bd07-727fa48c00b0','8b370393-4d7d-4ae0-b193-1a984580ec61')
 union all
 select e.team_id,e.related_player_name from public.match_events e where e.match_id in ('2a405da6-c70f-427f-bd07-727fa48c00b0','8b370393-4d7d-4ae0-b193-1a984580ec61') and lower(e.event_type)='substitution'
), cleaned as (
 select team_id,regexp_replace(trim(name),'^#?[0-9]+[[:space:]]+','') display_name from raw where team_id is not null and nullif(trim(name),'') is not null
)
select distinct on (team_id,lower(display_name)) team_id,display_name,
  (md5('tsc26-profile:'||team_id||':'||lower(display_name)))::uuid::text profile_id,
  'tsc26-player-'||md5(team_id||':'||lower(display_name)) tournament_player_id
from cleaned order by team_id,lower(display_name),display_name;

insert into public.player_profiles(id,full_name,is_public)
select profile_id,display_name,true from tasfued_identity_source
on conflict(id) do nothing;

insert into public.players(id,display_name,profile_id)
select tournament_player_id,display_name,profile_id from tasfued_identity_source
on conflict(id) do nothing;

insert into public.tournament_players(id,tournament_id,season_id,competition_id,team_id,club_id,profile_id,display_name,status,registration_status,identity_status)
select s.tournament_player_id,'tournament-b166e1c1-ec48-4e94-a2ab-d06b0b765c0f',
 'season-b166e1c1-ec48-4e94-a2ab-d06b0b765c0f','tsc25-competition',s.team_id,t.club_id,s.profile_id,s.display_name,'active','approved','linked'
from tasfued_identity_source s join public.teams t on t.id=s.team_id
on conflict(id) do nothing;

update public.match_lineups l set player_id=s.profile_id
from tasfued_identity_source s
where l.match_id='2a405da6-c70f-427f-bd07-727fa48c00b0' and l.team_id=s.team_id
 and lower(regexp_replace(trim(l.player_name),'^#?[0-9]+[[:space:]]+',''))=lower(s.display_name);

insert into public.match_lineup_players(id,lineup_id,match_id,team_id,player_id,tournament_player_id,display_name,jersey_number,is_starting,is_substitute,order_index,season_id,competition_id,subbed_in_minute,subbed_out_minute)
select 'tsc26-lineup-'||md5(l.id),sub.id::text,l.match_id,l.team_id,s.profile_id,s.tournament_player_id,s.display_name,l.jersey_number,l.is_starter,not l.is_starter,
 row_number() over(partition by l.team_id order by l.created_at)-1,
 'season-b166e1c1-ec48-4e94-a2ab-d06b0b765c0f','tsc25-competition',null,null
from public.match_lineups l join tasfued_identity_source s on s.team_id=l.team_id and lower(s.display_name)=lower(regexp_replace(trim(l.player_name),'^#?[0-9]+[[:space:]]+',''))
join public.match_lineup_submissions sub on sub.match_id=l.match_id and sub.team_id=l.team_id
where l.match_id='2a405da6-c70f-427f-bd07-727fa48c00b0'
on conflict(id) do nothing;

-- Only the eight starters evidenced by play/substitution records can be restored.
insert into public.match_lineup_players(id,lineup_id,match_id,team_id,player_id,tournament_player_id,display_name,jersey_number,is_starting,is_substitute,order_index,season_id,competition_id,subbed_in_minute,subbed_out_minute)
select 'tsc26-lineup-'||md5('polsci:'||s.profile_id),sub.id::text,sub.match_id,s.team_id,s.profile_id,s.tournament_player_id,s.display_name,
 case s.display_name when 'Yaya Tobiloba' then 3 when 'Makinde Aduragbemi' then 8 when 'Emmanuel Neymar' then 17
 when 'Ogunyale Boluwatife' then 20 when 'Hazard Fawaz' then 7 when 'Moshood' then 14
 when 'Olawale Sekere' then 1 when 'Emeka Vasco' then 5 when 'Boniface Daniel' then 6 when 'Fareed Yussuf' then 10 when 'Oljugba Michael' then 19 end,
 s.display_name not in ('Yaya Tobiloba','Makinde Aduragbemi','Emmanuel Neymar'),
 s.display_name in ('Yaya Tobiloba','Makinde Aduragbemi','Emmanuel Neymar'),
 row_number() over(order by s.display_name)-1,
 'season-b166e1c1-ec48-4e94-a2ab-d06b0b765c0f','tsc25-competition',
 case s.display_name when 'Yaya Tobiloba' then 52 when 'Makinde Aduragbemi' then 46 when 'Emmanuel Neymar' then 46 end,
 case s.display_name when 'Hazard Fawaz' then 52 when 'Ogunyale Boluwatife' then 46 when 'Moshood' then 46 end
from tasfued_identity_source s join public.match_lineup_submissions sub on sub.team_id=s.team_id and sub.match_id='2a405da6-c70f-427f-bd07-727fa48c00b0'
where s.team_id='tsc26-polsci'
on conflict(id) do nothing;

update public.match_events e set player_id=s.profile_id,profile_id=s.profile_id
from tasfued_identity_source s
where e.match_id in ('2a405da6-c70f-427f-bd07-727fa48c00b0','8b370393-4d7d-4ae0-b193-1a984580ec61')
 and e.team_id=s.team_id and lower(regexp_replace(trim(e.player_name),'^#?[0-9]+[[:space:]]+',''))=lower(s.display_name)
 and (e.player_id is distinct from s.profile_id or e.profile_id is distinct from s.profile_id);

update public.match_events e set related_player_id=s.profile_id
from tasfued_identity_source s
where e.match_id in ('2a405da6-c70f-427f-bd07-727fa48c00b0','8b370393-4d7d-4ae0-b193-1a984580ec61')
 and e.team_id=s.team_id and lower(regexp_replace(trim(e.related_player_name),'^#?[0-9]+[[:space:]]+',''))=lower(s.display_name)
 and e.related_player_id is distinct from s.profile_id;
