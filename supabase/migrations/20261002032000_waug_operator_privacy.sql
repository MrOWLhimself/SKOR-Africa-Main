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
