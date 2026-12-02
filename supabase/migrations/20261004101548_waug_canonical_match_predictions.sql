CREATE OR REPLACE FUNCTION public.waug_save_match_prediction_v1(p_match text,p_home integer,p_away integer,p_extras jsonb DEFAULT '{}'::jsonb,p_confidence text DEFAULT 'normal',p_referral text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $$
DECLARE e public.game_events%rowtype; m public.matches%rowtype; p public.fan_predictions%rowtype; kickoff timestamptz;
BEGIN
IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Sign in to predict' USING ERRCODE='42501'; END IF;
SELECT ma.* INTO m FROM public.matches ma WHERE ma.id=p_match FOR UPDATE;
IF NOT FOUND THEN RAISE EXCEPTION 'Match not found'; END IF;
SELECT ev.* INTO e FROM public.game_events ev JOIN public.multi_sport_games g ON g.id=ev.game_id JOIN public.game_sports s ON s.id=ev.sport_id
WHERE ev.source_match_id::text=m.id AND ev.id::text=m.waug_event_id::text AND g.slug='waug-2026' AND g.is_public AND s.engine_type='football' AND s.status NOT IN ('draft','cancelled') FOR UPDATE OF ev;
IF NOT FOUND THEN RAISE EXCEPTION 'This match is not available for WAUG predictions'; END IF;
IF lower(coalesce(m.status,'')) NOT IN ('scheduled','upcoming') OR lower(coalesce(e.status,'')) NOT IN ('scheduled','upcoming') THEN RAISE EXCEPTION 'Predictions are closed'; END IF;
IF e.event_date IS NULL OR e.start_time IS NULL THEN RAISE EXCEPTION 'Kickoff must be confirmed before predictions open'; END IF;
kickoff:=(e.event_date + e.start_time::time) AT TIME ZONE 'Africa/Lagos';
IF kickoff<=now() THEN RAISE EXCEPTION 'Predictions closed at kickoff'; END IF;
IF p_home IS NULL OR p_away IS NULL OR p_home NOT BETWEEN 0 AND 99 OR p_away NOT BETWEEN 0 AND 99 THEN RAISE EXCEPTION 'Enter valid whole-number scores between 0 and 99'; END IF;
IF p_confidence NOT IN ('normal','high','max') OR p_confidence IS NULL OR p_extras IS NULL OR jsonb_typeof(p_extras)<>'object' OR octet_length(p_extras::text)>4000 OR length(coalesce(p_referral,''))>200 THEN RAISE EXCEPTION 'Invalid prediction options'; END IF;
IF EXISTS(SELECT 1 FROM public.fan_predictions WHERE match_id=m.id AND user_id=auth.uid()::text) THEN RAISE EXCEPTION 'You have already submitted a prediction for this match'; END IF;
INSERT INTO public.fan_predictions(user_id,match_id,tournament_id,predicted_home_score,predicted_away_score,predicted_outcome,extras,confidence_level,confidence_multiplier,combo_size,referral_token,points_awarded,is_settled,created_by)
VALUES(auth.uid()::text,m.id,m.tournament_id,p_home,p_away,CASE WHEN p_home>p_away THEN 'home' WHEN p_away>p_home THEN 'away' ELSE 'draw' END,p_extras,p_confidence,CASE p_confidence WHEN 'max' THEN 3 WHEN 'high' THEN 2 ELSE 1 END,(SELECT count(*) FROM jsonb_each(p_extras) x WHERE x.value<>'null'::jsonb AND x.value<>'""'::jsonb),p_referral,0,false,auth.uid()) RETURNING * INTO p;
RETURN to_jsonb(p);
END $$;
REVOKE ALL ON FUNCTION public.waug_save_match_prediction_v1(text,integer,integer,jsonb,text,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.waug_save_match_prediction_v1(text,integer,integer,jsonb,text,text) TO authenticated;
