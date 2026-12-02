create or replace function public.waug_result_action_v1(p_event uuid,p_action text,p_payload jsonb default '{}',p_reason text default null,p_revision integer default null) returns jsonb language plpgsql security definer set search_path='' as $$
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
   if nullif(x->>'status_code','') is not null and x->>'status_code' not in ('OK','DNS','DNF','DQ') then raise exception 'Invalid performance status'; end if;
   if nullif(x->>'medal','') is not null and (not e.is_medal_event or x->>'medal' not in ('gold','silver','bronze')) then raise exception 'Medal supplied for an invalid or non-medal event'; end if;
   if nullif(x->>'position','') is not null and (x->>'position')::integer<1 then raise exception 'Position must be positive'; end if;
  end loop;
  if exists(select 1 from jsonb_array_elements(coalesce(p_payload->'performances','[]')) perf group by coalesce(perf->>'athlete_id',perf->>'institution_id') having count(*)>1) then raise exception 'Duplicate participant performance'; end if;
  if p_payload->>'home_score' is not null and (p_payload->>'home_score')::numeric<0 or p_payload->>'away_score' is not null and (p_payload->>'away_score')::numeric<0 then raise exception 'Scores cannot be negative'; end if;
  update public.game_events set home_score=nullif(p_payload->>'home_score','')::numeric,away_score=nullif(p_payload->>'away_score','')::numeric,result_text=nullif(p_payload->>'result_text',''),result_method=nullif(p_payload->>'result_method',''),
  score_detail=jsonb_build_object('performances',coalesce(p_payload->'performances','[]'),'units',coalesce(p_payload->'units','[]'),'statistics',coalesce(p_payload->'statistics','{}')),
  winner_athlete_id=coalesce(nullif(p_payload->>'winner_athlete_id','')::uuid,(select nullif(perf->>'athlete_id','')::uuid from jsonb_array_elements(coalesce(p_payload->'performances','[]')) perf where perf->>'position'='1' and coalesce(perf->>'status_code','OK')='OK' limit 1)),
  winner_institution_id=coalesce(nullif(p_payload->>'winner_institution_id','')::uuid,case when (p_payload->>'home_score')::numeric>(p_payload->>'away_score')::numeric then e.home_institution_id when (p_payload->>'away_score')::numeric>(p_payload->>'home_score')::numeric then e.away_institution_id end,(select coalesce(ath.institution_id,nullif(perf->>'institution_id','')::uuid) from jsonb_array_elements(coalesce(p_payload->'performances','[]')) perf left join public.game_athletes ath on ath.id=nullif(perf->>'athlete_id','')::uuid where perf->>'position'='1' and coalesce(perf->>'status_code','OK')='OK' limit 1)),result_notes=p_reason where id=e.id;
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
end $$;
