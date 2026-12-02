create or replace function public.waug_admin_search_v1(p_entity text,p_sport uuid default null,p_offset integer default 0,p_search text default '',p_id uuid default null,p_result_state text default null) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare g uuid; tab text; rows jsonb; filter text; cnt bigint; projection text; begin
 select id into g from public.multi_sport_games where slug='waug-2026';
 if not private.waug_can(g,'view',p_sport) then raise exception 'Operator access required for this sport'; end if;
 tab:=case p_entity when 'institutions' then 'game_institutions' when 'athletes' then 'game_athletes' when 'sports' then 'game_sports' when 'venues' then 'game_venues' when 'events' then 'game_events' when 'entries' then 'game_event_participants' when 'teams' then 'game_institution_sport_entries' when 'rosters' then 'game_athlete_sport_entries' when 'groups' then 'game_groups' when 'group_members' then 'game_group_members' when 'operators' then 'game_staff' when 'audit' then 'games_operations_audit' when 'imports' then 'games_import_jobs' else null end;
 if length(coalesce(p_search,''))>100 then raise exception 'Search must be under 100 characters'; end if;
 if tab is null then raise exception 'Unsupported record type'; end if;
 if p_entity in ('operators','audit','imports') and not private.waug_can(g,'admin') then raise exception 'Games administrator required'; end if;
 filter:=case when p_entity in ('events','teams','rosters','groups','group_members') and p_sport is not null then ' and t.sport_id=$3' when p_entity='entries' and p_sport is not null then ' and exists(select 1 from public.game_events e where e.id=t.event_id and e.sport_id=$3)' else '' end;
 filter:=filter||' and ($4 is null or t.id=$4) and ($5='''' or coalesce(to_jsonb(t)->>''full_name'',to_jsonb(t)->>''title'',to_jsonb(t)->>''team_name'',to_jsonb(t)->>''name'',to_jsonb(t)->>''role'',to_jsonb(t)->>''action'',t.id::text) ilike ''%''||$5||''%'' or t.id::text=$5)';
 if p_entity='events' then filter:=filter||' and ($6 is null or t.verification_status=$6)'; end if;
 if p_entity='sports' then filter:=filter||' and private.waug_can(t.game_id,''view'',t.id)'; end if;
 projection:=case p_entity when 'athletes' then 'to_jsonb(t)-array[''email'',''phone'',''medical_clearance_status'',''matric_number'',''student_id'',''verification_notes'',''date_of_birth'',''accreditation_code'',''checked_in_at'',''profile_locked_by'',''school_verified_by'',''faculty'',''department'',''level'']' when 'institutions' then 'to_jsonb(t)-array[''contact_email'',''contact_phone'',''delegation_head'',''review_notes'',''reviewed_by'',''claimed_by_user_id'']' else 'to_jsonb(t)' end;
 execute format('select coalesce(jsonb_agg(x),''[]''::jsonb) from (select %s as x from public.%I t where game_id=$1 %s order by created_at desc,id limit 100 offset $2) q',projection,tab,filter) into rows using g,greatest(p_offset,0),p_sport,p_id,trim(coalesce(p_search,'')),p_result_state;
 execute format('select count(*) from public.%I t where game_id=$1 %s',tab,filter) into cnt using g,greatest(p_offset,0),p_sport,p_id,trim(coalesce(p_search,'')),p_result_state;
 return jsonb_build_object('rows',rows,'total',cnt);
end $$;
revoke all on function public.waug_admin_search_v1(text,uuid,integer,text,uuid,text) from public,anon;
grant execute on function public.waug_admin_search_v1(text,uuid,integer,text,uuid,text) to authenticated;

create function public.waug_operator_lookup_v1(p_search text) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare g uuid; result jsonb; begin
 select id into g from public.multi_sport_games where slug='waug-2026';
 if not private.waug_can(g,'admin') then raise exception 'Games administrator required'; end if;
 if length(trim(p_search))<3 or length(p_search)>254 then return '[]'::jsonb; end if;
 select coalesce(jsonb_agg(jsonb_build_object('id',u.id,'name',coalesce(a.full_name,u.raw_user_meta_data->>'full_name','SKOR account'),'email',u.email)),'[]'::jsonb) into result
 from auth.users u left join public.app_users a on a.id=u.id::text where lower(u.email)=lower(trim(p_search)) or u.id::text=trim(p_search);
 return result;
end $$;
revoke all on function public.waug_operator_lookup_v1(text) from public,anon;
grant execute on function public.waug_operator_lookup_v1(text) to authenticated;
