create function public.waug_import_preview_v1(p_entity text,p_rows jsonb,p_file text default null) returns jsonb language plpgsql security definer set search_path='' as $$
declare g uuid; r jsonb; errs jsonb:='[]'; n integer:=0; job uuid; begin
 select id into g from public.multi_sport_games where slug='waug-2026';
 if not private.waug_can(g,'admin') then raise exception 'Games administrator required for imports'; end if;
 if p_entity not in ('institutions','athletes','sports','venues','events','entries','teams','rosters','groups','group_members') or jsonb_typeof(p_rows)<>'array' or jsonb_array_length(p_rows) not between 1 and 500 then raise exception 'Import must contain 1-500 rows of a supported record type'; end if;
 if octet_length(p_rows::text)>2000000 then raise exception 'Import is too large'; end if;
 begin
  for r in select value from jsonb_array_elements(p_rows) loop
   n:=n+1;
   begin perform public.waug_save_record_v1(p_entity,r);
   exception when others then errs:=errs||jsonb_build_array(jsonb_build_object('row',n,'message',sqlerrm)); end;
  end loop;
  -- Validation exercises all constraints and identity resolution, then rolls back every trial write.
  raise exception using errcode='W0001',message='preview rollback';
 exception when sqlstate 'W0001' then null; end;
 insert into public.games_import_jobs(game_id,entity_type,file_name,rows,validation,status,created_by) values(g,p_entity,left(p_file,200),p_rows,errs,case when jsonb_array_length(errs)=0 then 'preview' else 'invalid' end,auth.uid()) returning id into job;
 perform private.waug_audit(g,'imports',job,'preview',null,jsonb_build_object('type',p_entity,'rows',n,'errors',errs),null);
 return jsonb_build_object('id',job,'rows',n,'errors',errs,'valid',n-jsonb_array_length(errs));
end $$;
create function public.waug_import_commit_v1(p_import uuid) returns jsonb language plpgsql security definer set search_path='' as $$
declare b public.games_import_jobs%rowtype; r jsonb; n integer:=0; begin
 select * into b from public.games_import_jobs where id=p_import for update;
 if not found or not private.waug_can(b.game_id,'admin') then raise exception 'Games administrator required'; end if;
 if b.status<>'preview' or jsonb_array_length(b.validation)>0 then raise exception 'Import has errors or has already been committed'; end if;
 for r in select value from jsonb_array_elements(b.rows) loop perform public.waug_save_record_v1(b.entity_type,r); n:=n+1; end loop;
 update public.games_import_jobs set status='committed',committed_at=now() where id=b.id;
 perform private.waug_audit(b.game_id,'imports',b.id,'commit',jsonb_build_object('status',b.status),jsonb_build_object('status','committed','rows',n),null);
 return jsonb_build_object('committed',n);
end $$;
revoke all on function public.waug_import_preview_v1(text,jsonb,text),public.waug_import_commit_v1(uuid) from public,anon;
grant execute on function public.waug_import_preview_v1(text,jsonb,text),public.waug_import_commit_v1(uuid) to authenticated;

create function public.waug_operations_snapshot_v1(p_sport uuid default null) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare g uuid; today date:=(now() at time zone 'Africa/Lagos')::date; begin
 select id into g from public.multi_sport_games where slug='waug-2026';
 if not private.waug_can(g,'view',p_sport) then raise exception 'Operator access required'; end if;
 return jsonb_build_object(
 'counts',jsonb_build_object('institutions',(select count(*) from public.game_institutions where game_id=g),'athletes',(select count(*) from public.game_athletes where game_id=g),'sports',(select count(*) from public.game_sports where game_id=g and (p_sport is null or id=p_sport))),
 'events',(select jsonb_build_object('today',count(*) filter(where event_date=today),'completed',count(*) filter(where status='completed'),'live',count(*) filter(where status='live'),'submitted',count(*) filter(where verification_status='submitted'),'verified',count(*) filter(where verification_status='verified'),'official',count(*) filter(where verification_status='official' and published_at is not null),'corrections',count(*) filter(where verification_status in ('corrected','under_review')),'medal_events_today',count(*) filter(where event_date=today and is_medal_event),'missing_venue',count(*) filter(where venue_id is null),'missing_result',count(*) filter(where status='completed' and result_text is null and home_score is null and coalesce(jsonb_array_length(score_detail->'performances'),0)=0),'missing_medals',count(*) filter(where is_medal_event and verification_status='official' and published_at is not null and not exists(select 1 from public.game_medals m where m.event_id=e.id)),'overdue_verification',count(*) filter(where verification_status='submitted' and submitted_at<now()-interval '2 hours'),'configured',count(*),'sports_active_today',count(distinct sport_id) filter(where event_date=today)) from public.game_events e where game_id=g and (p_sport is null or sport_id=p_sport)),
 'workflow_metrics',(select jsonb_build_object('submitted_actions',count(*) filter(where action='submit'),'verified_actions',count(*) filter(where action='verify'),'publication_actions',count(*) filter(where action='publish'),'correction_actions',count(*) filter(where action='correction'),'average_submission_to_verification_seconds',avg(extract(epoch from ((after_value->>'verified_at')::timestamptz-(after_value->>'submitted_at')::timestamptz))) filter(where action='verify'),'average_verification_to_publication_seconds',avg(extract(epoch from ((after_value->>'published_at')::timestamptz-(after_value->>'verified_at')::timestamptz))) filter(where action='publish')) from public.games_operations_audit a where game_id=g and (p_sport is null or after_value->>'sport_id'=p_sport::text)),
 'usage_metrics',null,'uptime_metrics',null);
end $$;
revoke all on function public.waug_operations_snapshot_v1(uuid) from public,anon;
grant execute on function public.waug_operations_snapshot_v1(uuid) to authenticated;
