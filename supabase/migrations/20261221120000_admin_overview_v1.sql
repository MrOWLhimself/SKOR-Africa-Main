-- Admin overview v1: exact platform counts and the review inbox for /admin.
-- The old Command Centre counted rows from capped client lists (2,000 player
-- profiles when there are 14,000+), so its headline numbers were wrong.
-- Read-only. Admin-only (returns an error for everybody else).
-- Reverse: drop function if exists public.admin_overview_v1();

create or replace function public.admin_overview_v1()
returns jsonb
language plpgsql
stable
security definer
set search_path to ''
as $$
declare
  v_live text[] := array['live','ht','half time','halftime','in progress','in_progress','first half','second half','extra time','penalties','1h','2h','et'];
  v jsonb;
begin
  if not private.current_user_is_admin() then
    raise exception 'admin only' using errcode = '42501';
  end if;

  select jsonb_build_object(
    'generated_at', now(),
    'totals', jsonb_build_object(
      'competitions', (select count(*) from public.competitions),
      'tournaments', (select count(*) from public.tournaments),
      'tournaments_live', (select count(*) from public.tournaments where lower(coalesce(status,'')) = 'live'),
      'tournaments_open', (select count(*) from public.tournaments where lower(coalesce(status,'')) = 'open'),
      'matches', (select count(*) from public.matches where waug_event_id is null),
      'matches_completed', (select count(*) from public.matches where waug_event_id is null and lower(coalesce(status,'')) in ('completed','finished')),
      'matches_scheduled', (select count(*) from public.matches where waug_event_id is null and lower(coalesce(status,'')) = 'scheduled'),
      'matches_live', (select count(*) from public.matches where waug_event_id is null and lower(coalesce(status,'')) = any(v_live)),
      'matches_today', (select count(*) from public.matches where waug_event_id is null and match_date = (now() at time zone 'Africa/Lagos')::date),
      'matches_next7', (select count(*) from public.matches where waug_event_id is null and match_date > (now() at time zone 'Africa/Lagos')::date and match_date <= (now() at time zone 'Africa/Lagos')::date + 7),
      'goals', (select count(*) from public.match_events where event_type in ('goal','penalty_goal','penalty')),
      'teams', (select count(*) from public.teams),
      'clubs', (select count(*) from public.clubs),
      'clubs_claimed', (select count(*) from public.clubs where claim_status = 'claimed' or owner_user_id is not null),
      'player_profiles', (select count(*) from public.player_profiles),
      'player_profiles_public', (select count(*) from public.player_profiles where is_public is true),
      'tournament_players', (select count(*) from public.tournament_players),
      'users', (select count(*) from public.app_users),
      'users_new7', (select count(*) from public.app_users where created_at > now() - interval '7 days'),
      'followers', (select count(*) from public.tournament_followers),
      'newsletter', (select count(*) from public.newsletter_subscribers where lower(coalesce(status,'active')) not in ('unsubscribed','bounced')),
      'news_published', (select count(*) from public.blog_posts where lower(coalesce(status,'')) = 'published'),
      'news_7d', (select count(*) from public.blog_posts where lower(coalesce(status,'')) = 'published' and coalesce(published_at, created_at) > now() - interval '7 days'),
      'news_drafts', (select count(*) from public.blog_posts where lower(coalesce(status,'')) = 'draft'),
      'views_today', (select count(*) from public.page_views where created_at >= date_trunc('day', now() at time zone 'Africa/Lagos') at time zone 'Africa/Lagos'),
      'views_7d', (select count(*) from public.page_views where created_at > now() - interval '7 days'),
      'views_prev7d', (select count(*) from public.page_views where created_at > now() - interval '14 days' and created_at <= now() - interval '7 days'),
      'visitors_7d', (select count(distinct visitor_id) from public.page_views where created_at > now() - interval '7 days'),
      'payments_success', (select count(*) from public.payment_records where lower(coalesce(status,'')) = 'success'),
      'active_subscriptions', (select count(*) from public.organizer_subscriptions where lower(coalesce(status,'')) = 'active')
    ),
    'inbox', jsonb_build_object(
      'teams_pending', (select count(*) from public.teams where lower(coalesce(registration_status,'')) in ('pending','registered')),
      'player_verification', (select count(*) from public.player_verification_requests where lower(coalesce(status,'')) in ('pending','submitted','in_review')),
      'player_claims', (select count(*) from public.player_profile_claims where lower(coalesce(status,'')) in ('pending','submitted','in_review')),
      'player_movements', (select count(*) from public.club_player_movements where lower(coalesce(verification_status,'')) in ('pending','submitted','in_review')),
      'club_claims', (select count(*) from public.club_claims where lower(coalesce(status,'')) in ('pending','submitted','in_review')),
      'club_records', (select count(*) from public.club_external_verification_requests where lower(coalesce(status,'')) in ('pending','submitted','in_review')),
      'verification_requests', (select count(*) from public.verification_requests where lower(coalesce(status,'')) = 'pending'),
      'competition_leads', (select count(*) from public.competition_leads where lower(coalesce(status,'')) in ('new','pending','open')),
      'applications', (select count(*) from public.skor_applications where lower(coalesce(status,'')) in ('new','pending','submitted')),
      'data_corrections', (select count(*) from public.data_correction_requests where lower(coalesce(status,'')) in ('pending','open','submitted')),
      'print_orders', (select count(*) from public.cert_print_orders where lower(coalesce(status,'')) in ('pending','paid','processing')),
      'results_under_review', (select count(*) from public.matches where result_under_review is true),
      'news_flagged', (select count(*) from public.blog_posts where review_flag is not null and review_flag::text not in ('', 'false', 'null'))
    ),
    'recent_audit', coalesce((
      select jsonb_agg(a order by a.created_at desc)
      from (
        select id, action_type, entity_type, summary, performed_by_role, created_at
        from public.audit_logs
        order by created_at desc
        limit 8
      ) a
    ), '[]'::jsonb),
    'upcoming', coalesce((
      select jsonb_agg(m order by m.match_date, m.match_time)
      from (
        select id, home_team_name, away_team_name, match_date, match_time, status, tournament_id
        from public.matches
        where waug_event_id is null
          and match_date >= (now() at time zone 'Africa/Lagos')::date
          and lower(coalesce(status,'')) not in ('completed','finished','cancelled','postponed')
        order by match_date, match_time nulls last
        limit 6
      ) m
    ), '[]'::jsonb)
  ) into v;

  return v;
end;
$$;

revoke all on function public.admin_overview_v1() from public, anon;
grant execute on function public.admin_overview_v1() to authenticated;

comment on function public.admin_overview_v1() is 'Admin dashboard overview: exact counts, review inbox, recent audit, upcoming fixtures. Admin only.';
