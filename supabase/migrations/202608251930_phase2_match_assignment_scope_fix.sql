-- Match-specific operational writes require an active assignment.
-- Competition authority remains valid only for organizer-level match permissions.
create or replace function private.phase2_has_match_permission(p_match_id text, p_permission text)
returns boolean language sql stable security definer set search_path = '' as $$
  select private.current_user_is_admin()
    or exists (
      select 1 from public.matches m
      where m.id=p_match_id
        and m.competition_id is not null
        and p_permission in ('match.read','fixtures.read','fixtures.manage','match.manage','officials.assign','officials.read','lineups.review','reports.review','documents.read','documents.generate','verification.approve')
        and private.phase2_has_competition_permission(m.competition_id,p_permission)
    )
    or exists (
      select 1 from public.match_assignments ma
      where ma.match_id=p_match_id
        and lower(coalesce(ma.status,'active')) in ('accepted','active')
        and (ma.user_id=auth.uid()::text or lower(ma.user_email)=private.phase2_current_email())
        and private.phase2_role_has_permission('match',ma.role,p_permission,ma.permissions)
    );
$$;
