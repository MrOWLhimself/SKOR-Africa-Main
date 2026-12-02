BEGIN;
DO $$ DECLARE t jsonb:='{"status":"completed","published_result":true,"winner":"a","home_score":3,"away_score":1,"performances":[{"id":"a","position":1,"qualified":true,"status":"OK"},{"id":"b","position":2,"qualified":true,"status":"OK"},{"id":"c","position":3,"qualified":false,"status":"OK"}],"detail":{"innings":[{"number":1,"participant_id":"a","runs":152,"wickets":8}]}}';v jsonb;
BEGIN
 v:=private.evaluate_sport_prediction(t,'winner','{"winner":"a"}','{}');IF v->>'points'<>'3' THEN RAISE EXCEPTION 'winner';END IF;
 v:=private.evaluate_sport_prediction(t,'exact_score','{"home":3,"away":1}','{}');IF v->>'points'<>'7' THEN RAISE EXCEPTION 'exact';END IF;
 v:=private.evaluate_sport_prediction(t,'set_score','{"home":3,"away":1}','{"best_of":5}');IF v->>'points'<>'7' THEN RAISE EXCEPTION 'sets';END IF;
 v:=private.evaluate_sport_prediction(t,'podium','{"participants":["a","b","c"]}','{}');IF v->>'points'<>'7' THEN RAISE EXCEPTION 'podium';END IF;
 v:=private.evaluate_sport_prediction(t,'podium','{"participants":["b","a","c"]}','{}');IF v->>'points'<>'1' THEN RAISE EXCEPTION 'partial podium';END IF;
 v:=private.evaluate_sport_prediction(t,'qualifiers','{"participants":["b","a"]}','{"qualifier_count":2}');IF v->>'points'<>'7' THEN RAISE EXCEPTION 'qualification';END IF;
 v:=private.evaluate_sport_prediction(t,'innings_score','{"participant":"a","runs":152,"wickets":8}','{"innings_number":1}');IF v->>'points'<>'7' THEN RAISE EXCEPTION 'innings';END IF;
 v:=private.evaluate_sport_prediction(t||'{"published_result":false}','winner','{"winner":"a"}','{}');IF v->>'state'<>'pending' OR v->>'points'<>'0' THEN RAISE EXCEPTION 'provisional';END IF;
 v:=private.evaluate_sport_prediction(t||'{"status":"cancelled"}','winner','{"winner":"a"}','{}');IF v->>'state'<>'void' THEN RAISE EXCEPTION 'cancelled';END IF;
 v:=private.evaluate_sport_prediction(t||'{"performances":[]}','podium','{"participants":["a","b","c"]}','{}');IF v->>'state'<>'pending' THEN RAISE EXCEPTION 'missing result';END IF;
 v:=private.evaluate_sport_prediction(t||'{"detail":{}}','innings_score','{"participant":"a","runs":152,"wickets":8}','{"innings_number":1}');IF v->>'state'<>'pending' THEN RAISE EXCEPTION 'missing innings';END IF;
 IF has_function_privilege('anon','public.save_sport_prediction_v1(text,text,text,jsonb)','execute') OR has_function_privilege('anon','public.my_sport_predictions_v1()','execute') OR has_function_privilege('anon','public.configure_sport_predictions_v1(text,text,jsonb)','execute') THEN RAISE EXCEPTION 'anonymous write permission'; END IF;
 IF has_table_privilege('authenticated','public.sport_prediction_settings','UPDATE') THEN RAISE EXCEPTION 'unscoped rule write'; END IF;
 IF has_function_privilege('authenticated','private.refresh_sport_predictions(text,text)','execute') THEN RAISE EXCEPTION 'public scoring access';END IF;
END $$;
ROLLBACK;
