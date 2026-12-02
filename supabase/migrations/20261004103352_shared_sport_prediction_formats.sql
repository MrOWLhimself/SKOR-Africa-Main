-- One prediction store, extended for canonical Games and native sport events.
ALTER TABLE public.fan_predictions ALTER COLUMN match_id DROP NOT NULL;
ALTER TABLE public.fan_predictions
 ADD COLUMN IF NOT EXISTS source_kind text,
 ADD COLUMN IF NOT EXISTS source_id text,
 ADD COLUMN IF NOT EXISTS pick_format text,
 ADD COLUMN IF NOT EXISTS pick_payload jsonb,
 ADD COLUMN IF NOT EXISTS pick_state text,
 ADD COLUMN IF NOT EXISTS actual_payload jsonb,
 ADD COLUMN IF NOT EXISTS scored_at timestamptz,
 ADD COLUMN IF NOT EXISTS game_event_id uuid REFERENCES public.game_events(id),
 ADD COLUMN IF NOT EXISTS native_event_id uuid REFERENCES public.sport_engine_events(id);
ALTER TABLE public.fan_predictions ADD CONSTRAINT sport_prediction_target CHECK(match_id IS NOT NULL OR (pick_format IS NOT NULL AND source_id IS NOT NULL AND ((source_kind='game_event' AND game_event_id IS NOT NULL) OR (source_kind='native_event' AND native_event_id IS NOT NULL))));
ALTER TABLE public.fan_predictions ADD CONSTRAINT sport_prediction_shape CHECK(pick_format IS NULL OR (source_kind IS NOT NULL AND pick_payload IS NOT NULL AND pick_state IS NOT NULL AND source_kind IN ('match','game_event','native_event') AND source_id IS NOT NULL AND pick_format IN ('winner','exact_score','set_score','podium','qualifiers','innings_score') AND jsonb_typeof(pick_payload)='object' AND pick_state IN ('pending','scored','void')));
CREATE UNIQUE INDEX sport_prediction_user_target ON public.fan_predictions(user_id,source_kind,source_id) WHERE pick_format IS NOT NULL;
CREATE UNIQUE INDEX sport_prediction_user_game_event ON public.fan_predictions(user_id,game_event_id) WHERE pick_format IS NOT NULL;
CREATE UNIQUE INDEX sport_prediction_user_native_event ON public.fan_predictions(user_id,native_event_id) WHERE pick_format IS NOT NULL;
CREATE INDEX sport_prediction_event_lookup ON public.fan_predictions(source_kind,source_id) WHERE pick_format IS NOT NULL;

CREATE TABLE public.sport_prediction_settings(
 source_kind text NOT NULL CHECK(source_kind IN ('match','game_event','native_event')),
 source_id text NOT NULL,
 enabled boolean NOT NULL DEFAULT true,
 formats text[],
 best_of integer CHECK(best_of BETWEEN 1 AND 15 AND mod(best_of,2)=1),
 qualifier_count integer CHECK(qualifier_count BETWEEN 1 AND 100),
 game_title text CHECK(length(game_title)<=100),
 innings_number integer CHECK(innings_number BETWEEN 1 AND 4),
 timezone text,
 updated_by uuid REFERENCES auth.users(id),
 updated_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(source_kind,source_id)
);
ALTER TABLE public.sport_prediction_settings ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.sport_prediction_settings FROM anon,authenticated;
CREATE TABLE private.sport_prediction_score_audit(
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 prediction_id text NOT NULL REFERENCES public.fan_predictions(id),
 source_kind text NOT NULL,source_id text NOT NULL,
 before_value jsonb NOT NULL,after_value jsonb NOT NULL,
 actor_id uuid,created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE private.sport_prediction_score_audit ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.sport_prediction_score_audit FROM PUBLIC,anon,authenticated;

CREATE OR REPLACE FUNCTION private.sport_prediction_target(k text,ident text)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=''
AS $$
DECLARE m public.matches%rowtype; e public.game_events%rowtype; n public.sport_engine_events%rowtype;
 b public.sport_engine_bindings%rowtype; g public.multi_sport_games%rowtype; s public.game_sports%rowtype;
 t public.tournaments%rowtype; cfg public.sport_prediction_settings%rowtype;
 sport text; title text; date_value date; time_value text; status_value text; tz text;
 hs numeric; aws numeric; hi text; ai text; hn text; an text; winner text; published boolean:=false;
 participants jsonb:='[]'; performance jsonb:='[]'; detail jsonb:='{}'; rules jsonb:='{}'; sets integer; quota integer;
 game_slug text; mid text; gid uuid; nid uuid; is_medal boolean:=false; source_k text:=k; source_ident text:=ident; sid text; managing boolean:=false;
BEGIN
 IF length(coalesce(ident,''))>150 OR k NOT IN ('match','game_event','native_event') THEN RETURN NULL; END IF;
 IF k='match' THEN
  SELECT * INTO m FROM public.matches WHERE id=ident;
  IF NOT FOUND THEN RETURN NULL; END IF;
  IF m.waug_event_id IS NOT NULL THEN RETURN private.sport_prediction_target('game_event',m.waug_event_id::text); END IF;
  SELECT * INTO n FROM public.sport_engine_events WHERE match_id=m.id AND mirror_game_event_id IS NULL LIMIT 1;
  IF FOUND THEN RETURN private.sport_prediction_target('native_event',n.id::text); END IF;
  SELECT * INTO t FROM public.tournaments WHERE id=m.tournament_id;
  IF NOT coalesce(m.is_public,false) OR (t.id IS NOT NULL AND NOT coalesce(t.is_public,false)) THEN RETURN NULL; END IF;
  sport:=lower(replace(coalesce(nullif(m.sport,''),nullif(t.sport,''),'football'),' ','-'));
  title:=concat_ws(' vs ',m.home_team_name,m.away_team_name); date_value:=m.match_date;time_value:=m.match_time;status_value:=lower(m.status);tz:=coalesce(nullif(to_jsonb(t)->>'timezone',''),'Africa/Lagos');
  hs:=m.home_score;aws:=m.away_score;hi:='team:'||m.home_team_id;ai:='team:'||m.away_team_id;hn:=m.home_team_name;an:=m.away_team_name;mid:=m.id;
  published:=lower(coalesce(m.final_score_confirmation_status,'')) IN ('verified','confirmed','official') OR coalesce(m.official_verified_lock,false);
  detail:=coalesce(to_jsonb(m)->'score_detail','{}');
  managing:=auth.uid() IS NOT NULL AND (t.created_by=auth.uid() OR EXISTS(SELECT 1 FROM public.app_users WHERE id=auth.uid()::text AND lower(role) IN ('admin','super_admin','master_admin')));
 ELSIF k='game_event' THEN
  IF ident !~ '^[a-fA-F0-9-]{36}$' THEN RETURN NULL; END IF;
  SELECT * INTO e FROM public.game_events WHERE id=ident::uuid;
  IF NOT FOUND THEN RETURN NULL; END IF;
  SELECT * INTO g FROM public.multi_sport_games WHERE id=e.game_id;
  SELECT * INTO s FROM public.game_sports WHERE id=e.sport_id;
  IF NOT coalesce(g.is_public,false) OR s.status IN ('draft','cancelled') THEN RETURN NULL; END IF;
  sport:=lower(replace(coalesce(nullif(s.slug,''),s.name),' ','-')); title:=e.title;date_value:=e.event_date;time_value:=e.start_time;status_value:=lower(e.status);tz:=coalesce(nullif(g.timezone,''),'Africa/Lagos');game_slug:=g.slug;mid:=e.source_match_id;gid:=e.id;
  hs:=e.home_score;aws:=e.away_score;hn:=e.home_name;an:=e.away_name;detail:=coalesce(e.score_detail,'{}');rules:=coalesce(s.rules,'{}');sets:=e.best_of;quota:=e.qualification_places;is_medal:=e.is_medal_event;
  hi:=CASE WHEN e.home_athlete_id IS NOT NULL THEN 'athlete:'||e.home_athlete_id ELSE 'institution:'||e.home_institution_id END;
  ai:=CASE WHEN e.away_athlete_id IS NOT NULL THEN 'athlete:'||e.away_athlete_id ELSE 'institution:'||e.away_institution_id END;
  winner:=CASE WHEN e.winner_athlete_id IS NOT NULL THEN 'athlete:'||e.winner_athlete_id WHEN e.winner_institution_id IS NOT NULL THEN 'institution:'||e.winner_institution_id END;
  SELECT coalesce(jsonb_agg(to_jsonb(p) ORDER BY p.name,p.id),'[]') INTO participants FROM(
   SELECT DISTINCT CASE WHEN ep.athlete_id IS NOT NULL THEN 'athlete:'||a.id ELSE 'institution:'||i.id END id,CASE WHEN ep.athlete_id IS NOT NULL THEN a.full_name ELSE i.name END name
   FROM public.game_event_participants ep JOIN public.game_institutions i ON i.id=ep.institution_id
   LEFT JOIN public.game_athletes a ON a.id=ep.athlete_id
   WHERE ep.event_id=e.id AND i.status NOT IN ('draft','rejected') AND (ep.athlete_id IS NULL OR a.registration_status='approved')
  )p;
  SELECT coalesce(jsonb_agg(jsonb_build_object('id',CASE WHEN p->>'athlete_id' IS NOT NULL THEN 'athlete:'||(p->>'athlete_id') ELSE 'institution:'||(p->>'institution_id') END,'position',nullif(p->>'position','')::int,'qualified',p->'qualified','status',coalesce(p->>'status_code','OK'))),'[]') INTO performance FROM jsonb_array_elements(coalesce(detail->'performances','[]')) p;
  published:=CASE WHEN g.slug='waug-2026' THEN e.verification_status='official' AND e.published_at IS NOT NULL ELSE e.verification_status IN ('verified','official','confirmed') AND (e.verified_at IS NOT NULL OR e.published_at IS NOT NULL) END;
  IF sport='football' AND mid IS NOT NULL THEN source_k:='match';source_ident:=mid; END IF;
  managing:=auth.uid() IS NOT NULL AND (private.can_manage_game(g.id) OR (g.slug='waug-2026' AND private.waug_can(g.id,'operate',s.id)));
 ELSIF k='native_event' THEN
  IF ident !~ '^[a-fA-F0-9-]{36}$' THEN RETURN NULL; END IF;
  SELECT * INTO n FROM public.sport_engine_events WHERE id=ident::uuid;
  IF NOT FOUND THEN RETURN NULL; END IF;
  IF n.mirror_game_event_id IS NOT NULL THEN RETURN private.sport_prediction_target('game_event',n.mirror_game_event_id::text); END IF;
  SELECT * INTO b FROM public.sport_engine_bindings WHERE id=n.binding_id AND status='active';
  IF NOT FOUND THEN RETURN NULL; END IF;
  IF b.game_id IS NOT NULL THEN
   SELECT * INTO g FROM public.multi_sport_games WHERE id=b.game_id;
   IF NOT coalesce(g.is_public,false) THEN RETURN NULL; END IF;
   game_slug:=g.slug;tz:=coalesce(nullif(g.timezone,''),'Africa/Lagos');
  ELSIF b.tournament_id IS NOT NULL THEN
   SELECT * INTO t FROM public.tournaments WHERE id=b.tournament_id;
   IF NOT coalesce(t.is_public,false) THEN RETURN NULL; END IF;
   tz:=coalesce(nullif(to_jsonb(t)->>'timezone',''),'Africa/Lagos');
  ELSIF b.competition_id IS NOT NULL THEN
   IF NOT EXISTS(SELECT 1 FROM public.competitions c WHERE id=b.competition_id AND is_public) THEN RETURN NULL; END IF;
   tz:='Africa/Lagos';
  ELSE RETURN NULL; END IF;
  SELECT slug INTO sport FROM public.platform_sports WHERE id=n.platform_sport_id;
  title:=n.title;date_value:=n.event_date;time_value:=n.start_time;status_value:=lower(n.status);hs:=n.home_score;aws:=n.away_score;hi:='participant:'||n.home_participant_id;ai:='participant:'||n.away_participant_id;hn:=n.home_name;an:=n.away_name;winner:='participant:'||n.winner_participant_id;detail:=coalesce(n.score_detail,'{}');sets:=n.best_of;nid:=n.id;mid:=n.match_id;is_medal:=n.medal_mode<>'none';
  SELECT coalesce(r.rules,'{}') INTO rules FROM public.sport_rule_profiles r WHERE r.id=coalesce(n.rule_profile_id,b.rule_profile_id);
  quota:=CASE WHEN rules->>'qualification_slots' ~ '^[0-9]{1,3}$' THEN (rules->>'qualification_slots')::int END;
  SELECT coalesce(jsonb_agg(to_jsonb(p) ORDER BY p.name,p.id),'[]') INTO participants FROM(SELECT DISTINCT 'participant:'||participant_id id,participant_name name FROM public.sport_engine_performances WHERE event_id=n.id AND participant_id IS NOT NULL AND participant_name IS NOT NULL)p;
  SELECT coalesce(jsonb_agg(jsonb_build_object('id','participant:'||p.participant_id,'position',p.rank,'qualified',p.qualified,'status',coalesce(p.status_code,'OK'))),'[]') INTO performance FROM public.sport_engine_performances p WHERE event_id=n.id AND p.verified_at IS NOT NULL;
  published:=n.verification_status IN ('verified','official','confirmed') AND n.verified_at IS NOT NULL;
  managing:=auth.uid() IS NOT NULL AND private.can_manage_sport_binding(b.id);
 END IF;
 IF k='game_event' THEN
  IF e.home_athlete_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.game_athletes WHERE id=e.home_athlete_id AND registration_status='approved') THEN hi:=NULL;hn:=NULL; END IF;
  IF e.away_athlete_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.game_athletes WHERE id=e.away_athlete_id AND registration_status='approved') THEN ai:=NULL;an:=NULL; END IF;
  IF e.home_athlete_id IS NULL AND NOT EXISTS(SELECT 1 FROM public.game_institutions WHERE id=e.home_institution_id AND status NOT IN ('draft','rejected')) THEN hi:=NULL;hn:=NULL; END IF;
  IF e.away_athlete_id IS NULL AND NOT EXISTS(SELECT 1 FROM public.game_institutions WHERE id=e.away_institution_id AND status NOT IN ('draft','rejected')) THEN ai:=NULL;an:=NULL; END IF;
 END IF;
 IF hi IS NOT NULL AND ai IS NOT NULL THEN participants:='[]'; END IF;
 IF hi IS NOT NULL AND hn IS NOT NULL AND NOT EXISTS(SELECT 1 FROM jsonb_array_elements(participants) p WHERE p->>'id'=hi) THEN participants:=participants||jsonb_build_array(jsonb_build_object('id',hi,'name',hn)); END IF;
 IF ai IS NOT NULL AND an IS NOT NULL AND NOT EXISTS(SELECT 1 FROM jsonb_array_elements(participants) p WHERE p->>'id'=ai) THEN participants:=participants||jsonb_build_array(jsonb_build_object('id',ai,'name',an)); END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_catalog.pg_timezone_names WHERE name=tz) THEN RETURN NULL; END IF;
 SELECT * INTO cfg FROM public.sport_prediction_settings WHERE source_kind=source_k AND source_id=source_ident;
 IF cfg.timezone IS NOT NULL THEN tz:=cfg.timezone; END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_catalog.pg_timezone_names WHERE name=tz) THEN RETURN NULL; END IF;
 IF winner IS NULL AND hi IS NOT NULL AND ai IS NOT NULL AND hs IS NOT NULL AND aws IS NOT NULL AND sport IN ('football','futsal','basketball','basketball-3x3','handball','hockey','scrabble','tennis','volleyball','beach-volleyball','badminton','table-tennis','squash','chess') THEN winner:=CASE WHEN hs>aws THEN hi WHEN aws>hs THEN ai ELSE 'draw' END; END IF;
 IF winner IS NULL AND jsonb_array_length(performance)>0 AND (SELECT count(DISTINCT p->>'id') FROM jsonb_array_elements(performance)p WHERE p->>'position'='1' AND p->>'status'='OK')=1 THEN SELECT p->>'id' INTO winner FROM jsonb_array_elements(performance)p WHERE p->>'position'='1' AND p->>'status'='OK' LIMIT 1; END IF;
 RETURN jsonb_build_object('source_kind',source_k,'source_id',source_ident,'match_id',mid,'game_event_id',gid,'native_event_id',nid,'title',title,'sport',sport,'date',date_value,'time',time_value,'timezone',tz,'status',status_value,'home_id',hi,'away_id',ai,'home_name',hn,'away_name',an,'home_score',hs,'away_score',aws,'winner',winner,'participants',participants,'performances',performance,'detail',detail,'best_of',coalesce(cfg.best_of,sets),'qualifier_count',coalesce(cfg.qualifier_count,quota),'medal_event',coalesce(is_medal,false),'game_title',coalesce(cfg.game_title,rules->>'game_title'),'innings_number',cfg.innings_number,'enabled',coalesce(cfg.enabled,true),'selected_formats',to_jsonb(cfg.formats),'published_result',published,'game',game_slug,'can_manage',managing,'tournament_id',coalesce(m.tournament_id,e.source_tournament_id,b.tournament_id));
END $$;
REVOKE ALL ON FUNCTION private.sport_prediction_target(text,text) FROM PUBLIC,anon,authenticated;

CREATE OR REPLACE FUNCTION private.sport_prediction_capabilities(t jsonb)
RETURNS jsonb LANGUAGE plpgsql STABLE SET search_path=''
AS $$
DECLARE formats text[]:=ARRAY[]::text[]; sport text:=t->>'sport'; count_entries int:=jsonb_array_length(coalesce(t->'participants','[]')); start_at timestamptz; reason text; draws boolean; sets int:=nullif(t->>'best_of','')::int; quota int:=nullif(t->>'qualifier_count','')::int;
BEGIN
 IF t IS NULL THEN RETURN NULL; END IF;
 draws:=sport IN ('football','futsal','hockey','chess','cricket','rugby');
 IF count_entries>=2 THEN formats:=array_append(formats,'winner'); END IF;
 IF count_entries>=2 AND t->>'home_id' IS NOT NULL AND t->>'away_id' IS NOT NULL AND sport IN ('football','futsal','basketball','basketball-3x3','handball','hockey','scrabble','rugby','ea-sports-fc') THEN formats:=array_append(formats,'exact_score'); END IF;
 IF count_entries>=2 AND sets IS NOT NULL AND sets BETWEEN 1 AND 15 AND mod(sets,2)=1 AND t->>'home_id' IS NOT NULL AND t->>'away_id' IS NOT NULL AND sport IN ('volleyball','beach-volleyball','tennis','badminton','table-tennis','squash','esports','moba','free-fire') THEN formats:=array_append(formats,'set_score'); END IF;
 IF sport IN ('athletics','swimming','cycling','rowing-canoe','gymnastics','weightlifting','shooting','archery') THEN
  IF count_entries>=3 AND coalesce((t->>'medal_event')::boolean,false) THEN formats:=array_append(formats,'podium'); END IF;
  IF quota>0 AND quota<count_entries THEN formats:=array_append(formats,'qualifiers'); END IF;
 END IF;
 IF sport='cricket' AND t->>'innings_number' IS NOT NULL AND t->>'home_id' IS NOT NULL AND t->>'away_id' IS NOT NULL THEN formats:=array_append(formats,'innings_score'); END IF;
 IF sport IN ('esports','moba','free-fire') AND nullif(trim(t->>'game_title'),'') IS NULL THEN formats:=ARRAY[]::text[]; reason:='The game title will be confirmed by the organiser.'; END IF;
 IF t->'selected_formats' IS NOT NULL AND t->'selected_formats'<>'null'::jsonb THEN SELECT coalesce(array_agg(f),'{}') INTO formats FROM unnest(formats) f WHERE t->'selected_formats' ? f; END IF;
 IF NOT coalesce((t->>'enabled')::boolean,true) THEN reason:='Predictions are not open for this event.'; END IF;
 IF count_entries<2 THEN reason:='Participants will appear once confirmed.'; END IF;
 IF t->>'date' IS NULL OR coalesce(t->>'time','') !~ '^([01][0-9]|2[0-3]):[0-5][0-9](:[0-5][0-9])?$' THEN reason:='Start time will appear once confirmed.';
 ELSE start_at:=((t->>'date')::date+(t->>'time')::time) AT TIME ZONE (t->>'timezone'); END IF;
 IF start_at IS NOT NULL AND start_at<=now() THEN reason:='Predictions closed at the scheduled start.'; END IF;
 IF t->>'status' NOT IN ('scheduled','upcoming') THEN reason:='Predictions are closed for this event.'; END IF;
 IF cardinality(formats)=0 AND reason IS NULL THEN reason:='Prediction options will appear once the competition format is confirmed.'; END IF;
 RETURN jsonb_build_object('formats',to_jsonb(formats),'open',reason IS NULL,'reason',reason,'draw_allowed',draws,'start_at',start_at,'legacy_football',t->>'sport'='football' AND t->>'match_id' IS NOT NULL,'points',jsonb_build_object('winner',3,'exact',7,'podium_position',1));
END $$;
REVOKE ALL ON FUNCTION private.sport_prediction_capabilities(jsonb) FROM PUBLIC,anon,authenticated;

CREATE OR REPLACE FUNCTION public.sport_prediction_catalog_v1(p_sport text DEFAULT NULL,p_game text DEFAULT NULL,p_offset integer DEFAULT 0,p_kind text DEFAULT NULL,p_id text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=''
AS $$
DECLARE rows jsonb:='[]'; t jsonb; candidate record; keys text[]:=ARRAY[]::text[]; key text; visited int:=0;
BEGIN
 IF p_kind IS NOT NULL AND p_id IS NOT NULL THEN
  t:=private.sport_prediction_target(p_kind,p_id);
  IF t IS NULL THEN RETURN jsonb_build_object('rows','[]'::jsonb); END IF;
  RETURN jsonb_build_object('rows',jsonb_build_array((t-'detail'-'performances'-'published_result'-'winner'-'home_score'-'away_score')||jsonb_build_object('capabilities',private.sport_prediction_capabilities(t))));
 END IF;
 IF p_offset<0 OR p_offset>100000 OR length(coalesce(p_sport,''))>100 OR length(coalesce(p_game,''))>100 THEN RAISE EXCEPTION 'Invalid prediction filters'; END IF;
 FOR candidate IN
  SELECT q.kind,q.id FROM(
   SELECT 'game_event'::text kind,e.id::text id,e.event_date date_value,e.start_time time_value FROM public.game_events e JOIN public.multi_sport_games g ON g.id=e.game_id JOIN public.game_sports s ON s.id=e.sport_id WHERE g.is_public AND s.status NOT IN ('draft','cancelled') AND lower(e.status) IN ('scheduled','upcoming') AND e.event_date>=(now() AT TIME ZONE coalesce(nullif(g.timezone,''),'Africa/Lagos'))::date AND (p_game IS NULL OR g.slug=p_game) AND (p_sport IS NULL OR s.slug=p_sport)
   UNION ALL
   SELECT 'native_event',e.id::text,e.event_date,e.start_time FROM public.sport_engine_events e JOIN public.platform_sports s ON s.id=e.platform_sport_id JOIN public.sport_engine_bindings b ON b.id=e.binding_id LEFT JOIN public.multi_sport_games g ON g.id=b.game_id WHERE e.mirror_game_event_id IS NULL AND lower(e.status) IN ('scheduled','upcoming') AND e.event_date>=(now() AT TIME ZONE 'Africa/Lagos')::date AND (p_game IS NULL OR g.slug=p_game) AND (p_sport IS NULL OR s.slug=p_sport)
   UNION ALL
   SELECT 'match',m.id,m.match_date,m.match_time FROM public.matches m WHERE m.waug_event_id IS NULL AND lower(m.status) IN ('scheduled','upcoming') AND m.match_date>=(now() AT TIME ZONE 'Africa/Lagos')::date AND p_game IS NULL AND lower(coalesce(m.sport,'football'))<>'football' AND (p_sport IS NULL OR lower(replace(m.sport,' ','-'))=p_sport)
  )q ORDER BY q.date_value,q.time_value,q.id LIMIT 50 OFFSET p_offset
 LOOP
  visited:=visited+1; t:=private.sport_prediction_target(candidate.kind,candidate.id);
  IF t IS NULL THEN CONTINUE; END IF;
  key:=(t->>'source_kind')||':'||(t->>'source_id');
  IF key=ANY(keys) THEN CONTINUE; END IF;
  keys:=array_append(keys,key);
  rows:=rows||jsonb_build_array((t-'detail'-'performances'-'published_result'-'winner'-'home_score'-'away_score')||jsonb_build_object('capabilities',private.sport_prediction_capabilities(t)));
 END LOOP;
 RETURN jsonb_build_object('rows',rows,'offset',p_offset,'has_more',visited=50);
END $$;
REVOKE ALL ON FUNCTION public.sport_prediction_catalog_v1(text,text,integer,text,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.sport_prediction_catalog_v1(text,text,integer,text,text) TO anon,authenticated;

CREATE OR REPLACE FUNCTION private.sport_prediction_guard()
RETURNS trigger LANGUAGE plpgsql SET search_path=''
AS $$
BEGIN
 IF tg_op='DELETE' THEN
  IF old.pick_format IS NOT NULL THEN RAISE EXCEPTION 'Prediction history must be retained'; END IF;
  RETURN old;
 END IF;
 IF new.pick_format IS NOT NULL OR (tg_op='UPDATE' AND old.pick_format IS NOT NULL) THEN
  IF coalesce(current_setting('skor.sport_prediction_operation',true),'') NOT IN ('save','score') THEN RAISE EXCEPTION 'Use the shared sport prediction workflow' USING ERRCODE='42501'; END IF;
  IF tg_op='UPDATE' AND (new.user_id,new.source_kind,new.source_id,new.game_event_id,new.native_event_id,new.match_id,new.pick_format,new.pick_payload) IS DISTINCT FROM (old.user_id,old.source_kind,old.source_id,old.game_event_id,old.native_event_id,old.match_id,old.pick_format,old.pick_payload) THEN RAISE EXCEPTION 'A submitted prediction cannot be rewritten'; END IF;
 END IF;
 RETURN new;
END $$;
REVOKE ALL ON FUNCTION private.sport_prediction_guard() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER sport_prediction_guard BEFORE INSERT OR UPDATE OR DELETE ON public.fan_predictions FOR EACH ROW EXECUTE FUNCTION private.sport_prediction_guard();

CREATE OR REPLACE FUNCTION public.save_sport_prediction_v1(p_kind text,p_id text,p_format text,p_pick jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $$
DECLARE t jsonb; caps jsonb; p public.fan_predictions%rowtype; ids text[]; choice text; h numeric; a numeric; units int; old_flag text;
BEGIN
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Sign in to predict' USING ERRCODE='42501'; END IF;
 t:=private.sport_prediction_target(p_kind,p_id);
 IF t IS NULL THEN RAISE EXCEPTION 'This event is not available for predictions'; END IF;
 IF t->>'game_event_id' IS NOT NULL THEN PERFORM 1 FROM public.game_events WHERE id=(t->>'game_event_id')::uuid FOR UPDATE;
 ELSIF t->>'native_event_id' IS NOT NULL THEN PERFORM 1 FROM public.sport_engine_events WHERE id=(t->>'native_event_id')::uuid FOR UPDATE;
 ELSE PERFORM 1 FROM public.matches WHERE id=t->>'match_id' FOR UPDATE; END IF;
 t:=private.sport_prediction_target(p_kind,p_id);caps:=private.sport_prediction_capabilities(t);
 IF t IS NULL OR NOT coalesce((caps->>'open')::boolean,false) OR (caps->>'start_at')::timestamptz<=clock_timestamp() THEN RAISE EXCEPTION 'Predictions are closed or awaiting confirmed event information'; END IF;
 IF coalesce((caps->>'legacy_football')::boolean,false) THEN RAISE EXCEPTION 'Use the regular football prediction centre for this match'; END IF;
 IF p_format IS NULL OR NOT (caps->'formats' ? p_format) THEN RAISE EXCEPTION 'This prediction format is not available for this sport'; END IF;
 IF p_pick IS NULL OR jsonb_typeof(p_pick)<>'object' OR octet_length(p_pick::text)>8000 THEN RAISE EXCEPTION 'Invalid prediction'; END IF;
 SELECT array_agg(x->>'id') INTO ids FROM jsonb_array_elements(t->'participants')x;
 IF p_format='winner' THEN
  IF EXISTS(SELECT 1 FROM jsonb_object_keys(p_pick) x WHERE x<>'winner') THEN RAISE EXCEPTION 'Invalid winner pick'; END IF;
  choice:=p_pick->>'winner';
  IF choice IS NULL OR NOT (choice=ANY(ids) OR choice='draw' AND (caps->>'draw_allowed')::boolean) THEN RAISE EXCEPTION 'Choose a confirmed participant'; END IF;
 ELSIF p_format IN ('exact_score','set_score') THEN
  IF EXISTS(SELECT 1 FROM jsonb_object_keys(p_pick) x WHERE x NOT IN ('home','away')) OR coalesce(p_pick->>'home','') !~ '^[0-9]{1,4}$' OR coalesce(p_pick->>'away','') !~ '^[0-9]{1,4}$' THEN RAISE EXCEPTION 'Enter non-negative whole-number scores'; END IF;
  h:=(p_pick->>'home')::numeric;a:=(p_pick->>'away')::numeric;
  IF p_format='set_score' THEN units:=((t->>'best_of')::int+1)/2;IF greatest(h,a)<>units OR least(h,a)>=units THEN RAISE EXCEPTION 'Set score must decide the confirmed best-of match'; END IF; END IF;
 ELSIF p_format IN ('podium','qualifiers') THEN
  IF EXISTS(SELECT 1 FROM jsonb_object_keys(p_pick)x WHERE x<>'participants') OR jsonb_typeof(p_pick->'participants')<>'array' OR p_pick->'participants' IS NULL THEN RAISE EXCEPTION 'Choose confirmed participants'; END IF;
  units:=CASE WHEN p_format='podium' THEN 3 ELSE (t->>'qualifier_count')::int END;
  IF jsonb_array_length(p_pick->'participants')<>units OR EXISTS(SELECT 1 FROM jsonb_array_elements_text(p_pick->'participants')x WHERE NOT x=ANY(ids)) OR (SELECT count(DISTINCT x) FROM jsonb_array_elements_text(p_pick->'participants')x)<>units THEN RAISE EXCEPTION 'Select the required number of different entered participants'; END IF;
 ELSIF p_format='innings_score' THEN
  IF EXISTS(SELECT 1 FROM jsonb_object_keys(p_pick)x WHERE x NOT IN ('participant','runs','wickets')) OR coalesce(p_pick->>'runs','') !~ '^[0-9]{1,4}$' OR coalesce(p_pick->>'wickets','') !~ '^[0-9]{1,2}$' OR (p_pick->>'wickets')::int>10 OR NOT coalesce(p_pick->>'participant'=ANY(ARRAY[t->>'home_id',t->>'away_id']),false) THEN RAISE EXCEPTION 'Choose an entered team and valid runs/wickets'; END IF;
 END IF;
 IF EXISTS(SELECT 1 FROM public.fan_predictions WHERE user_id=auth.uid()::text AND ((source_kind=t->>'source_kind' AND source_id=t->>'source_id') OR (t->>'match_id' IS NOT NULL AND match_id=t->>'match_id') OR (t->>'game_event_id' IS NOT NULL AND game_event_id=(t->>'game_event_id')::uuid) OR (t->>'native_event_id' IS NOT NULL AND native_event_id=(t->>'native_event_id')::uuid))) THEN RAISE EXCEPTION 'You have already submitted a prediction for this event'; END IF;
 old_flag:=coalesce(current_setting('skor.sport_prediction_operation',true),'');perform set_config('skor.sport_prediction_operation','save',true);
 INSERT INTO public.fan_predictions(user_id,created_by,match_id,tournament_id,source_kind,source_id,game_event_id,native_event_id,pick_format,pick_payload,pick_state,prediction_type,prediction_value,extras,is_settled,points_awarded)
 VALUES(auth.uid()::text,auth.uid(),t->>'match_id',t->>'tournament_id',t->>'source_kind',t->>'source_id',nullif(t->>'game_event_id','')::uuid,nullif(t->>'native_event_id','')::uuid,p_format,p_pick,'pending',p_format,p_pick::text,jsonb_build_object('title',t->>'title','sport',t->>'sport','participants',t->'participants','rules',jsonb_build_object('version','sport-format-v1','best_of',t->'best_of','qualifier_count',t->'qualifier_count','innings_number',t->'innings_number')),false,0) RETURNING * INTO p;
 perform set_config('skor.sport_prediction_operation',old_flag,true);
 RETURN to_jsonb(p);
END $$;
REVOKE ALL ON FUNCTION public.save_sport_prediction_v1(text,text,text,jsonb) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.save_sport_prediction_v1(text,text,text,jsonb) TO authenticated;

CREATE FUNCTION public.my_sport_predictions_v1() RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Sign in required' USING ERRCODE='42501'; END IF;
 RETURN (SELECT coalesce(jsonb_agg(to_jsonb(p) ORDER BY p.created_at DESC),'[]') FROM(SELECT id,source_kind,source_id,pick_format,pick_payload,pick_state,actual_payload,points_awarded,created_at,extras FROM public.fan_predictions WHERE user_id=auth.uid()::text AND pick_format IS NOT NULL ORDER BY created_at DESC LIMIT 100)p);
END $$;
REVOKE ALL ON FUNCTION public.my_sport_predictions_v1() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.my_sport_predictions_v1() TO authenticated;

CREATE FUNCTION public.configure_sport_predictions_v1(p_kind text,p_id text,p_settings jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE t jsonb; r public.sport_prediction_settings%rowtype; formats text[];
BEGIN
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Sign in required' USING ERRCODE='42501'; END IF;
 t:=private.sport_prediction_target(p_kind,p_id);
 IF t IS NULL OR NOT coalesce((t->>'can_manage')::boolean,false) THEN RAISE EXCEPTION 'Event management permission required' USING ERRCODE='42501'; END IF;
 IF jsonb_typeof(p_settings)<>'object' OR EXISTS(SELECT 1 FROM jsonb_object_keys(p_settings)k WHERE k NOT IN ('enabled','best_of','qualifier_count','game_title','innings_number','timezone','formats')) THEN RAISE EXCEPTION 'Invalid settings'; END IF;
 IF p_settings ? 'timezone' AND NOT EXISTS(SELECT 1 FROM pg_catalog.pg_timezone_names WHERE name=p_settings->>'timezone') THEN RAISE EXCEPTION 'Invalid timezone'; END IF;
 IF p_settings ? 'formats' THEN
  IF jsonb_typeof(p_settings->'formats')<>'array' THEN RAISE EXCEPTION 'Invalid formats'; END IF;
  SELECT array_agg(x) INTO formats FROM jsonb_array_elements_text(p_settings->'formats')x;
  IF EXISTS(SELECT 1 FROM unnest(formats)x WHERE x NOT IN ('winner','exact_score','set_score','podium','qualifiers','innings_score')) THEN RAISE EXCEPTION 'Invalid format'; END IF;
 END IF;
 -- Structural rules cannot change after a pick has been submitted.
 IF EXISTS(SELECT 1 FROM public.fan_predictions WHERE source_kind=t->>'source_kind' AND source_id=t->>'source_id' AND pick_format IS NOT NULL) AND (p_settings ? 'best_of' OR p_settings ? 'qualifier_count' OR p_settings ? 'innings_number' OR p_settings ? 'game_title' OR p_settings ? 'timezone') THEN RAISE EXCEPTION 'Prediction rules are locked after the first submission'; END IF;
 INSERT INTO public.sport_prediction_settings(source_kind,source_id,enabled,best_of,qualifier_count,game_title,innings_number,timezone,formats,updated_by)
 VALUES(t->>'source_kind',t->>'source_id',coalesce((p_settings->>'enabled')::boolean,true),(p_settings->>'best_of')::int,(p_settings->>'qualifier_count')::int,nullif(trim(p_settings->>'game_title'),''),(p_settings->>'innings_number')::int,p_settings->>'timezone',formats,auth.uid())
 ON CONFLICT(source_kind,source_id) DO UPDATE SET enabled=CASE WHEN p_settings ? 'enabled' THEN excluded.enabled ELSE sport_prediction_settings.enabled END,best_of=coalesce(excluded.best_of,sport_prediction_settings.best_of),qualifier_count=coalesce(excluded.qualifier_count,sport_prediction_settings.qualifier_count),game_title=coalesce(excluded.game_title,sport_prediction_settings.game_title),innings_number=coalesce(excluded.innings_number,sport_prediction_settings.innings_number),timezone=coalesce(excluded.timezone,sport_prediction_settings.timezone),formats=CASE WHEN p_settings ? 'formats' THEN excluded.formats ELSE sport_prediction_settings.formats END,updated_by=auth.uid(),updated_at=now() RETURNING * INTO r;
 RETURN to_jsonb(r);
END $$;
REVOKE ALL ON FUNCTION public.configure_sport_predictions_v1(text,text,jsonb) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.configure_sport_predictions_v1(text,text,jsonb) TO authenticated;

CREATE FUNCTION private.evaluate_sport_prediction(t jsonb,f text,p jsonb,r jsonb) RETURNS jsonb LANGUAGE plpgsql IMMUTABLE SET search_path='' AS $$
DECLARE actual jsonb; points int:=0; ids text[]; picked text[]; matches int; inning jsonb;
BEGIN
 IF t->>'status' IN ('cancelled','abandoned') THEN RETURN jsonb_build_object('state','void','points',0,'actual',NULL); END IF;
 IF t IS NULL OR t->>'status' NOT IN ('completed','finished','full_time') OR NOT coalesce((t->>'published_result')::boolean,false) THEN RETURN jsonb_build_object('state','pending','points',0,'actual',NULL); END IF;
 IF f='winner' AND t->>'winner' IS NOT NULL THEN actual:=jsonb_build_object('winner',t->>'winner');points:=CASE WHEN actual=p THEN 3 ELSE 0 END;
 ELSIF f IN ('exact_score','set_score') AND t->>'home_score' IS NOT NULL AND t->>'away_score' IS NOT NULL THEN
  IF f='set_score' AND (greatest((t->>'home_score')::numeric,(t->>'away_score')::numeric)<>((r->>'best_of')::int+1)/2 OR least((t->>'home_score')::numeric,(t->>'away_score')::numeric)>=((r->>'best_of')::int+1)/2) THEN RETURN jsonb_build_object('state','pending','points',0,'actual',NULL); END IF;
  actual:=jsonb_build_object('home',(t->>'home_score')::numeric,'away',(t->>'away_score')::numeric);points:=CASE WHEN (p->>'home')::numeric=(t->>'home_score')::numeric AND (p->>'away')::numeric=(t->>'away_score')::numeric THEN 7 ELSE 0 END;
 ELSIF f IN ('podium','qualifiers') THEN
  SELECT array_agg(x->>'id' ORDER BY CASE WHEN f='podium' THEN (x->>'position')::int END,x->>'id') INTO ids FROM jsonb_array_elements(t->'performances')x WHERE x->>'status'='OK' AND CASE WHEN f='podium' THEN x->>'position' IN ('1','2','3') ELSE coalesce((x->>'qualified')::boolean,false) END;
  IF cardinality(ids)<>(CASE WHEN f='podium' THEN 3 ELSE (r->>'qualifier_count')::int END) OR (SELECT count(DISTINCT x) FROM unnest(ids)x)<>cardinality(ids) THEN RETURN jsonb_build_object('state','pending','points',0,'actual',NULL); END IF;
  IF f='podium' AND (SELECT count(DISTINCT x->>'position') FROM jsonb_array_elements(t->'performances')x WHERE x->>'status'='OK' AND x->>'position' IN ('1','2','3'))<>3 THEN RETURN jsonb_build_object('state','pending','points',0,'actual',NULL); END IF;
  SELECT array_agg(x ORDER BY ord) INTO picked FROM jsonb_array_elements_text(p->'participants') WITH ORDINALITY q(x,ord);
  actual:=jsonb_build_object('participants',to_jsonb(ids));
  IF f='qualifiers' THEN points:=CASE WHEN ids @> picked AND picked @> ids THEN 7 ELSE 0 END;
  ELSE SELECT count(*) INTO matches FROM generate_subscripts(ids,1)i WHERE ids[i]=picked[i];points:=CASE WHEN matches=3 THEN 7 ELSE matches END; END IF;
 ELSIF f='innings_score' THEN
  SELECT x INTO inning FROM jsonb_array_elements(coalesce(t->'detail'->'innings','[]'))x WHERE x->>'number'=r->>'innings_number' AND x->>'participant_id' IN (p->>'participant',split_part(p->>'participant',':',2)) LIMIT 1;
  IF inning->>'runs' ~ '^[0-9]+$' AND inning->>'wickets' ~ '^[0-9]+$' THEN actual:=jsonb_build_object('participant',p->>'participant','runs',(inning->>'runs')::int,'wickets',(inning->>'wickets')::int);points:=CASE WHEN (p->>'runs')::int=(inning->>'runs')::int AND (p->>'wickets')::int=(inning->>'wickets')::int THEN 7 ELSE 0 END; END IF;
 END IF;
 RETURN jsonb_build_object('state',CASE WHEN actual IS NULL THEN 'pending' ELSE 'scored' END,'points',points,'actual',actual);
END $$;
REVOKE ALL ON FUNCTION private.evaluate_sport_prediction(jsonb,text,jsonb,jsonb) FROM PUBLIC,anon,authenticated;

CREATE FUNCTION private.refresh_sport_predictions(k text,ident text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE p public.fan_predictions%rowtype; t jsonb; evaluated jsonb; before_value jsonb; after_value jsonb; flag text;
BEGIN
 flag:=coalesce(current_setting('skor.sport_prediction_operation',true),'');perform set_config('skor.sport_prediction_operation','score',true);
 FOR p IN SELECT * FROM public.fan_predictions WHERE pick_format IS NOT NULL AND ((source_kind=k AND source_id=ident) OR (k='game_event' AND game_event_id=ident::uuid) OR (k='native_event' AND native_event_id=ident::uuid) OR (k='match' AND match_id=ident)) FOR UPDATE LOOP
  t:=private.sport_prediction_target(p.source_kind,p.source_id);evaluated:=private.evaluate_sport_prediction(t,p.pick_format,p.pick_payload,p.extras->'rules');
  before_value:=jsonb_build_object('state',p.pick_state,'points',p.points_awarded,'actual',p.actual_payload);after_value:=evaluated;
  IF before_value IS DISTINCT FROM after_value THEN
   UPDATE public.fan_predictions SET pick_state=evaluated->>'state',actual_payload=nullif(evaluated->'actual','null'::jsonb),points_awarded=(evaluated->>'points')::int,is_settled=evaluated->>'state' IN ('scored','void'),scored_at=CASE WHEN evaluated->>'state'='pending' THEN NULL ELSE now() END WHERE id=p.id;
   INSERT INTO private.sport_prediction_score_audit(prediction_id,source_kind,source_id,before_value,after_value,actor_id) VALUES(p.id,p.source_kind,p.source_id,before_value,after_value,auth.uid());
  END IF;
 END LOOP;
 perform set_config('skor.sport_prediction_operation',flag,true);
END $$;
REVOKE ALL ON FUNCTION private.refresh_sport_predictions(text,text) FROM PUBLIC,anon,authenticated;
CREATE FUNCTION private.sport_prediction_result_changed() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF tg_table_name='sport_engine_performances' THEN PERFORM private.refresh_sport_predictions('native_event',CASE WHEN tg_op='DELETE' THEN old.event_id::text ELSE new.event_id::text END);
 ELSE PERFORM private.refresh_sport_predictions(CASE tg_table_name WHEN 'matches' THEN 'match' WHEN 'game_events' THEN 'game_event' ELSE 'native_event' END,new.id::text); END IF;
 RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION private.sport_prediction_result_changed() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER shared_prediction_games_results AFTER UPDATE OF status,home_score,away_score,score_detail,verification_status,published_at,verified_at,winner_athlete_id,winner_institution_id ON public.game_events FOR EACH ROW EXECUTE FUNCTION private.sport_prediction_result_changed();
CREATE TRIGGER shared_prediction_native_results AFTER UPDATE OF status,home_score,away_score,score_detail,verification_status,verified_at,winner_participant_id ON public.sport_engine_events FOR EACH ROW EXECUTE FUNCTION private.sport_prediction_result_changed();
CREATE TRIGGER shared_prediction_performances AFTER INSERT OR UPDATE OR DELETE ON public.sport_engine_performances FOR EACH ROW EXECUTE FUNCTION private.sport_prediction_result_changed();
CREATE TRIGGER shared_prediction_match_results AFTER UPDATE OF status,home_score,away_score,final_score_confirmation_status,official_verified_lock ON public.matches FOR EACH ROW EXECUTE FUNCTION private.sport_prediction_result_changed();
-- Legacy football scorer must leave typed event picks to the shared scorer.
DO $$ DECLARE body text; BEGIN SELECT pg_get_functiondef('private.waug_score_match_predictions()'::regprocedure) INTO body;body:=replace(body,'p.match_id = new.source_match_id::text','p.match_id = new.source_match_id::text AND p.pick_format IS NULL');body:=replace(body,'p.match_id=new.source_match_id::text','p.match_id=new.source_match_id::text AND p.pick_format IS NULL');EXECUTE body;END $$;
NOTIFY pgrst,'reload schema';
