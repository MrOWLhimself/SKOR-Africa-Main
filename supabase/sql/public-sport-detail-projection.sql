-- Curated public read model. No participant contact details or administrative notes.
create or replace function public.sport_public_details_v1(p_competition_id text default null,p_tournament_id text default null)
returns jsonb language sql stable security definer set search_path='' as $body$
with visible as (
 select m.id,m.tournament_id,m.competition_id,m.sport,m.status,m.home_score,m.away_score,m.games_score_units,m.games_result_status,m.games_result_published_at,
 e.id engine_id,e.scoring_mode,e.category,e.gender,e.stage,e.round_number,e.bracket_order,e.next_event_id,e.next_slot,e.verification_status,
 ge.id game_event_id,ge.category game_category,ge.gender game_gender,ge.stage game_stage,ge.round_number game_round,ge.bracket_order game_order,ge.next_event_id game_next,ge.next_slot game_slot
 from public.matches m join public.tournaments t on t.id=m.tournament_id and t.is_public and lower(t.status) not in ('draft','cancelled')
 join public.competitions c on c.id=t.competition_id and c.is_public and lower(c.status) not in ('draft','cancelled')
 left join public.sport_engine_events e on e.match_id=m.id and exists(select 1 from public.sport_engine_bindings b where b.id=e.binding_id and b.status='active' and (b.tournament_id=t.id or (b.context_type='competition' and b.competition_id=c.id)))
 left join public.game_events ge on ge.source_match_id=m.id and exists(select 1 from public.game_sports gs join public.multi_sport_games g on g.id=gs.game_id and g.is_public where gs.id=ge.sport_id and gs.tournament_id=t.id and gs.status not in ('draft','cancelled'))
 where m.is_public and lower(coalesce(m.status,'')) not in ('cancelled','canceled')
 and (p_competition_id is not null or p_tournament_id is not null)
 and (p_competition_id is null or c.id=p_competition_id)
 and (p_tournament_id is null or t.id=p_tournament_id)
 order by m.match_date,m.id limit 2000
), safe as (
 select v.*,lower(coalesce(v.verification_status,v.games_result_status,'')) result_state,
 (lower(v.status) in ('live','in progress','in_progress','ongoing') or lower(coalesce(v.verification_status,v.games_result_status,'')) in ('submitted','verified','official') or (v.games_result_status is null and v.verification_status is null and lower(v.status) in ('completed','finished','ended'))) show_scores
 from visible v
)
select coalesce(jsonb_agg(jsonb_build_object(
 'match_id',v.id,'tournament_id',v.tournament_id,'sport',v.sport,'scoring_mode',v.scoring_mode,
 'category',coalesce(v.category,v.game_category),'gender',coalesce(v.gender,v.game_gender),'stage',coalesce(v.stage,v.game_stage),
 'round_number',coalesce(v.round_number,v.game_round),'bracket_order',coalesce(v.bracket_order,v.game_order),
 'next_match_id',(select n.id from visible n where n.tournament_id=v.tournament_id and (n.engine_id=v.next_event_id or n.game_event_id=v.game_next) limit 1),
 'next_slot',coalesce(v.next_slot,v.game_slot),'result_status',case when v.result_state='official' and v.games_result_published_at is null then 'verified' else nullif(v.result_state,'') end,
 'units',case when not v.show_scores then '[]'::jsonb else coalesce(
 (select jsonb_agg(jsonb_build_object('unit_number',u.unit_number,'unit_type',u.unit_type,'home_score',u.home_score,'away_score',u.away_score) order by u.unit_number) from public.sport_engine_event_units u where u.event_id=v.engine_id),
 (select jsonb_agg(jsonb_build_object('unit_number',coalesce(u->'unit_number',u->'number'),'unit_type',coalesce(u->'unit_type',u->'type'),'home_score',coalesce(u->'home_score',u->'home'),'away_score',coalesce(u->'away_score',u->'away')) order by ord) from jsonb_array_elements(case when jsonb_typeof(v.games_score_units)='array' then v.games_score_units else '[]'::jsonb end) with ordinality x(u,ord)), '[]'::jsonb) end
)),'[]'::jsonb) from safe v;
$body$;
revoke all on function public.sport_public_details_v1(text,text) from public;
grant execute on function public.sport_public_details_v1(text,text) to anon,authenticated,service_role;
