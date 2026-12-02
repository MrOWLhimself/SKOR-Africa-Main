-- Coaches (active club staff with role 'coach') can view and download their club team's player passes and competition
-- cards. They cannot reissue passes: that stays with organisers and club managers.
create or replace function private.is_team_coach(p_team text) returns boolean
language sql stable security definer set search_path to '' as $$
  select auth.uid() is not null and exists (
    select 1 from public.teams t join public.club_roles cr on cr.club_id = t.club_id
    where t.id = p_team and cr.status = 'active' and lower(cr.role) in ('coach', 'head_coach', 'assistant_coach')
      and (cr.user_id = auth.uid()::text or lower(cr.user_email) = lower(nullif(auth.jwt()->>'email', ''))));
$$;
revoke execute on function private.is_team_coach(text) from public, anon, authenticated;

do $$ declare d text; o text; begin
  d := pg_get_functiondef('public.skor_team_passes(text,text)'::regprocedure);
  o := 'or (p_team_id is not null and private.can_manage_team(p_team_id))) then';
  if position('is_team_coach' in d) > 0 then return; end if;
  if position(o in d) = 0 then raise exception 'team passes check not found'; end if;
  d := replace(d, o, 'or (p_team_id is not null and (private.can_manage_team(p_team_id) or private.is_team_coach(p_team_id)))) then');
  d := replace(d, 'Organiser or club manager access required', 'Organiser, club manager or coach access required');
  execute d;
end $$;
