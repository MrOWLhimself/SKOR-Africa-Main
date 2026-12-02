-- My Club hub.
-- 1) One complete rule for who manages a club. The old rule missed clubs.manager_user_id, owner_email and
--    approved club claims (40 clubs had a manager who could not see or edit their club).
create or replace function private.can_manage_club(target_club_id text)
returns boolean language sql stable security definer set search_path to '' as $function$
  select private.current_user_is_admin() or exists (
    select 1 from public.clubs c where c.id = target_club_id and (
      c.owner_user_id = (select auth.uid())::text
      or c.manager_user_id::text = (select auth.uid())::text
      or lower(c.manager_email) = lower(nullif((select auth.jwt()->>'email'), ''))
      or lower(c.owner_email) = lower(nullif((select auth.jwt()->>'email'), ''))
    )
  ) or exists (
    select 1 from public.club_roles cr where cr.club_id = target_club_id
      and cr.status = 'active'
      and (cr.user_id = (select auth.uid())::text or lower(cr.user_email) = lower(nullif((select auth.jwt()->>'email'), '')))
      and lower(cr.role) in ('owner','manager','admin')
  ) or exists (
    select 1 from public.club_claims cl where cl.club_id = target_club_id and lower(cl.status) = 'approved'
      and (cl.claimant_user_id::text = (select auth.uid())::text or lower(cl.claimant_email) = lower(nullif((select auth.jwt()->>'email'), '')))
  );
$function$;

-- 2) Clubs the signed-in user manages (or coaches).
create or replace function public.skor_my_clubs()
returns jsonb language sql stable security definer set search_path to '' as $function$
  with me as (select (select auth.uid())::text uid, lower(nullif((select auth.jwt()->>'email'), '')) email),
  ids as (
    select c.id, 'owner' role from public.clubs c, me where c.owner_user_id = me.uid or lower(c.owner_email) = me.email
    union select c.id, 'manager' from public.clubs c, me where c.manager_user_id::text = me.uid or lower(c.manager_email) = me.email
    union select cr.club_id, lower(cr.role) from public.club_roles cr, me where cr.status = 'active' and (cr.user_id = me.uid or lower(cr.user_email) = me.email)
    union select cl.club_id, 'manager' from public.club_claims cl, me where lower(cl.status) = 'approved' and (cl.claimant_user_id::text = me.uid or lower(cl.claimant_email) = me.email)
  )
  select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'name', c.name, 'slug', c.slug, 'logo_url', c.logo_url, 'short_name', c.short_name,
           'role', (select min(i.role) from ids i where i.id = c.id)) order by c.name), '[]'::jsonb)
  from public.clubs c where c.id in (select id from ids) and (select auth.uid()) is not null;
$function$;

-- 3) Everything the hub shows for one club, in one call.
create or replace function public.skor_club_hub(p_club_id text)
returns jsonb language plpgsql stable security definer set search_path to '' as $function$
declare team_ids text[]; can_edit boolean; is_staff boolean;
begin
  if (select auth.uid()) is null then raise exception 'Sign in required' using errcode='42501'; end if;
  can_edit := private.can_manage_club(p_club_id);
  is_staff := can_edit or exists (select 1 from public.club_roles cr where cr.club_id = p_club_id and cr.status = 'active'
      and (cr.user_id = (select auth.uid())::text or lower(cr.user_email) = lower(nullif((select auth.jwt()->>'email'), ''))));
  if not is_staff then raise exception 'You do not manage this club' using errcode='42501'; end if;
  select coalesce(array_agg(t.id), '{}') into team_ids from public.teams t where t.club_id = p_club_id;
  return jsonb_build_object(
    'can_edit', can_edit,
    'club', (select jsonb_build_object('id', c.id, 'name', c.name, 'slug', c.slug, 'logo_url', c.logo_url, 'short_name', c.short_name,
               'manager_name', c.manager_name, 'manager_email', c.manager_email, 'claim_status', c.claim_status) from public.clubs c where c.id = p_club_id),
    'squad', coalesce((select jsonb_agg(jsonb_build_object('id', tp.id, 'display_name', tp.display_name, 'jersey_number', tp.jersey_number, 'position', tp.position,
               'status', tp.status, 'photo_url', tp.photo_url, 'has_phone', nullif(tp.player_phone, '') is not null, 'profile_id', tp.profile_id,
               'goals', coalesce(tp.goals, 0), 'appearances', coalesce(tp.appearances, 0))
               order by (lower(coalesce(tp.status, 'active')) in ('released','inactive','left')), tp.jersey_number nulls last, tp.display_name)
             from public.team_players tp where tp.club_id = p_club_id or tp.team_id = p_club_id), '[]'::jsonb),
    'competitions', coalesce((select jsonb_agg(jsonb_build_object('team_id', t.id, 'team_name', t.name, 'tournament_id', t.tournament_id,
               'tournament_name', tr.name, 'tournament_slug', tr.slug, 'tournament_status', tr.status, 'logo_url', tr.logo_url, 'start_date', tr.start_date,
               'registration_status', t.registration_status, 'payment_status', t.payment_status,
               'squad_count', (select count(*) from public.tournament_players x where x.team_id = t.id
                                 and lower(coalesce(x.registration_status, x.status, '')) not in ('withdrawn','rejected','released')),
               'standing', (select jsonb_build_object('rank', s.rank_position, 'points', s.points, 'played', s.played, 'won', s.won, 'drawn', s.drawn, 'lost', s.lost, 'group', s.group_name)
                              from public.standings s where s.team_id = t.id order by s.played desc nulls last limit 1))
               order by tr.start_date desc nulls last)
             from public.teams t left join public.tournaments tr on tr.id = t.tournament_id where t.club_id = p_club_id), '[]'::jsonb),
    'upcoming', coalesce((select jsonb_agg(row_to_json(z)::jsonb order by z.match_date, z.match_time) from (
               select m.id, m.match_date, m.match_time, m.venue, m.status, m.tournament_id, tr.name tournament_name,
                      case when m.home_team_id = any(team_ids) then m.home_team_id else m.away_team_id end team_id,
                      case when m.home_team_id = any(team_ids) then 'home' else 'away' end side,
                      case when m.home_team_id = any(team_ids) then m.away_team_name else m.home_team_name end opponent,
                      (select ls.status from public.match_lineup_submissions ls where ls.match_id = m.id
                         and ls.team_id = case when m.home_team_id = any(team_ids) then m.home_team_id else m.away_team_id end
                         order by ls.updated_at desc nulls last limit 1) lineup_status
                 from public.matches m left join public.tournaments tr on tr.id = m.tournament_id
                where (m.home_team_id = any(team_ids) or m.away_team_id = any(team_ids))
                  and lower(coalesce(m.status, '')) not in ('completed','finished','ended','full_time','cancelled','canceled','postponed','abandoned')
                  and (m.match_date is null or m.match_date >= current_date - 1)
                order by m.match_date nulls last, m.match_time limit 12) z), '[]'::jsonb),
    'results', coalesce((select jsonb_agg(row_to_json(z)::jsonb order by z.match_date desc, z.match_time desc) from (
               select m.id, m.match_date, m.match_time, m.status, tr.name tournament_name,
                      case when m.home_team_id = any(team_ids) then 'home' else 'away' end side,
                      case when m.home_team_id = any(team_ids) then m.away_team_name else m.home_team_name end opponent,
                      case when m.home_team_id = any(team_ids) then m.home_score else m.away_score end goals_for,
                      case when m.home_team_id = any(team_ids) then m.away_score else m.home_score end goals_against
                 from public.matches m left join public.tournaments tr on tr.id = m.tournament_id
                where (m.home_team_id = any(team_ids) or m.away_team_id = any(team_ids))
                  and lower(coalesce(m.status, '')) in ('completed','finished','ended','full_time')
                order by m.match_date desc nulls last, m.match_time desc limit 10) z), '[]'::jsonb),
    'staff', coalesce((select jsonb_agg(jsonb_build_object('id', cr.id, 'name', cr.invited_name, 'email', cr.user_email, 'role', cr.role, 'status', cr.status) order by cr.role, cr.created_at)
             from public.club_roles cr where cr.club_id = p_club_id and lower(coalesce(cr.status, 'active')) in ('active','pending')), '[]'::jsonb),
    'open_competitions', coalesce((select jsonb_agg(jsonb_build_object('id', tr.id, 'name', tr.name, 'slug', tr.slug, 'start_date', tr.start_date, 'logo_url', tr.logo_url,
               'fee', tr.registration_fee, 'city', tr.location_city, 'state', tr.location_state, 'sport', tr.sport) order by tr.start_date nulls last)
             from public.tournaments tr where tr.registration_open and tr.is_public
               and lower(coalesce(tr.status, '')) not in ('ended','completed','cancelled','canceled','archived')
               and not exists (select 1 from public.teams t where t.tournament_id = tr.id and t.club_id = p_club_id)), '[]'::jsonb)
  );
end $function$;

revoke all on function public.skor_my_clubs() from public, anon;
revoke all on function public.skor_club_hub(text) from public, anon;
grant execute on function public.skor_my_clubs() to authenticated;
grant execute on function public.skor_club_hub(text) to authenticated;
