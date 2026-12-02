create function public.waug_leaderboard_v1(p_sport uuid,p_metric text default 'appearances',p_offset integer default 0) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare expression text;rows jsonb;begin
 if not exists(select 1 from public.game_sports s join public.multi_sport_games g on g.id=s.game_id where s.id=p_sport and private.is_waug_game(s.game_id) and g.is_public and s.status not in('draft','cancelled')) then return jsonb_build_object('rows','[]'::jsonb);end if;
 expression:=case p_metric when 'appearances' then 'count(*) filter(where r.appearance_confirmed)' when 'confirmed_minutes' then 'sum(r.minutes_played)' when 'goals' then 'sum(r.goals)' when 'assists' then 'sum(r.assists)' when 'yellow_cards' then 'sum(r.yellow_cards)' when 'red_cards' then 'sum(r.red_cards)' when 'points' then 'sum(r.points)' when 'rebounds' then 'sum(r.rebounds)' when 'kills' then 'sum(r.kills)' when 'aces' then 'sum(r.aces)' when 'blocks' then 'sum(r.blocks)' else null end;
 if expression is null then raise exception 'Unsupported statistic';end if;
 execute 'select coalesce(jsonb_agg(to_jsonb(q)),''[]'') from(select r.athlete_id,a.full_name,i.name institution_name,'||expression||' metric from private.waug_athlete_event_statistics r join public.game_athletes a on a.id=r.athlete_id and a.registration_status=''approved'' join public.game_institutions i on i.id=a.institution_id where r.sport_id=$1 group by r.athlete_id,a.full_name,i.name having ('||expression||')>0 order by metric desc,a.full_name,r.athlete_id limit 50 offset $2)q' into rows using p_sport,greatest(0,least(coalesce(p_offset,0),100000));
 return jsonb_build_object('rows',rows,'metric',p_metric);
end$$;
revoke all on function public.waug_leaderboard_v1(uuid,text,integer) from public,anon,authenticated;
grant execute on function public.waug_leaderboard_v1(uuid,text,integer) to anon,authenticated;

CREATE OR REPLACE FUNCTION public.waug_draw_v1(p_sport uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 select jsonb_build_object('rows',coalesce((select jsonb_agg(to_jsonb(q)) from(select e.id,e.title,e.stage,e.category,e.event_date,e.start_time,e.status,e.verification_status,e.published_at,e.home_name,e.away_name,e.home_score,e.away_score,e.next_event_id,e.next_slot,e.winner_institution_id,e.winner_athlete_id,e.source_match_id from private.waug_public_events e where e.sport_id=p_sport and (e.next_event_id is not null or exists(select 1 from private.waug_public_events source where source.next_event_id=e.id)) order by e.event_date,e.start_time,e.id limit 500)q),'[]'),
 'qualifiers',coalesce((select jsonb_agg(to_jsonb(q)) from(select ep.event_id,ep.qualified_from_event_id,a.id athlete_id,a.full_name,i.name institution_name from public.game_event_participants ep join public.game_events e on e.id=ep.qualified_from_event_id and e.verification_status='official' and e.published_at is not null join private.waug_public_events visible on visible.id=e.id join public.game_athletes a on a.id=ep.athlete_id join public.game_institutions i on i.id=a.institution_id where e.sport_id=p_sport order by a.full_name,ep.id limit 500)q),'[]'));
$function$;
create or replace view private.waug_athlete_event_statistics with(security_invoker=true) as  SELECT e.game_id,
    e.sport_id,
    e.id AS event_id,
    l.waug_athlete_id AS athlete_id,
    a.sport_person_id,
    l.team_id,
    a.institution_id,
    (EXISTS ( SELECT 1
           FROM match_events outgoing
          WHERE outgoing.match_id = m.id AND outgoing.waug_related_athlete_id = a.id AND outgoing.event_type = 'substitution'::text AND outgoing.status = 'approved'::text)) OR count(t.id) FILTER (WHERE t.event_type = ANY (ARRAY['appearance'::text, 'own_goal'::text, 'substitution'::text, 'goal'::text, 'penalty_goal'::text, 'one_point'::text, 'two_point'::text, 'three_point'::text, 'free_throw'::text, 'point'::text, 'kill'::text, 'ace'::text, 'block'::text, 'assist'::text, 'rebound'::text, 'steal'::text, 'dig'::text, 'goalkeeper_save'::text])) > 0 AS appearance_confirmed,
    max(t.event_value) FILTER (WHERE t.event_type = 'minutes_played'::text) AS minutes_played,
    count(t.id) FILTER (WHERE t.event_type = ANY (ARRAY['goal'::text, 'penalty_goal'::text])) AS goals,
    count(t.id) FILTER (WHERE t.event_type = 'assist'::text) AS assists,
    count(t.id) FILTER (WHERE t.event_type = 'yellow_card'::text) AS yellow_cards,
    count(t.id) FILTER (WHERE t.event_type = ANY (ARRAY['red_card'::text, 'second_yellow'::text])) AS red_cards,
    COALESCE(sum(t.event_value) FILTER (WHERE t.event_type = ANY (ARRAY['one_point'::text, 'two_point'::text, 'three_point'::text, 'free_throw'::text, 'point'::text])), 0::numeric) AS points,
    count(t.id) FILTER (WHERE t.event_type = 'rebound'::text) AS rebounds,
    count(t.id) FILTER (WHERE t.event_type = 'kill'::text) AS kills,
    count(t.id) FILTER (WHERE t.event_type = 'ace'::text) AS aces,
    count(t.id) FILTER (WHERE t.event_type = 'block'::text) AS blocks
   FROM game_events e
     JOIN matches m ON m.waug_event_id = e.id
     JOIN match_lineups l ON l.match_id = m.id
     JOIN game_athletes a ON a.id = l.waug_athlete_id
     LEFT JOIN match_events t ON t.match_id = m.id AND t.waug_athlete_id = a.id AND t.status = 'approved'::text
  WHERE private.is_waug_game(e.game_id) AND e.verification_status = 'official'::text AND e.published_at IS NOT NULL AND e.status = 'completed'::text
  GROUP BY e.game_id, e.sport_id, e.id, m.id, a.id, l.waug_athlete_id, a.sport_person_id, l.team_id, a.institution_id;
