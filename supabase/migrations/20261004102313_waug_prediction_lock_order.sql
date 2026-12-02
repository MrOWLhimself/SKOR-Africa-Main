DO $$
DECLARE d text;
BEGIN
SELECT pg_get_functiondef('public.waug_save_match_prediction_v1(text,integer,integer,jsonb,text,text)'::regprocedure) INTO d;
IF strpos(d,'WHERE ma.id=p_match FOR UPDATE;')=0 THEN RAISE EXCEPTION 'Prediction lock predicate missing'; END IF;
d:=replace(d,'WHERE ma.id=p_match FOR UPDATE;','WHERE ma.id=p_match;');
d:=replace(d,'IF lower(coalesce(m.status,','SELECT ma.* INTO STRICT m FROM public.matches ma WHERE ma.id=p_match AND ma.waug_event_id::text=e.id::text FOR UPDATE;
IF lower(coalesce(m.status,');
d:=replace(d,'IF kickoff<=now()','IF kickoff<=clock_timestamp()');
EXECUTE d;
END $$;
