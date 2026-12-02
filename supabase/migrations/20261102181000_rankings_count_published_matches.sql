-- Player rankings only counted ratings from formally verified matches. No match on the platform has been through
-- that sign-off (0 of 1,349 completed), so every ranking was empty. Count published results as well.
create or replace view public.competition_player_rating_summary as
with r as (
  select r.*, (v.verification_status in ('VERIFIED','PUBLISHED')
               or upper(coalesce(m.publication_status,'')) = 'PUBLISHED'
               or upper(coalesce(m.final_score_confirmation_status,'')) = 'PUBLISHED') counted
  from public.player_match_ratings r
  left join public.match_verifications v on v.match_id = r.match_id
  left join public.matches m on m.id = r.match_id
)
select r.tournament_id, max(r.competition_id) as competition_id, r.tournament_player_id, max(p.player_name) as player_name, max(p.team_id) as team_id,
  (count(*) filter (where r.eligible and r.counted))::integer as rated_appearances,
  (coalesce(sum(r.minutes_played) filter (where r.eligible and r.counted), 0::bigint))::integer as rated_minutes,
  round(avg(r.final_rating) filter (where r.eligible and r.counted), 2) as average_rating,
  max(r.final_rating) filter (where r.eligible and r.counted) as highest_rating,
  (count(distinct a.id) filter (where a.tournament_player_id = r.tournament_player_id and a.award_type = 'motm' and a.is_verified))::integer as motm_awards,
  max(r.rating_version) as rating_version
from r
left join public.player_match_records p on p.match_id = r.match_id and p.tournament_player_id = r.tournament_player_id
left join public.match_player_awards a on a.match_id = r.match_id and a.tournament_player_id = r.tournament_player_id
group by r.tournament_id, r.tournament_player_id;
