-- Public season projections keep Match Center results and events as the source.
create or replace view public.season_match_player_statistics with (security_invoker=true) as
with eligible as (
  select e.*, m.season_id as match_season_id, m.competition_id as match_competition_id,
    m.tournament_id as match_tournament_id,
    lower(regexp_replace(regexp_replace(trim(coalesce(e.player_name,'')), '^#?[0-9]+[[:space:]]+', ''), '[[:space:]]+', ' ', 'g')) as clean_name
  from public.match_events e join public.matches m on m.id=e.match_id
  where lower(coalesce(e.status,'approved')) in ('approved','confirmed','published')
    and lower(m.status) in ('completed','finished','ended','full_time','full time','ft')
    and m.season_id is not null and e.team_id is not null
), events as (
  select coalesce(match_season_id,season_id) season_id, coalesce(match_competition_id,competition_id) competition_id,
    coalesce(match_tournament_id,tournament_id) tournament_id,team_id,
    coalesce(nullif(profile_id,''),nullif(player_id,''),'name:'||team_id||':'||clean_name) player_id,
    max(regexp_replace(trim(player_name), '^#?[0-9]+[[:space:]]+', '')) player_name,
    count(*) filter(where lower(event_type) in ('goal','penalty_goal')) goals,
    count(*) filter(where lower(event_type)='assist') assists,
    count(*) filter(where lower(event_type) in ('yellow_card','yellow')) yellow_cards,
    count(*) filter(where lower(event_type) in ('red_card','red')) red_cards,
    count(*) filter(where lower(event_type)='substitution') substitutions_in
  from eligible where clean_name<>'' group by 1,2,3,4,5
), appearances as (
  select m.season_id,m.competition_id,m.tournament_id,l.team_id,
    coalesce(nullif(l.player_id,''),'name:'||l.team_id||':'||lower(regexp_replace(trim(l.display_name),'[[:space:]]+',' ','g'))) player_id,
    count(distinct m.id) appearances
  from public.match_lineup_players l join public.matches m on m.id=l.match_id
  where lower(m.status) in ('completed','finished','ended','full_time','full time','ft')
    and m.season_id is not null and (l.is_starting or l.subbed_in_minute is not null)
  group by 1,2,3,4,5
)
select coalesce(e.season_id,a.season_id) season_id,coalesce(e.competition_id,a.competition_id) competition_id,
  coalesce(e.tournament_id,a.tournament_id) tournament_id,coalesce(e.team_id,a.team_id) team_id,
  coalesce(e.player_id,a.player_id) player_id,coalesce(e.player_name,'Player') player_name,
  coalesce(e.goals,0) goals,coalesce(e.assists,0) assists,coalesce(a.appearances,0) appearances,
  coalesce(e.yellow_cards,0) yellow_cards,coalesce(e.red_cards,0) red_cards,
  coalesce(e.substitutions_in,0) substitutions_in
from events e full join appearances a using(season_id,competition_id,tournament_id,team_id,player_id);

create or replace view public.season_match_standings with (security_invoker=true) as
with sides as (
 select m.season_id,m.competition_id,m.tournament_id,coalesce(m.group_name,'') group_name,m.home_team_id team_id,m.home_team_name team_name,
   m.home_score gf,m.away_score ga from public.matches m where lower(m.status) in ('completed','finished','ended','full_time','full time','ft') and m.season_id is not null and m.home_team_id is not null and m.away_team_id is not null
 union all
 select m.season_id,m.competition_id,m.tournament_id,coalesce(m.group_name,''),m.away_team_id,m.away_team_name,m.away_score,m.home_score
 from public.matches m where lower(m.status) in ('completed','finished','ended','full_time','full time','ft') and m.season_id is not null and m.home_team_id is not null and m.away_team_id is not null
)
select season_id,competition_id,tournament_id,group_name,team_id,max(team_name) team_name,
 count(*)::int played,count(*) filter(where gf>ga)::int won,count(*) filter(where gf=ga)::int drawn,
 count(*) filter(where gf<ga)::int lost,sum(gf)::int goals_for,sum(ga)::int goals_against,
 sum(gf-ga)::int goal_difference,sum(case when gf>ga then 3 when gf=ga then 1 else 0 end)::int points
from sides group by season_id,competition_id,tournament_id,group_name,team_id;

grant select on public.season_match_player_statistics, public.season_match_standings to anon,authenticated;

-- A recalculation may update this identity, but cannot insert another copy.
create unique index if not exists standings_season_group_team_identity_uq on public.standings
 (competition_id,season_id,coalesce(group_name,''),team_id)
 where competition_id='1xcup-competition' and season_id='1xcup-2026' and team_id is not null;
