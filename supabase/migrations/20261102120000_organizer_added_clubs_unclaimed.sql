-- Clubs an organiser created while adding teams to their own competition were recorded with the organiser as
-- manager/owner, so they showed up as "my club" for the organiser. Such clubs belong to nobody until the real club claims them.
do $$
declare n_clubs int; n_teams int;
begin
  with org as (
    select distinct c.id club_id, tr.created_by::text org_id, lower(u.email) org_email
    from public.clubs c
    join public.teams t on t.club_id = c.id
    join public.tournaments tr on tr.id = t.tournament_id
    join auth.users u on u.id::text = tr.created_by::text
    where tr.created_by::text in (coalesce(c.manager_user_id::text,''), coalesce(c.owner_user_id::text,''))
       or lower(u.email) in (lower(coalesce(c.manager_email,'')), lower(coalesce(c.owner_email,'')))
  ), target as (
    select o.*, c.claim_status,
           (lower(coalesce(c.claim_status,'')) = 'claimed' and coalesce(c.owner_user_id::text,'') <> o.org_id
              and lower(coalesce(c.owner_email,'')) <> o.org_email and (c.owner_user_id is not null or c.owner_email is not null)) real_owner,
           (lower(coalesce(c.claim_status,'')) = 'claimed' and (coalesce(c.owner_user_id::text,'') = o.org_id or lower(coalesce(c.owner_email,'')) = o.org_email)) organiser_owns
    from org o join public.clubs c on c.id = o.club_id
  )
  update public.clubs c set
    manager_user_id = case when c.manager_user_id::text = t.org_id then null else c.manager_user_id end,
    manager_email   = case when lower(c.manager_email) = t.org_email then null else c.manager_email end,
    owner_user_id   = case when t.real_owner then c.owner_user_id when c.owner_user_id::text = t.org_id then null else c.owner_user_id end,
    owner_email     = case when t.real_owner then c.owner_email when lower(c.owner_email) = t.org_email then null else c.owner_email end,
    claim_status    = case when t.real_owner then c.claim_status else 'unclaimed' end
  from target t
  where c.id = t.club_id and not t.organiser_owns; -- a club the organiser genuinely claimed is left alone
  get diagnostics n_clubs = row_count;

  -- Teams in the organiser's own competition listed the organiser as team manager.
  update public.teams t set
    manager_user_id = case when t.manager_user_id::text = tr.created_by::text then null else t.manager_user_id end,
    manager_email   = case when lower(t.manager_email) = lower(u.email) then null else t.manager_email end
  from public.tournaments tr join auth.users u on u.id::text = tr.created_by::text
  where tr.id = t.tournament_id and t.club_id is not null
    and (t.manager_user_id::text = tr.created_by::text or lower(t.manager_email) = lower(u.email));
  get diagnostics n_teams = row_count;
  raise notice 'clubs released: %, teams cleared: %', n_clubs, n_teams;
end $$;

-- Workspace home (used by the dashboards and the switcher): clubs use the same rule as My Club; organiser also
-- counts staff access and standalone tournaments.
create or replace function public.get_my_workspace_home()
returns jsonb language sql stable security definer set search_path to '' as $function$
  select jsonb_build_object(
    'preferred', (select to_jsonb(w) from public.user_workspace_preferences w where w.user_id = auth.uid()),
    'player', (select jsonb_build_object('id', p.id, 'slug', p.public_slug, 'name', p.full_name) from public.player_profiles p
               where p.user_id = auth.uid()::text or p.created_by = auth.uid() limit 1),
    'clubs', coalesce((select jsonb_agg(x || jsonb_build_object('plan', e.plan_key))
               from jsonb_array_elements(public.skor_my_clubs()) x
               left join public.club_entitlements e on e.club_id = x->>'id'), '[]'::jsonb),
    'organizer', exists (select 1 from public.competitions c where c.created_by = auth.uid())
              or exists (select 1 from public.tournaments t where t.created_by::text = auth.uid()::text)
              or exists (select 1 from public.competition_access a where a.user_id::text = auth.uid()::text
                           or lower(a.email) = private.phase2_current_email()),
    'newsroom', exists (select 1 from public.app_users n where n.id = auth.uid()::text and lower(coalesce(n.role,'')) in ('newsroom','newsroom_admin','editor')),
    'admin', private.current_user_is_admin()
  );
$function$;
