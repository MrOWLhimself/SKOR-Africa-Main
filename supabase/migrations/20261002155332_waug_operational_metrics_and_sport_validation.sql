create function public.waug_operations_health_v1(p_sport uuid default null) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare g uuid;begin
 select id into g from public.multi_sport_games where slug='waug-2026';
 if not private.waug_can(g,'view',p_sport) then raise exception 'Operator access required' using errcode='42501';end if;
 return jsonb_build_object('data_quality',jsonb_build_object(
 'athletes_without_institution',(select count(*) from public.game_athletes a where a.game_id=g and (a.institution_id is null or not exists(select 1 from public.game_institutions i where i.id=a.institution_id and i.game_id=g))),
 'possible_duplicate_athletes',(select count(*) from(select institution_id,lower(trim(full_name)) from public.game_athletes where game_id=g group by institution_id,lower(trim(full_name)) having count(*)>1)d),
 'events_without_entries',(select count(*) from public.game_events e where e.game_id=g and (p_sport is null or e.sport_id=p_sport) and not exists(select 1 from public.game_event_participants where event_id=e.id)),
 'completed_with_result',(select count(*) from public.game_events e where e.game_id=g and (p_sport is null or e.sport_id=p_sport) and e.status='completed' and (e.result_text is not null or e.home_score is not null or jsonb_array_length(coalesce(e.score_detail->'performances','[]'))>0)),
 'unresolved_group_qualification',(select count(*) from public.game_groups gr where gr.game_id=g and (p_sport is null or gr.sport_id=p_sport) and gr.qualification_slots>0 and exists(select 1 from public.game_group_standings a where a.group_id=gr.id) and (select count(*) from public.game_group_standings a where a.group_id=gr.id and a.qualified)<gr.qualification_slots)),
 'attention',coalesce((select jsonb_agg(to_jsonb(q)) from(select e.id,e.title,e.sport_id,e.status,e.verification_status,e.event_date,case when e.venue_id is null then 'Venue required' when not exists(select 1 from public.game_event_participants where event_id=e.id) then 'Entries required' when e.verification_status='submitted' and e.submitted_at<now()-interval '2 hours' then 'Verification overdue' else 'Result requires attention' end issue from public.game_events e where e.game_id=g and (p_sport is null or e.sport_id=p_sport) and (e.venue_id is null or not exists(select 1 from public.game_event_participants where event_id=e.id) or e.verification_status='submitted' and e.submitted_at<now()-interval '2 hours') order by e.event_date,e.start_time,e.id limit 50)q),'[]'),
 'news_output',(select count(*) from public.blog_posts where game_id=g and lower(status)='published' and (p_sport is null or game_sport_id=p_sport)),
 'recorded_errors_last_24_hours',case when private.waug_can(g,'admin') then (select coalesce(sum(occurrence_count),0) from public.platform_error_events where last_seen_at>now()-interval '24 hours' and (route like '/waug2026%' or function_name like 'waug_%')) end,
 'usage_metrics',case when private.waug_can(g,'admin') then (select jsonb_build_object('page_views',count(*) filter(where event_type='page_view'),'athlete_profile_views',count(*) filter(where event_type='page_view' and page_path like '/waug2026/athletes/%'),'institution_profile_views',count(*) filter(where event_type='page_view' and page_path like '/waug2026/institutions/%'),'medal_table_views',count(*) filter(where event_type='page_view' and split_part(page_path,'?',1)='/waug2026/medals')) from public.analytics_events where page_path like '/waug2026%' and page_path not like '/waug2026/admin%' and created_at>=(select start_date from public.multi_sport_games where id=g)) end,
 'uptime_metrics',null);
end$$;
revoke all on function public.waug_operations_health_v1(uuid) from public,anon,authenticated;
grant execute on function public.waug_operations_health_v1(uuid) to authenticated;

CREATE OR REPLACE FUNCTION public.waug_result_action_v1(p_event uuid, p_action text, p_payload jsonb DEFAULT '{}'::jsonb, p_reason text DEFAULT NULL::text, p_revision integer DEFAULT NULL::integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare e public.game_events%rowtype; before_row jsonb; after_row jsonb; x jsonb; a uuid; i uuid; needed text; newstate text; begin
 select * into e from public.game_events where id=p_event for update; if not found or not private.is_waug_game(e.game_id) then raise exception 'WAUG event not found'; end if;
 needed:=case when p_action in ('verify','reject') then 'verify' when p_action in ('official','publish','correction') then 'admin' when p_action in ('scheduled','upcoming','live','delayed','postponed','suspended','completed','cancelled') then 'operate' else 'result' end;
 if not private.waug_can(e.game_id,needed,e.sport_id) then raise exception 'Permission denied for this action or sport'; end if;
 if p_revision is null or p_revision<>e.result_revision then raise exception 'This event changed. Refresh before saving'; end if;
 before_row:=to_jsonb(e); perform set_config('skor.waug_operation','enabled',true);
 if p_action='save' then
  if e.verification_status not in ('draft','corrected') then raise exception 'Only draft or corrected results can be edited'; end if;
  if jsonb_typeof(coalesce(p_payload->'performances','[]'))<>'array' then raise exception 'Performances must be an array'; end if;
  if jsonb_array_length(coalesce(p_payload->'performances','[]'))>500 then raise exception 'Maximum 500 performances per event'; end if;
  for x in select value from jsonb_array_elements(coalesce(p_payload->'performances','[]')) loop
   a:=nullif(x->>'athlete_id','')::uuid; i:=nullif(x->>'institution_id','')::uuid;
   if not exists(select 1 from public.game_event_participants where event_id=e.id and (case when a is not null then athlete_id=a else athlete_id is null and institution_id=i end)) then raise exception 'Every performance must reference an entered athlete or team'; end if;
   if nullif(x->>'status_code','') is not null and not (coalesce((select rules->'status_codes' from public.game_sports where id=e.sport_id),'["OK","DNS","DNF","DQ","NM","NH"]'::jsonb)?(x->>'status_code')) then raise exception 'Invalid performance status'; end if;
   if nullif(x->>'medal','') is not null and (not e.is_medal_event or x->>'medal' not in ('gold','silver','bronze')) then raise exception 'Medal supplied for an invalid or non-medal event'; end if;
   if nullif(x->>'position','') is not null and (x->>'position')::integer<1 then raise exception 'Position must be positive'; end if;
  end loop;
  if exists(select 1 from jsonb_array_elements(coalesce(p_payload->'performances','[]')) perf group by coalesce(perf->>'athlete_id',perf->>'institution_id') having count(*)>1) then raise exception 'Duplicate participant performance'; end if;
  if p_payload->>'home_score' is not null and (p_payload->>'home_score')::numeric<0 or p_payload->>'away_score' is not null and (p_payload->>'away_score')::numeric<0 then raise exception 'Scores cannot be negative'; end if;
  update public.game_events set home_score=nullif(p_payload->>'home_score','')::numeric,away_score=nullif(p_payload->>'away_score','')::numeric,result_text=nullif(p_payload->>'result_text',''),result_method=nullif(p_payload->>'result_method',''),
  score_detail=jsonb_build_object('performances',coalesce(p_payload->'performances','[]'),'units',coalesce(p_payload->'units','[]'),'statistics',coalesce(p_payload->'statistics','{}'),'shootout',coalesce(p_payload->'shootout','{}')),
  winner_athlete_id=coalesce(nullif(p_payload->>'winner_athlete_id','')::uuid,case when (p_payload->>'home_score')::numeric>(p_payload->>'away_score')::numeric then e.home_athlete_id when (p_payload->>'away_score')::numeric>(p_payload->>'home_score')::numeric then e.away_athlete_id end,(select nullif(perf->>'athlete_id','')::uuid from jsonb_array_elements(coalesce(p_payload->'performances','[]')) perf where perf->>'position'='1' and coalesce(perf->>'status_code','OK')='OK' limit 1)),
  winner_institution_id=coalesce(nullif(p_payload->>'winner_institution_id','')::uuid,case when p_payload->>'result_method'='penalty_shootout' then case when (p_payload->'shootout'->>'home')::int>(p_payload->'shootout'->>'away')::int then e.home_institution_id else e.away_institution_id end end,case when (p_payload->>'home_score')::numeric>(p_payload->>'away_score')::numeric then e.home_institution_id when (p_payload->>'away_score')::numeric>(p_payload->>'home_score')::numeric then e.away_institution_id end,(select coalesce(ath.institution_id,nullif(perf->>'institution_id','')::uuid) from jsonb_array_elements(coalesce(p_payload->'performances','[]')) perf left join public.game_athletes ath on ath.id=nullif(perf->>'athlete_id','')::uuid where perf->>'position'='1' and coalesce(perf->>'status_code','OK')='OK' limit 1)),result_notes=p_reason where id=e.id;
 elsif p_action in ('submit','verify','official','publish','reject','correction') then
  if p_action in ('reject','correction') and nullif(trim(p_reason),'') is null then raise exception 'A reason is required'; end if;
  newstate:=case p_action when 'submit' then 'submitted' when 'verify' then 'verified' when 'official' then 'official' when 'publish' then 'official' when 'reject' then 'corrected' when 'correction' then 'corrected' end;
  if p_action='submit' and (e.verification_status not in ('draft','corrected') or e.status<>'completed') then raise exception 'Complete the event before submitting its draft result'; end if;
  if p_action='submit' and (not exists(select 1 from public.game_event_participants where event_id=e.id) or (e.home_score is null and e.result_text is null and jsonb_array_length(coalesce(e.score_detail->'performances','[]'))=0)) then raise exception 'Entered participants and a result are required'; end if;
  if p_action='verify' and e.verification_status<>'submitted' then raise exception 'Only submitted results can be verified'; end if;
  if p_action='verify' and e.submitted_by=auth.uid() then raise exception 'A different authorised verifier must verify this result'; end if;
  if p_action='official' and e.verification_status<>'verified' then raise exception 'Verify the result before official sign-off'; end if;
  if p_action='publish' and (e.verification_status<>'official' or e.published_at is not null) then raise exception 'Official sign-off is required before publication'; end if;
  if p_action='reject' and e.verification_status<>'submitted' then raise exception 'Only submitted results can be rejected'; end if;
  if p_action='correction' and e.verification_status not in ('verified','official') then raise exception 'Correction requires a verified or official result'; end if;
  update public.game_events set verification_status=newstate,
  submitted_at=case when p_action='submit' then now() when p_action in ('correction','reject') then null else submitted_at end,
  submitted_by=case when p_action='submit' then auth.uid() when p_action in ('correction','reject') then null else submitted_by end,
  verified_at=case when p_action='verify' then now() when p_action in ('correction','reject') then null else verified_at end,
  verified_by=case when p_action='verify' then auth.uid() when p_action in ('correction','reject') then null else verified_by end,
  published_at=case when p_action='publish' then now() when p_action in ('correction','reject') then null else published_at end,
  published_by=case when p_action='publish' then auth.uid() when p_action in ('correction','reject') then null else published_by end where id=e.id;
  if p_action in ('publish','correction') then perform private.waug_recalculate(e.id); end if;
 elsif p_action in ('scheduled','upcoming','live','delayed','postponed','suspended','completed','cancelled') then
  if e.verification_status not in ('draft','corrected') then raise exception 'Result state is locked. Open a correction first'; end if;
  if p_action='live' and e.status not in ('scheduled','upcoming','delayed','suspended') then raise exception 'Event cannot start in this state'; end if;
  if p_action='completed' and e.status not in ('live','scheduled','upcoming','delayed','suspended') then raise exception 'Invalid completion transition'; end if;
  update public.game_events set status=p_action,actual_start_at=case when p_action='live' then coalesce(actual_start_at,now()) else actual_start_at end,actual_end_at=case when p_action='completed' then now() else actual_end_at end where id=e.id;
 else raise exception 'Unsupported action'; end if;
 update public.game_events set result_revision=result_revision+1,updated_at=now() where id=e.id returning to_jsonb(game_events.*) into after_row;
 perform private.waug_audit(e.game_id,'events',e.id,p_action,before_row,after_row,p_reason);
 perform set_config('skor.waug_operation','',true);
 return after_row;
end $function$;
CREATE OR REPLACE FUNCTION private.waug_rank_group(p_group uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare s public.game_sports%rowtype;g public.game_groups%rowtype;keys jsonb;k text;expr text;sorts text:='';ties text:='true';metric text;slots integer;complete boolean;begin
 select * into g from public.game_groups where id=p_group;select * into s from public.game_sports where id=g.sport_id;
 if not private.is_waug_game(g.game_id) then raise exception 'WAUG group required';end if;
 keys:=coalesce(s.rules->'rank_by',s.rules->'default_rank_by',s.rules->'group_rank_by',s.rules->'team_rank_by');
 -- Existing custom programmes require an explicit choice; do not silently apply football rules.
 if keys is null then keys:='["table_points"]';end if;
 if jsonb_typeof(keys)<>'array' or jsonb_array_length(keys) not between 1 and 10 then raise exception 'Confirm group ranking criteria';end if;
 for k in select value from jsonb_array_elements_text(keys) loop
 metric:=case k when 'points' then 'table_points' when 'match_points' then 'table_points' when 'table_points' then 'table_points' when 'matches_won' then 'won' when 'wins' then 'won' when 'win_loss_record' then 'won' when 'goal_difference' then 'score_difference' when 'points_difference' then 'score_difference' when 'score_difference' then 'score_difference' when 'goals_for' then 'points_for' when 'points_for' then 'points_for' when 'set_difference' then 'set_difference' else null end;
 if metric is not null then expr:='g.'||metric;ties:=ties||' and other.'||metric||'=g.'||metric;
 elsif k in('set_ratio','point_ratio') then
 expr:=case k when 'set_ratio' then 'case when g.sets_against=0 then case when g.sets_for=0 then 0 else 1e20 end else g.sets_for::numeric/g.sets_against end' else 'case when g.points_against=0 then case when g.points_for=0 then 0 else 1e20 end else g.points_for::numeric/g.points_against end' end;
 ties:=ties||' and ('||replace(expr,'g.','other.')||')=('||expr||')';
 elsif k in('head_to_head','head_to_head_points','head_to_head_goal_difference') then
 expr:=format('(select coalesce(sum(%s),0) from public.game_events r join public.game_group_standings other on other.group_id=g.group_id and other.institution_id=case when r.home_institution_id=g.institution_id then r.away_institution_id else r.home_institution_id end where r.group_id=g.group_id and r.verification_status=''official'' and r.published_at is not null and g.institution_id in(r.home_institution_id,r.away_institution_id) and %s)',
 case when k='head_to_head_goal_difference' then 'case when r.home_institution_id=g.institution_id then r.home_score-r.away_score else r.away_score-r.home_score end' else
 'case when r.winner_institution_id=g.institution_id then coalesce((select (rules->>''points_win'')::numeric from public.game_sports where id=r.sport_id),case when greatest(r.home_score,r.away_score)=3 and least(r.home_score,r.away_score)=2 then 2 else 3 end) when r.winner_institution_id is null and r.home_score=r.away_score then coalesce((select (rules->>''points_draw'')::numeric from public.game_sports where id=r.sport_id),0) else coalesce((select (rules->>''points_loss'')::numeric from public.game_sports where id=r.sport_id),case when greatest(r.home_score,r.away_score)=3 and least(r.home_score,r.away_score)=2 then 1 else 0 end) end' end,ties);
 else raise exception 'Ranking criterion % requires a confirmed supported calculation',k;end if;
 sorts:=sorts||case when sorts='' then '' else ',' end||'('||expr||') desc';
 end loop;
 execute 'with ranked as(select g.id,dense_rank() over(order by '||sorts||') rank from public.game_group_standings g where group_id=$1) update public.game_group_standings g set rank=r.rank,qualified=false from ranked r where g.id=r.id' using p_group;
 slots:=coalesce(g.qualification_slots,0);
 complete:=exists(select 1 from public.game_events where group_id=p_group) and not exists(select 1 from public.game_events where group_id=p_group and status<>'cancelled' and (status<>'completed' or verification_status<>'official' or published_at is null));
 if slots>0 and complete then
 -- A tie across the cutoff stays unqualified until WAUG resolves it.
 update public.game_group_standings a set qualified=(select count(*) from public.game_group_standings b where b.group_id=p_group and b.rank<=a.rank)<=slots where a.group_id=p_group;
 end if;
end$function$;
CREATE OR REPLACE FUNCTION private.waug_extended_result_guard()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare p jsonb;x jsonb;v numeric;member uuid;target integer;needed integer;wins_home integer;wins_away integer;prev_number integer:=0;sp public.game_sports%rowtype;dest public.game_events%rowtype;begin
 if not private.is_waug_game(new.game_id) then return new;end if;
 select * into sp from public.game_sports where id=new.sport_id;
 if new.qualification_event_id is not null then
 select * into dest from public.game_events where id=new.qualification_event_id;
 if dest.id=new.id or dest.game_id<>new.game_id or dest.sport_id<>new.sport_id or new.qualification_places is null or new.next_event_id is not null then raise exception 'Select a different event in this sport and confirm the number of qualifying positions';end if;
 if exists(with recursive path as(select id,qualification_event_id,next_event_id,array[id] seen from public.game_events where id=new.qualification_event_id union all select e.id,e.qualification_event_id,e.next_event_id,p.seen||e.id from public.game_events e join path p on e.id in(p.qualification_event_id,p.next_event_id) where not e.id=any(p.seen)) select 1 from path where qualification_event_id=new.id or next_event_id=new.id) then raise exception 'Event progression cannot contain a cycle';end if;
 end if;
 if new.home_athlete_id is not null and new.home_athlete_id=new.away_athlete_id then raise exception 'A competitor cannot face themselves';end if;
 for p in select value from jsonb_array_elements(coalesce(new.score_detail->'performances','[]')) loop
 if jsonb_typeof(p)<>'object' or exists(select 1 from jsonb_object_keys(p) k where k not in('athlete_id','institution_id','position','mark','unit','status_code','medal','record','wind','lane','attempts','member_ids','qualified','previous_record','record_holder')) then raise exception 'Unsupported performance field';end if;
 if coalesce(p->>'status_code','OK')<>'OK' and (nullif(p->>'medal','') is not null or nullif(p->>'record','') is not null or nullif(p->>'position','') is not null) then raise exception 'DNS, DNF, DQ and no-mark results cannot have a podium, medal or record';end if;
 if nullif(p->>'record','') is not null and p->>'record' not in ('games_record','waug_2026_record') then raise exception 'Unverified historic record type';end if;
 if nullif(p->>'wind','') is not null then v:=(p->>'wind')::numeric;if v::text in ('NaN','Infinity','-Infinity') or abs(v)>50 then raise exception 'Invalid wind reading';end if;end if;
 if nullif(p->>'lane','') is not null and (p->>'lane')::int not between 1 and 100 then raise exception 'Invalid lane';end if;
 if p?'attempts' then
 if jsonb_typeof(p->'attempts')<>'array' or jsonb_array_length(p->'attempts')>20 then raise exception 'Provide up to 20 attempts';end if;
 for x in select value from jsonb_array_elements(p->'attempts') loop
 if jsonb_typeof(x)<>'object' or exists(select 1 from jsonb_object_keys(x) k where k not in('number','mark','status')) or coalesce(x->>'status','valid') not in('valid','foul','pass','failed') or coalesce((x->>'number')::int,0) not between 1 and 20 then raise exception 'Invalid attempt';end if;
 if nullif(x->>'mark','') is not null then v:=(x->>'mark')::numeric;if v::text in('NaN','Infinity','-Infinity') or v<0 then raise exception 'Invalid attempt mark';end if;end if;
 end loop;
 end if;
 if p?'member_ids' then
 if p->>'athlete_id' is not null or jsonb_typeof(p->'member_ids')<>'array' or jsonb_array_length(p->'member_ids')>100 then raise exception 'Member list applies to team performances only';end if;
 if exists(select 1 from jsonb_array_elements_text(p->'member_ids') m group by m having count(*)>1) then raise exception 'Duplicate team medal member';end if;
 for member in select value::uuid from jsonb_array_elements_text(p->'member_ids') loop
 if not exists(select 1 from public.game_athletes a where a.id=member and a.game_id=new.game_id and a.institution_id=(p->>'institution_id')::uuid and a.registration_status='approved' and (exists(select 1 from public.game_event_participants ep where ep.event_id=new.id and ep.athlete_id=a.id) or exists(select 1 from public.game_athlete_sport_entries r where r.sport_id=new.sport_id and r.athlete_id=a.id and r.status in('registered','approved','confirmed')))) then raise exception 'Every team medal member must be approved and entered for this sport and institution';end if;
 end loop;
 end if;
 end loop;
 if new.result_method='penalty_shootout' then
 if new.home_score is distinct from new.away_score or new.home_score is null or jsonb_typeof(new.score_detail->'shootout')<>'object' then raise exception 'A shootout requires a tied match score and shootout scores';end if;
 if (new.score_detail->'shootout'->>'home')::int<0 or (new.score_detail->'shootout'->>'away')::int<0 or (new.score_detail->'shootout'->>'home')::int=(new.score_detail->'shootout'->>'away')::int or (new.score_detail->'shootout'->>'home') is null or (new.score_detail->'shootout'->>'away') is null then raise exception 'A shootout must decide a winner';end if;
 if new.winner_institution_id is distinct from (case when (new.score_detail->'shootout'->>'home')::int>(new.score_detail->'shootout'->>'away')::int then new.home_institution_id else new.away_institution_id end) then raise exception 'Winner disagrees with shootout score';end if;
 end if;
 if new.home_athlete_id is not null and new.away_athlete_id is not null and new.home_score is not null and new.away_score is not null and new.home_score<>new.away_score and new.winner_athlete_id is distinct from (case when new.home_score>new.away_score then new.home_athlete_id else new.away_athlete_id end) then raise exception 'Winner does not match the competitor score';end if;
 if new.verification_status='official' and new.published_at is not null and new.scoring_mode='sets' and new.event_type<>'team' and new.home_athlete_id is not null then
 if new.best_of is null or new.best_of<1 or mod(new.best_of,2)=0 then raise exception 'Confirm the best-of format before publishing';end if;
 needed:=(new.best_of+1)/2;wins_home:=0;wins_away:=0;
 for x in select value from jsonb_array_elements(coalesce(new.score_detail->'units','[]')) order by (value->>'unit_number')::int loop
 if (x->>'unit_number')::int is distinct from prev_number+1 or wins_home>=needed or wins_away>=needed then raise exception 'Invalid set order or sets after the match ended';end if;
 prev_number:=(x->>'unit_number')::int;
 if (x->>'home_score')::int<0 or (x->>'away_score')::int<0 or x->>'home_score' is null or x->>'away_score' is null or (x->>'home_score')::int=(x->>'away_score')::int then raise exception 'Each set requires a decided score';end if;
 target:=coalesce((sp.rules->>'game_target')::int,(sp.rules->>'set_target')::int);
 if target is not null and (greatest((x->>'home_score')::int,(x->>'away_score')::int)<target or abs((x->>'home_score')::int-(x->>'away_score')::int)<coalesce((sp.rules->>'win_by')::int,2) and greatest((x->>'home_score')::int,(x->>'away_score')::int)<>coalesce((sp.rules->>'cap')::int,2147483647)) then raise exception 'Set score does not follow the selected sport rules';end if;
 if (x->>'home_score')::int>(x->>'away_score')::int then wins_home:=wins_home+1;else wins_away:=wins_away+1;end if;
 end loop;
 if greatest(wins_home,wins_away)<>needed or new.home_score is distinct from wins_home::numeric or new.away_score is distinct from wins_away::numeric then raise exception 'Sets must agree with the completed overall result';end if;
 end if;
 return new;
end$function$;
CREATE OR REPLACE FUNCTION public.waug_admin_event_context_v1(p_event uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare e public.game_events%rowtype;begin
 select * into e from public.game_events where id=p_event;
 if not found or not private.waug_can(e.game_id,'view',e.sport_id) then raise exception 'Operator access required';end if;
 return jsonb_build_object('sport_rules',(select rules from public.game_sports where id=e.sport_id),'entries',coalesce((select jsonb_agg(to_jsonb(t)) from public.game_event_participants t where event_id=e.id),'[]'::jsonb),
 'athletes',coalesce((select jsonb_agg(jsonb_build_object('id',a.id,'full_name',a.full_name,'institution_id',a.institution_id)) from public.game_athletes a where exists(select 1 from public.game_event_participants ep where ep.event_id=e.id and ep.athlete_id=a.id)),'[]'::jsonb),
 'institutions',coalesce((select jsonb_agg(jsonb_build_object('id',i.id,'name',i.name)) from public.game_institutions i where exists(select 1 from public.game_event_participants ep where ep.event_id=e.id and ep.institution_id=i.id)),'[]'::jsonb));
end$function$;
