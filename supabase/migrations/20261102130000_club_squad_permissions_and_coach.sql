-- 1) "Save coach" wrote team_registrations.season_coach_name, which did not exist.
alter table public.team_registrations add column if not exists season_coach_name text;

-- 2) A club's manager could not add players to their own competition squad: the team rule ignored the team's club.
create or replace function private.can_manage_team(target_team_id text)
returns boolean language sql stable security definer set search_path to '' as $function$
  select private.current_user_is_admin() or exists (
    select 1 from public.teams t
    where t.id = target_team_id and (
      t.manager_user_id = auth.uid()::text
      or lower(t.manager_email) = lower(coalesce(auth.jwt()->>'email', ''))
      or t.created_by = auth.uid()
      or private.can_manage_tournament(t.tournament_id)
      or (t.club_id is not null and private.can_manage_club(t.club_id))
    )
  );
$function$;

-- 3) Registrations an organiser filed for clubs in their own competition listed the organiser as the club's manager.
update public.team_registrations r set
  manager_user_id = case when r.manager_user_id::text = tr.created_by::text then null else r.manager_user_id end,
  manager_email   = case when lower(r.manager_email) = lower(u.email) then null else r.manager_email end
from public.tournaments tr join auth.users u on u.id::text = tr.created_by::text
where tr.id = r.tournament_id and r.club_id is not null
  and (r.manager_user_id::text = tr.created_by::text or lower(r.manager_email) = lower(u.email))
  and exists (select 1 from public.clubs c where c.id = r.club_id
              and coalesce(c.owner_user_id,'') <> tr.created_by::text and lower(coalesce(c.owner_email,'')) <> lower(u.email));

notify pgrst, 'reload schema';
