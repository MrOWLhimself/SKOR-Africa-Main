create function private.waug_recalculate(p_event uuid) returns void language plpgsql security definer set search_path='' as $$
declare e public.game_events%rowtype; s public.game_sports%rowtype; x jsonb; inst uuid; ath uuid; medal text; nextrow public.game_events%rowtype; begin
 select * into e from public.game_events where id=p_event;
 if not private.is_waug_game(e.game_id) then raise exception 'WAUG event required'; end if;
 select * into s from public.game_sports where id=e.sport_id;
 perform set_config('skor.waug_operation','enabled',true);
 delete from public.game_medals where event_id=e.id;
 if e.verification_status='official' and e.published_at is not null and e.is_medal_event then
  for x in select value from jsonb_array_elements(coalesce(e.score_detail->'performances','[]')) loop
   medal:=nullif(x->>'medal',''); if medal is null then continue; end if;
   if medal not in ('gold','silver','bronze') then raise exception 'Invalid medal'; end if;
   ath:=nullif(x->>'athlete_id','')::uuid; inst:=nullif(x->>'institution_id','')::uuid;
   if ath is not null then select institution_id into inst from public.game_athletes where id=ath and game_id=e.game_id; end if;
   if inst is null then raise exception 'Medal recipient institution required'; end if;
   insert into public.game_medals(game_id,sport_id,event_id,institution_id,athlete_id,medal,category,athlete_name,team_name,verification_status,verified_by,verified_at)
   values(e.game_id,e.sport_id,e.id,inst,ath,medal,e.category,(select full_name from public.game_athletes where id=ath),case when ath is null then (select name from public.game_institutions where id=inst) end,'verified',auth.uid(),now());
  end loop;
 end if;
 if e.group_id is not null then
  if not(s.rules ? 'points_win' and s.rules ? 'points_draw' and s.rules ? 'points_loss') then raise exception 'Confirm the sport standings points rules before publishing group results'; end if;
  delete from public.game_group_standings where group_id=e.group_id;
  insert into public.game_group_standings(game_id,sport_id,group_id,institution_id,played,won,drawn,lost,points_for,points_against,sets_for,sets_against,table_points)
  select e.game_id,e.sport_id,e.group_id,m.institution_id,count(r.id),count(r.id) filter(where r.winner_institution_id=m.institution_id),count(r.id) filter(where r.result_method in ('draw','tie')),count(r.id) filter(where r.winner_institution_id is not null and r.winner_institution_id<>m.institution_id),
  coalesce(sum(case when r.home_institution_id=m.institution_id then r.home_score else r.away_score end),0),coalesce(sum(case when r.home_institution_id=m.institution_id then r.away_score else r.home_score end),0),
  coalesce(sum(case when r.home_institution_id=m.institution_id then r.home_score else r.away_score end),0),coalesce(sum(case when r.home_institution_id=m.institution_id then r.away_score else r.home_score end),0),
  coalesce(sum(case when r.id is null then 0 when r.winner_institution_id=m.institution_id then case when s.rules ? 'points_win_3_2' and greatest(r.home_score,r.away_score)=3 and least(r.home_score,r.away_score)=2 then (s.rules->>'points_win_3_2')::numeric else (s.rules->>'points_win')::numeric end when r.result_method in ('draw','tie') then (s.rules->>'points_draw')::numeric else case when s.rules ? 'points_loss_2_3' and greatest(r.home_score,r.away_score)=3 and least(r.home_score,r.away_score)=2 then (s.rules->>'points_loss_2_3')::numeric else (s.rules->>'points_loss')::numeric end end),0)
  from public.game_group_members m left join public.game_events r on r.group_id=m.group_id and r.verification_status='official' and r.published_at is not null and r.status='completed' and m.institution_id in (r.home_institution_id,r.away_institution_id)
  where m.group_id=e.group_id and m.institution_id is not null group by m.institution_id;
  -- Qualification is not assumed. WAUG must confirm tie and qualification rules.
  with ranked as(select id,dense_rank() over(order by table_points desc,score_difference desc,points_for desc) r from public.game_group_standings where group_id=e.group_id)
  update public.game_group_standings t set rank=r.r,qualified=false from ranked r where t.id=r.id;
 end if;
 if e.next_event_id is not null then
  select * into nextrow from public.game_events where id=e.next_event_id for update;
  if nextrow.game_id<>e.game_id or nextrow.sport_id<>e.sport_id then raise exception 'Invalid bracket destination'; end if;
  if nextrow.status not in ('scheduled','upcoming') or nextrow.verification_status not in ('draft','corrected') then raise exception 'Next round already started. Resolve the downstream result before correcting this bracket'; end if;
  if e.next_slot not in ('home','away') then raise exception 'Bracket slot must be home or away'; end if;
  if e.next_slot='home' then
   update public.game_events set home_institution_id=case when e.verification_status='official' and e.published_at is not null then e.winner_institution_id end,home_athlete_id=case when e.verification_status='official' and e.published_at is not null then e.winner_athlete_id end,home_name=case when e.verification_status='official' and e.published_at is not null then coalesce((select full_name from public.game_athletes where id=e.winner_athlete_id),(select name from public.game_institutions where id=e.winner_institution_id)) end where id=nextrow.id;
  else
   update public.game_events set away_institution_id=case when e.verification_status='official' and e.published_at is not null then e.winner_institution_id end,away_athlete_id=case when e.verification_status='official' and e.published_at is not null then e.winner_athlete_id end,away_name=case when e.verification_status='official' and e.published_at is not null then coalesce((select full_name from public.game_athletes where id=e.winner_athlete_id),(select name from public.game_institutions where id=e.winner_institution_id)) end where id=nextrow.id;
  end if;
  perform private.waug_audit(e.game_id,'events',nextrow.id,'bracket_recalculation',to_jsonb(nextrow),(select to_jsonb(t) from public.game_events t where id=nextrow.id),'Source result publication or correction');
 end if;
end $$;
revoke all on function private.waug_recalculate(uuid) from public;

create function public.waug_result_action_v1(p_event uuid,p_action text,p_payload jsonb default '{}',p_reason text default null,p_revision integer default null) returns jsonb language plpgsql security definer set search_path='' as $$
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
revoke all on function public.waug_result_action_v1(uuid,text,jsonb,text,integer) from public,anon;
grant execute on function public.waug_result_action_v1(uuid,text,jsonb,text,integer) to authenticated;

create or replace function public.waug_admin_records_v1(p_entity text,p_sport uuid default null,p_offset integer default 0) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare g uuid; tab text; rows jsonb; filter text; cnt bigint; projection text; begin
 select id into g from public.multi_sport_games where slug='waug-2026';
 if not private.waug_can(g,'view',p_sport) then raise exception 'Operator access required for this sport'; end if;
 tab:=case p_entity when 'institutions' then 'game_institutions' when 'athletes' then 'game_athletes' when 'sports' then 'game_sports' when 'venues' then 'game_venues' when 'events' then 'game_events' when 'entries' then 'game_event_participants' when 'teams' then 'game_institution_sport_entries' when 'rosters' then 'game_athlete_sport_entries' when 'groups' then 'game_groups' when 'group_members' then 'game_group_members' when 'operators' then 'game_staff' when 'audit' then 'games_operations_audit' when 'imports' then 'games_import_jobs' else null end;
 if tab is null then raise exception 'Unsupported record type'; end if;
 if p_entity in ('operators','audit','imports') and not private.waug_can(g,'admin') then raise exception 'Games administrator required'; end if;
 filter:=case when p_entity in ('events','teams','rosters','groups','group_members') and p_sport is not null then ' and t.sport_id=$3' when p_entity='entries' and p_sport is not null then ' and exists(select 1 from public.game_events e where e.id=t.event_id and e.sport_id=$3)' else '' end;
 projection:=case p_entity when 'athletes' then 'to_jsonb(t)-array[''email'',''phone'',''medical_clearance_status'',''matric_number'',''student_id'',''verification_notes'',''date_of_birth'',''accreditation_code'',''checked_in_at'',''profile_locked_by'',''school_verified_by'',''faculty'',''department'',''level'']' when 'institutions' then 'to_jsonb(t)-array[''contact_email'',''contact_phone'',''delegation_head'',''review_notes'',''reviewed_by'',''claimed_by_user_id'']' else 'to_jsonb(t)' end;
 execute format('select coalesce(jsonb_agg(x),''[]''::jsonb) from (select %s as x from public.%I t where game_id=$1 %s order by created_at desc,id limit 100 offset $2) q',projection,tab,filter) into rows using g,greatest(p_offset,0),p_sport;
 execute format('select count(*) from public.%I t where game_id=$1 %s',tab,filter) into cnt using g,greatest(p_offset,0),p_sport;
 return jsonb_build_object('rows',rows,'total',cnt);
end $$;
revoke all on function public.waug_admin_records_v1(text,uuid,integer) from public,anon;
grant execute on function public.waug_admin_records_v1(text,uuid,integer) to authenticated;
