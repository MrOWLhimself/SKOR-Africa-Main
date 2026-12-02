BEGIN;
SELECT set_config('request.jwt.claim.sub','2593fc42-5ce1-47fa-a32f-4a1b588d8f5b',true);
DO $$DECLARE b sport_engine_bindings%rowtype;eid uuid;entry record;pick jsonb;prediction jsonb;actual jsonb;idx int;BEGIN
 FOR entry IN SELECT * FROM (VALUES('basketball','winner'),('volleyball','set_score'),('athletics','podium'),('athletics','qualifiers'))v(sport,format) LOOP
  SELECT sb.* INTO b FROM sport_engine_bindings sb JOIN platform_sports s ON s.id=sb.platform_sport_id JOIN multi_sport_games g ON g.id=sb.game_id WHERE s.slug=entry.sport AND g.is_public AND sb.status='active' AND sb.game_id<>'f513c7ca-2a9a-40cb-b73d-93b3948d1903' ORDER BY sb.id LIMIT 1;
  IF b.id IS NULL THEN RAISE EXCEPTION 'No public binding for test %',entry.sport;END IF;
  INSERT INTO sport_engine_events(binding_id,platform_sport_id,rule_profile_id,title,event_date,start_time,home_participant_id,away_participant_id,home_name,away_name,best_of,medal_mode,status,verification_status)
  VALUES(b.id,b.platform_sport_id,b.rule_profile_id,'CONTROLLED PREDICTION TEST',current_date+10,'12:00',CASE WHEN entry.format IN ('winner','set_score','innings_score')THEN 'a' END,CASE WHEN entry.format IN ('winner','set_score','innings_score')THEN 'b' END,CASE WHEN entry.format IN ('winner','set_score','innings_score')THEN 'Test A' END,CASE WHEN entry.format IN ('winner','set_score','innings_score')THEN 'Test B' END,CASE WHEN entry.format='set_score' THEN 5 ELSE 1 END,CASE WHEN entry.format='podium' THEN 'individual' ELSE 'none' END,'scheduled','draft') RETURNING id INTO eid;
  IF entry.format IN ('podium','qualifiers')THEN FOR idx IN 1..4 LOOP INSERT INTO sport_engine_performances(binding_id,event_id,participant_id,participant_name,status_code)VALUES(b.id,eid,chr(96+idx),'Test '||chr(64+idx),'OK');END LOOP;END IF;
  IF entry.format='qualifiers' THEN PERFORM public.configure_sport_predictions_v1('native_event',eid::text,'{"qualifier_count":2}');END IF;
  IF entry.format='innings_score' THEN PERFORM public.configure_sport_predictions_v1('native_event',eid::text,'{"innings_number":1}');END IF;
  pick:=CASE entry.format WHEN 'winner' THEN '{"winner":"participant:a"}' WHEN 'set_score' THEN '{"home":3,"away":1}' WHEN 'podium' THEN '{"participants":["participant:a","participant:b","participant:c"]}' WHEN 'qualifiers' THEN '{"participants":["participant:b","participant:a"]}' ELSE '{"participant":"participant:a","runs":152,"wickets":8}' END;
  prediction:=public.save_sport_prediction_v1('native_event',eid::text,entry.format,pick);
  UPDATE sport_engine_performances SET rank=ascii(participant_id)-96,qualified=participant_id IN ('a','b'),verified_at=now(),verified_by=auth.uid() WHERE event_id=eid;
  UPDATE sport_engine_events SET status='completed',verification_status='verified',verified_at=now(),verified_by=auth.uid(),winner_participant_id='a',home_score=3,away_score=1,score_detail='{"innings":[{"number":1,"participant_id":"a","runs":152,"wickets":8}]}' WHERE id=eid;
  SELECT to_jsonb(p) INTO actual FROM fan_predictions p WHERE id=prediction->>'id';
  IF actual->>'pick_state'<>'scored' OR (actual->>'points_awarded')::int<>(CASE WHEN entry.format='winner' THEN 3 ELSE 7 END) THEN RAISE EXCEPTION 'Workflow failed for %: %',entry.format,actual;END IF;
 END LOOP;
END $$;
ROLLBACK;
