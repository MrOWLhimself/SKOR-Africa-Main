CREATE OR REPLACE FUNCTION private.waug_score_match_predictions()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $$
DECLARE confirmed boolean; outcome text;
BEGIN
IF NOT private.is_waug_game(new.game_id) OR new.source_match_id IS NULL OR NOT EXISTS(SELECT 1 FROM public.game_sports WHERE id=new.sport_id AND engine_type='football') THEN RETURN new; END IF;
confirmed:=new.status='completed' AND new.verification_status='official' AND new.published_at IS NOT NULL AND new.home_score IS NOT NULL AND new.away_score IS NOT NULL;
outcome:=CASE WHEN new.home_score>new.away_score THEN 'home' WHEN new.away_score>new.home_score THEN 'away' ELSE 'draw' END;
-- Use the existing Games 7/3 score rule. Score picks concern regulation scores, not shootout goals.
UPDATE public.fan_predictions p SET
is_settled=confirmed,
actual_outcome=CASE WHEN confirmed THEN outcome ELSE NULL END,
points_awarded=CASE WHEN NOT confirmed THEN 0 WHEN p.predicted_home_score=new.home_score AND p.predicted_away_score=new.away_score THEN 7 WHEN p.predicted_outcome=outcome THEN 3 ELSE 0 END
WHERE p.match_id=new.source_match_id::text
AND (p.is_settled IS DISTINCT FROM confirmed OR p.actual_outcome IS DISTINCT FROM CASE WHEN confirmed THEN outcome ELSE NULL END OR p.points_awarded IS DISTINCT FROM CASE WHEN NOT confirmed THEN 0 WHEN p.predicted_home_score=new.home_score AND p.predicted_away_score=new.away_score THEN 7 WHEN p.predicted_outcome=outcome THEN 3 ELSE 0 END);
RETURN new;
END $$;
REVOKE ALL ON FUNCTION private.waug_score_match_predictions() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER waug_score_match_predictions AFTER UPDATE OF status,home_score,away_score,verification_status,published_at ON public.game_events FOR EACH ROW EXECUTE FUNCTION private.waug_score_match_predictions();
