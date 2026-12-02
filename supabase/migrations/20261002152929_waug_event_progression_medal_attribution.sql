alter table public.game_events add column qualification_event_id uuid references public.game_events(id);
alter table public.game_events add column qualification_places integer check(qualification_places between 1 and 500);
alter table public.game_event_participants add column qualified_from_event_id uuid references public.game_events(id);
create index waug_qualified_entries_source_idx on public.game_event_participants(qualified_from_event_id) where qualified_from_event_id is not null;
create table private.waug_medal_athletes(medal_id uuid not null references public.game_medals(id) on delete cascade,athlete_id uuid not null references public.game_athletes(id),primary key(medal_id,athlete_id));
alter table private.waug_medal_athletes enable row level security;
revoke all on private.waug_medal_athletes from public,anon,authenticated;

-- Safe, typed extensions for individual/race/doubles results.
create function private.waug_extended_result_guard() returns trigger language plpgsql security definer set search_path='' as $$
declare p jsonb;x jsonb;v numeric;member uuid;dest public.game_events%rowtype;begin
 if not private.is_waug_game(new.game_id) then return new;end if;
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
 return new;
end$$;
create trigger zz_waug_extended_result_guard before insert or update on public.game_events for each row execute function private.waug_extended_result_guard();
revoke all on function private.waug_extended_result_guard() from public,anon,authenticated;

create function private.waug_recalculate_extensions(p_event uuid) returns void language plpgsql security definer set search_path='' as $$
declare e public.game_events%rowtype;dest public.game_events%rowtype;p jsonb;mid uuid;before_row jsonb;begin
 select * into e from public.game_events where id=p_event;
 if not private.is_waug_game(e.game_id) then raise exception 'WAUG event required';end if;
 for p in select value from jsonb_array_elements(coalesce(e.score_detail->'performances','[]')) where value?'member_ids' loop
 select id into mid from public.game_medals where event_id=e.id and institution_id=(p->>'institution_id')::uuid and athlete_id is null and medal=p->>'medal';
 if mid is not null then insert into private.waug_medal_athletes(medal_id,athlete_id) select mid,value::uuid from jsonb_array_elements_text(p->'member_ids') on conflict do nothing;end if;
 end loop;
 if e.qualification_event_id is not null then
 select * into dest from public.game_events where id=e.qualification_event_id for update;
 if dest.status not in('scheduled','upcoming') or dest.verification_status not in('draft','corrected') then raise exception 'The next round has started. Resolve its result before correcting qualification';end if;
 before_row:=(select coalesce(jsonb_agg(to_jsonb(ep)),'[]') from public.game_event_participants ep where qualified_from_event_id=e.id);
 delete from public.game_event_participants where qualified_from_event_id=e.id;
 if e.verification_status='official' and e.published_at is not null then
 for p in select value from jsonb_array_elements(coalesce(e.score_detail->'performances','[]')) where coalesce(value->>'status_code','OK')='OK' and (value->>'position')::int between 1 and e.qualification_places loop
 if nullif(p->>'athlete_id','') is null then raise exception 'Heat qualification requires athlete performances';end if;
 if not exists(select 1 from public.game_event_participants where event_id=dest.id and athlete_id=(p->>'athlete_id')::uuid) then
 insert into public.game_event_participants(game_id,event_id,institution_id,athlete_id,bib_number,qualified_from_event_id) select e.game_id,dest.id,a.institution_id,a.id,ep.bib_number,e.id from public.game_athletes a join public.game_event_participants ep on ep.athlete_id=a.id and ep.event_id=e.id where a.id=(p->>'athlete_id')::uuid;
 end if;
 end loop;
 end if;
 perform private.waug_audit(e.game_id,'entries',dest.id,'qualification_recalculation',before_row,(select coalesce(jsonb_agg(to_jsonb(ep)),'[]') from public.game_event_participants ep where qualified_from_event_id=e.id),'Confirmed qualifying positions from official result');
 end if;
 -- Bracket winners become actual next-round entries, with a retractable source.
 if e.next_event_id is not null and e.winner_athlete_id is not null then
 delete from public.game_event_participants where qualified_from_event_id=e.id;
 if e.verification_status='official' and e.published_at is not null and not exists(select 1 from public.game_event_participants where event_id=e.next_event_id and athlete_id=e.winner_athlete_id) then
 insert into public.game_event_participants(game_id,event_id,institution_id,athlete_id,qualified_from_event_id) select e.game_id,e.next_event_id,a.institution_id,a.id,e.id from public.game_athletes a where a.id=e.winner_athlete_id;
 end if;
 end if;
end$$;
revoke all on function private.waug_recalculate_extensions(uuid) from public,anon,authenticated;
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
   if nullif(x->>'status_code','') is not null and x->>'status_code' not in ('OK','DNS','DNF','DQ','NM','NH') then raise exception 'Invalid performance status'; end if;
   if nullif(x->>'medal','') is not null and (not e.is_medal_event or x->>'medal' not in ('gold','silver','bronze')) then raise exception 'Medal supplied for an invalid or non-medal event'; end if;
   if nullif(x->>'position','') is not null and (x->>'position')::integer<1 then raise exception 'Position must be positive'; end if;
  end loop;
  if exists(select 1 from jsonb_array_elements(coalesce(p_payload->'performances','[]')) perf group by coalesce(perf->>'athlete_id',perf->>'institution_id') having count(*)>1) then raise exception 'Duplicate participant performance'; end if;
  if p_payload->>'home_score' is not null and (p_payload->>'home_score')::numeric<0 or p_payload->>'away_score' is not null and (p_payload->>'away_score')::numeric<0 then raise exception 'Scores cannot be negative'; end if;
  update public.game_events set home_score=nullif(p_payload->>'home_score','')::numeric,away_score=nullif(p_payload->>'away_score','')::numeric,result_text=nullif(p_payload->>'result_text',''),result_method=nullif(p_payload->>'result_method',''),
  score_detail=jsonb_build_object('performances',coalesce(p_payload->'performances','[]'),'units',coalesce(p_payload->'units','[]'),'statistics',coalesce(p_payload->'statistics','{}'),'shootout',coalesce(p_payload->'shootout','{}')),
  winner_athlete_id=coalesce(nullif(p_payload->>'winner_athlete_id','')::uuid,(select nullif(perf->>'athlete_id','')::uuid from jsonb_array_elements(coalesce(p_payload->'performances','[]')) perf where perf->>'position'='1' and coalesce(perf->>'status_code','OK')='OK' limit 1)),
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

CREATE OR REPLACE FUNCTION private.waug_result_quality_guard()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare expected uuid;begin
 if not private.is_waug_game(new.game_id) then return new;end if;
 if new.winner_institution_id is not null and not exists(select 1 from public.game_event_participants where event_id=new.id and institution_id=new.winner_institution_id) then raise exception 'Winner must be an entered participant';end if;
 if new.winner_athlete_id is not null and not exists(select 1 from public.game_event_participants where event_id=new.id and athlete_id=new.winner_athlete_id) then raise exception 'Winner must be an entered athlete';end if;
 if new.event_type='team' and new.home_score is not null and new.away_score is not null then
 expected:=case when new.home_score>new.away_score then new.home_institution_id when new.away_score>new.home_score then new.away_institution_id else null end;
 if new.winner_institution_id is distinct from expected and coalesce(new.result_method,'') not in ('walkover','disqualification','penalty_shootout') then raise exception 'Winner does not match the entered score';end if;
 end if;
 if new.verification_status='official' and new.published_at is not null then
  if new.status<>'completed' then raise exception 'Only completed events can be published';end if;
  if new.event_type='team' and (new.home_score is null or new.away_score is null or new.home_institution_id is null or new.away_institution_id is null) then raise exception 'Team results require both institutions and scores';end if;
  if exists(select 1 from public.game_event_participants ep join public.game_athletes a on a.id=ep.athlete_id where ep.event_id=new.id and a.registration_status<>'approved') then raise exception 'Confirm athlete registration before publishing a result';end if;
  if new.is_medal_event and not exists(select 1 from jsonb_array_elements(coalesce(new.score_detail->'performances','[]')) p where nullif(p->>'medal','') is not null) then raise exception 'Medal event requires its approved podium before publication';end if;
 end if;
 return new;
end$function$;

CREATE OR REPLACE FUNCTION private.waug_recalculate(p_event uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare e public.game_events%rowtype; s public.game_sports%rowtype; x jsonb; inst uuid; ath uuid; medal text; nextrow public.game_events%rowtype; win_points numeric; draw_points numeric; loss_points numeric; begin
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
  if s.scoring_mode='sets' and s.best_of_default=5 and s.rules ?& array['points_win_3_2','points_loss_2_3','points_win_3_0_or_3_1','points_loss_0_3_or_1_3'] then
   win_points:=(s.rules->>'points_win_3_0_or_3_1')::numeric;loss_points:=(s.rules->>'points_loss_0_3_or_1_3')::numeric;draw_points:=0;
  elsif s.rules ?& array['points_win','points_draw','points_loss'] then
   win_points:=(s.rules->>'points_win')::numeric;draw_points:=(s.rules->>'points_draw')::numeric;loss_points:=(s.rules->>'points_loss')::numeric;
  else raise exception 'Confirm the sport standings points rules before publishing group results'; end if;
  delete from public.game_group_standings where group_id=e.group_id;
  insert into public.game_group_standings(game_id,sport_id,group_id,institution_id,played,won,drawn,lost,points_for,points_against,sets_for,sets_against,table_points)
  select e.game_id,e.sport_id,e.group_id,m.institution_id,count(r.id),count(r.id) filter(where r.winner_institution_id=m.institution_id),count(r.id) filter(where (r.result_method in ('draw','tie') or (r.winner_institution_id is null and r.home_score=r.away_score))),count(r.id) filter(where r.winner_institution_id is not null and r.winner_institution_id<>m.institution_id),
  coalesce(sum(case when r.home_institution_id=m.institution_id then r.home_score else r.away_score end),0),coalesce(sum(case when r.home_institution_id=m.institution_id then r.away_score else r.home_score end),0),
  coalesce(sum(case when r.home_institution_id=m.institution_id then r.home_score else r.away_score end),0),coalesce(sum(case when r.home_institution_id=m.institution_id then r.away_score else r.home_score end),0),
  coalesce(sum(case when r.id is null then 0 when r.winner_institution_id=m.institution_id then case when s.rules ? 'points_win_3_2' and greatest(r.home_score,r.away_score)=3 and least(r.home_score,r.away_score)=2 then (s.rules->>'points_win_3_2')::numeric else win_points end when (r.result_method in ('draw','tie') or (r.winner_institution_id is null and r.home_score=r.away_score)) then draw_points else case when s.rules ? 'points_loss_2_3' and greatest(r.home_score,r.away_score)=3 and least(r.home_score,r.away_score)=2 then (s.rules->>'points_loss_2_3')::numeric else loss_points end end),0)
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
perform private.waug_recalculate_extensions(e.id);
end $function$;

do $$declare f text;begin
 f:=pg_get_functiondef('public.waug_save_record_v1(text,jsonb,uuid)'::regprocedure);
 f:=replace(f,'[''sport_id'',''title'',''event_type'',''category'',''gender'',''stage'',''event_date'',''start_time'',''venue_id'',''venue_area'',''home_institution_id'',''away_institution_id'',''home_athlete_id'',''away_athlete_id'',''home_name'',''away_name'',''is_medal_event'',''medal_mode'',''group_id'',''next_event_id'',''next_slot'',''best_of'',''scoring_mode'']','[''sport_id'',''title'',''event_type'',''category'',''gender'',''stage'',''event_date'',''start_time'',''venue_id'',''venue_area'',''home_institution_id'',''away_institution_id'',''home_athlete_id'',''away_athlete_id'',''home_name'',''away_name'',''is_medal_event'',''medal_mode'',''group_id'',''next_event_id'',''next_slot'',''best_of'',''scoring_mode'',''qualification_event_id'',''qualification_places'']');
 execute f;
end$$;
do $$declare f text;begin
 f:=pg_get_functiondef('public.waug_athlete_statistics_v1(uuid,uuid,uuid)'::regprocedure);
 f:=replace(f,'where m.athlete_id=a.id and m.sport_id=s.id','where (m.athlete_id=a.id or exists(select 1 from private.waug_medal_athletes member where member.medal_id=m.id and member.athlete_id=a.id)) and m.sport_id=s.id');execute f;
end$$;
