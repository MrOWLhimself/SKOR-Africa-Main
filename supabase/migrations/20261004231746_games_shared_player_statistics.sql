CREATE OR REPLACE VIEW private.waug_legacy_athlete_event_statistics WITH (security_invoker=true) AS  SELECT e.game_id,
    e.sport_id,
    e.id AS event_id,
    l.waug_athlete_id AS athlete_id,
    a.sport_person_id,
    l.team_id,
    a.institution_id,
    (EXISTS ( SELECT 1
           FROM match_events outgoing
          WHERE outgoing.match_id = m.id AND outgoing.waug_related_athlete_id = a.id AND outgoing.event_type = 'substitution'::text AND outgoing.status = 'approved'::text)) OR count(t.id) FILTER (WHERE t.event_type = ANY (ARRAY['appearance'::text, 'own_goal'::text, 'substitution'::text, 'goal'::text, 'penalty_goal'::text, 'one_point'::text, 'two_point'::text, 'three_point'::text, 'free_throw'::text, 'point'::text, 'kill'::text, 'ace'::text, 'block'::text, 'assist'::text, 'rebound'::text, 'steal'::text, 'dig'::text, 'goalkeeper_save'::text])) > 0 OR COALESCE(max(t.event_value) FILTER (WHERE t.event_type = 'minutes_played'::text), 0::numeric) > 0::numeric AS appearance_confirmed,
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
CREATE OR REPLACE VIEW private.waug_athlete_event_statistics WITH (security_invoker=true) AS
WITH shared AS (
 SELECT e.game_id,e.sport_id,e.id event_id,a.id athlete_id,a.sport_person_id,r.team_id,a.institution_id,
 r.appearance_confirmed,CASE WHEN r.evidence_source='match_event' THEN NULL::numeric ELSE r.minutes_played::numeric END minutes_played,r.goals::bigint goals,r.assists::bigint assists,
 r.yellow_cards::bigint yellow_cards,r.red_cards::bigint red_cards,
 0::numeric points,0::bigint rebounds,0::bigint kills,0::bigint aces,r.blocks::bigint blocks
 FROM public.game_events e JOIN public.matches m ON m.waug_event_id=e.id
 JOIN public.player_match_records r ON r.match_id=m.id
 JOIN public.tournament_players tp ON tp.id=r.tournament_player_id
 JOIN public.game_athletes a ON a.game_id=e.game_id AND a.sport_person_id=tp.sport_person_id
 WHERE private.is_waug_game(e.game_id) AND lower(m.sport)='football'
 AND e.verification_status='official' AND e.published_at IS NOT NULL AND e.status='completed'
)
SELECT * FROM shared
UNION ALL SELECT l.* FROM private.waug_legacy_athlete_event_statistics l
WHERE NOT EXISTS (SELECT 1 FROM shared s WHERE s.event_id=l.event_id AND s.athlete_id=l.athlete_id);
REVOKE ALL ON private.waug_legacy_athlete_event_statistics,private.waug_athlete_event_statistics FROM PUBLIC,anon,authenticated;
