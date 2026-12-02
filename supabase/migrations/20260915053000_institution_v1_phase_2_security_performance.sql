-- Phase 2 security and index certification.

revoke execute on function public.bulk_create_institution_units(uuid,jsonb) from anon;
revoke execute on function public.can_manage_institution_competition(text) from anon;
revoke execute on function public.can_manage_institution_unit(uuid,text) from anon;
revoke execute on function public.can_view_institution_unit(uuid) from anon;
revoke execute on function public.claim_my_institution_athlete_profile() from anon;
revoke execute on function public.follow_entity(text,text,jsonb) from anon;
revoke execute on function public.has_institution_permission(uuid,text) from anon;
revoke execute on function public.has_unit_permission(uuid,text) from anon;
revoke execute on function public.institution_readiness(uuid) from anon;
revoke execute on function public.institution_roster_eligibility_check(text,uuid,uuid) from anon;
revoke execute on function public.institution_user_capabilities(uuid) from anon;
revoke execute on function public.publish_institution_story(uuid,uuid,text,text,text,text,text) from anon;
revoke execute on function public.refresh_institution_daily_analytics(uuid,date) from anon;
revoke execute on function public.unfollow_entity(text,text) from anon;

create index if not exists institution_memberships_department_idx on public.institution_academic_memberships(department_unit_id);
create index if not exists institution_memberships_faculty_idx on public.institution_academic_memberships(faculty_unit_id);
create index if not exists institution_memberships_source_idx on public.institution_academic_memberships(source_registration_id);
create index if not exists institution_registrations_department_idx on public.institution_athlete_registrations(department_unit_id);
create index if not exists institution_registrations_faculty_idx on public.institution_athlete_registrations(faculty_unit_id);
create index if not exists institution_activity_unit_idx on public.institution_activity_feed(unit_id,published_at desc);
create index if not exists institution_scopes_owner_unit_idx on public.institution_competition_scopes(owner_unit_id);
create index if not exists institution_scopes_owner_office_idx on public.institution_competition_scopes(owner_office_id);
create index if not exists institution_offices_unit_idx on public.institution_offices(unit_id);
create index if not exists institution_sports_platform_idx on public.institution_sport_activations(platform_sport_id);
create index if not exists institution_sports_session_idx on public.institution_sport_activations(academic_session_id);
create index if not exists blog_posts_institution_unit_idx on public.blog_posts(institution_unit_id);
create index if not exists blog_posts_institution_office_idx on public.blog_posts(institution_office_id);
