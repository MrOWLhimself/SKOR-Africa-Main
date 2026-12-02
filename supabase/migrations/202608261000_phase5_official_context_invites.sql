-- Phase 5 official-role context and invitation resend.
create or replace function public.phase5_get_match_official_context(p_match_id text)
returns jsonb language sql stable security definer set search_path='' as $$
select case when not private.phase5_can_read_match(p_match_id) then null else jsonb_build_object(
 'match',(select to_jsonb(m) from public.matches m where m.id=p_match_id),
 'lineup',public.get_official_locked_lineup(p_match_id),
 'participation',(select coalesce(jsonb_agg(to_jsonb(p) order by p.team_id,p.jersey_number),'[]'::jsonb) from public.match_player_participation p where p.match_id=p_match_id),
 'assignments',(select coalesce(jsonb_agg(to_jsonb(a) order by a.assigned_at),'[]'::jsonb) from public.match_assignments a where a.match_id=p_match_id),
 'events',(select coalesce(jsonb_agg(to_jsonb(e) order by e.minute,e.event_second,e.created_at),'[]'::jsonb) from public.match_events e where e.match_id=p_match_id and e.event_type in ('kickoff','goal','penalty_goal','own_goal','assist','yellow_card','second_yellow_red','red_card','substitution','penalty_awarded','penalty_miss','penalty_saved','half_time','second_half_start','extra_time_first_half','extra_time_second_half','suspended','resumed','abandoned','full_time')),
 'report',(select to_jsonb(r) from public.referee_match_reports r where r.match_id=p_match_id order by r.updated_at desc nulls last limit 1),
 'permissions',jsonb_build_object(
   'can_referee_write',private.phase5_can_referee_write(p_match_id),
   'can_commissioner_write',private.phase5_can_commissioner_write(p_match_id),
   'is_organizer',private.can_manage_tournament((select tournament_id from public.matches where id=p_match_id)),
   'roles',(select coalesce(jsonb_agg(private.phase5_role_normalize(a.role)),'[]'::jsonb) from public.match_assignments a where a.match_id=p_match_id and private.phase5_assignment_active(a.status) and (a.user_id=auth.uid()::text or lower(coalesce(a.user_email,''))=lower(coalesce(auth.jwt()->>'email',''))))
 )
) end;
$$;

create or replace function public.phase5_resend_assignment_invitation(p_assignment_id text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare a public.match_assignments%rowtype; m public.matches%rowtype;
begin
 select * into a from public.match_assignments where id=p_assignment_id for update; if not found then raise exception 'Assignment not found'; end if;
 select * into m from public.matches where id=a.match_id; if not (private.current_user_is_admin() or private.can_manage_tournament(m.tournament_id)) then raise exception 'Organizer permission required'; end if;
 if upper(coalesce(a.status,'')) not in ('PENDING','ACCEPTED') then raise exception 'Invitation cannot be resent in current status'; end if;
 update public.match_assignments set invitation_sent_at=now(),invitation_resend_count=coalesce(invitation_resend_count,0)+1 where id=a.id returning * into a;
 perform private.phase5_audit(a.match_id,'OFFICIAL_INVITATION_RESENT',null,null,to_jsonb(a),jsonb_build_object('assignment_id',a.id)); return to_jsonb(a);
end$$;
revoke execute on function public.phase5_resend_assignment_invitation(text) from public,anon;
grant execute on function public.phase5_resend_assignment_invitation(text) to authenticated;
