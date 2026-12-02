-- Phase 5 referee workflow verification fixes.
create or replace function private.phase5_assignment_active(p_status text)
returns boolean language sql immutable set search_path='' as $$
  select upper(coalesce(p_status,'')) in ('PENDING','ACCEPTED','ACTIVE','COMPLETED');
$$;

create or replace function private.phase5_user_has_assignment(p_match_id text,p_roles text[] default null,p_write boolean default false)
returns boolean language sql stable security definer set search_path='' as $$
  select exists(
    select 1 from public.match_assignments a
    where a.match_id=p_match_id
      and private.phase5_assignment_active(a.status)
      and (p_roles is null or private.phase5_role_normalize(a.role)=any(p_roles))
      and (a.user_id=auth.uid()::text or lower(coalesce(a.user_email,''))=lower(coalesce(auth.jwt()->>'email','')))
      and (not p_write or upper(coalesce(a.status,'')) in ('ACCEPTED','ACTIVE','COMPLETED'))
  );
$$;

create or replace function public.phase5_upsert_referee_report(p_match_id text,p_payload jsonb,p_submit boolean default false)
returns jsonb language plpgsql security definer set search_path='' as $$
declare m public.matches%rowtype; a public.match_assignments%rowtype; r public.referee_match_reports%rowtype; rid text; summary jsonb; new_status text; has_report boolean:=false;
begin
 if not private.phase5_can_referee_write(p_match_id) then raise exception 'Referee permission required'; end if;
 select * into m from public.matches where id=p_match_id; if not found then raise exception 'Match not found'; end if;
 select * into a from public.match_assignments where match_id=p_match_id and private.phase5_role_normalize(role)='REFEREE' and (user_id=auth.uid()::text or lower(coalesce(user_email,''))=lower(coalesce(auth.jwt()->>'email',''))) order by assigned_at desc limit 1;
 if not found and not (private.current_user_is_admin() or private.can_manage_tournament(m.tournament_id)) then raise exception 'Referee assignment not found'; end if;
 select * into r from public.referee_match_reports where match_id=p_match_id and (assignment_id=a.id or a.id is null) order by created_at desc limit 1 for update;
 has_report:=found;
 if has_report and upper(r.status) in ('SUBMITTED','ACCEPTED','LOCKED') then raise exception 'Report is not editable in current status'; end if;
 select jsonb_build_object(
  'goals',coalesce(jsonb_agg(to_jsonb(e)) filter(where e.event_type in ('goal','penalty_goal','own_goal')),'[]'::jsonb),
  'cards',coalesce(jsonb_agg(to_jsonb(e)) filter(where e.event_type in ('yellow_card','second_yellow_red','red_card')),'[]'::jsonb),
  'substitutions',coalesce(jsonb_agg(to_jsonb(e)) filter(where e.event_type='substitution'),'[]'::jsonb),
  'penalties',coalesce(jsonb_agg(to_jsonb(e)) filter(where e.event_type in ('penalty_awarded','penalty_goal','penalty_miss','penalty_saved')),'[]'::jsonb)
 ) into summary from public.match_events e where e.match_id=p_match_id and (e.status is null or lower(e.status) in ('approved','confirmed','verified','published'));
 new_status=case when p_submit then 'SUBMITTED' else case when has_report and upper(r.status)='RETURNED_FOR_CORRECTION' then 'RETURNED_FOR_CORRECTION' else 'DRAFT' end end;
 if not has_report then
  rid=gen_random_uuid()::text;
  if coalesce(a.referee_profile_id,p_payload->>'referee_profile_id') is null then raise exception 'Referee profile is required for report'; end if;
  insert into public.referee_match_reports(id,match_id,tournament_id,competition_id,referee_profile_id,assignment_id,final_home_score,final_away_score,yellow_cards,red_cards,penalties_awarded,incidents,disciplinary_notes,status,submitted_at,submitted_by,created_by,pitch_condition,weather,attendance,kickoff_delay_minutes,match_interruptions,protest_incident_notes,referee_comments,additional_notes,event_summary,updated_at)
  values(rid,p_match_id,m.tournament_id,m.competition_id,coalesce(a.referee_profile_id,p_payload->>'referee_profile_id'),a.id,m.home_score,m.away_score,(select count(*) from public.match_events where match_id=p_match_id and event_type='yellow_card'),(select count(*) from public.match_events where match_id=p_match_id and event_type in ('red_card','second_yellow_red')),(select count(*) from public.match_events where match_id=p_match_id and event_type='penalty_awarded'),p_payload->>'incidents',p_payload->>'disciplinary_notes',new_status,case when p_submit then now() else null end,case when p_submit then auth.uid() else null end,auth.uid(),p_payload->>'pitch_condition',p_payload->>'weather',nullif(p_payload->>'attendance','')::int,nullif(p_payload->>'kickoff_delay_minutes','')::int,p_payload->>'match_interruptions',p_payload->>'protest_incident_notes',p_payload->>'referee_comments',p_payload->>'additional_notes',summary,now()) returning * into r;
 else
  update public.referee_match_reports set final_home_score=m.home_score,final_away_score=m.away_score,yellow_cards=(select count(*) from public.match_events where match_id=p_match_id and event_type='yellow_card'),red_cards=(select count(*) from public.match_events where match_id=p_match_id and event_type in ('red_card','second_yellow_red')),penalties_awarded=(select count(*) from public.match_events where match_id=p_match_id and event_type='penalty_awarded'),incidents=coalesce(p_payload->>'incidents',incidents),disciplinary_notes=coalesce(p_payload->>'disciplinary_notes',disciplinary_notes),status=new_status,submitted_at=case when p_submit then now() else submitted_at end,submitted_by=case when p_submit then auth.uid() else submitted_by end,pitch_condition=coalesce(p_payload->>'pitch_condition',pitch_condition),weather=coalesce(p_payload->>'weather',weather),attendance=coalesce(nullif(p_payload->>'attendance','')::int,attendance),kickoff_delay_minutes=coalesce(nullif(p_payload->>'kickoff_delay_minutes','')::int,kickoff_delay_minutes),match_interruptions=coalesce(p_payload->>'match_interruptions',match_interruptions),protest_incident_notes=coalesce(p_payload->>'protest_incident_notes',protest_incident_notes),referee_comments=coalesce(p_payload->>'referee_comments',referee_comments),additional_notes=coalesce(p_payload->>'additional_notes',additional_notes),event_summary=summary,updated_at=now() where id=r.id returning * into r;
 end if;
 perform private.phase5_audit(p_match_id,case when p_submit then 'REFEREE_REPORT_SUBMITTED' else 'REFEREE_REPORT_SAVED' end,null,null,to_jsonb(r),'{}'); return to_jsonb(r);
end$$;
