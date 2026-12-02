-- Phase 6 deterministic matching and network administration summaries.

create or replace function public.my_opportunity_matches(p_limit integer default 24)
returns jsonb language sql stable security invoker set search_path=pg_catalog,public as $$
with person as (select public.current_sport_person_id() id), profile as (
 select pp.primary_sport_id,lower(coalesce(pp.primary_position,'')) position from public.player_profiles pp,person p where pp.sport_person_id=p.id and pp.is_public=true limit 1
), preferences as (
 select a.* from public.athlete_opportunity_preferences a,person p where a.sport_person_id=p.id and a.user_id=(select auth.uid())
), matched as (
 select o.id,o.title,o.opportunity_type,o.position_event,o.location,o.deadline,o.description,o.requirements,ps.name sport_name,so.name organization_name,
 array_remove(array[
   case when o.platform_sport_id=pr.primary_sport_id then 'Your listed sport matches' end,
   case when o.position_event is not null and lower(o.position_event)=pr.position then 'Your listed position or event matches' end,
   case when o.opportunity_type='trial' and pref.open_to_trials then 'You consented to trial opportunities' end,
   case when o.opportunity_type='scholarship' and pref.open_to_scholarships then 'You consented to scholarship opportunities' end,
   case when o.opportunity_type in('club_recruitment','academy_recruitment') and pref.open_to_club_recruitment then 'You consented to club recruitment' end
 ],null) reasons
 from public.recruitment_opportunities o cross join profile pr cross join preferences pref
 left join public.platform_sports ps on ps.id=o.platform_sport_id left join public.sport_organizations so on so.id=o.organization_id
 where o.status='published' and o.verification_status='verified' and (o.deadline is null or o.deadline>=now())
 and pref.revoked_at is null and (pref.open_to_opportunities or (o.opportunity_type='trial' and pref.open_to_trials) or (o.opportunity_type='scholarship' and pref.open_to_scholarships) or (o.opportunity_type in('club_recruitment','academy_recruitment') and pref.open_to_club_recruitment))
 and (o.platform_sport_id is null or o.platform_sport_id=pr.primary_sport_id)
 and (o.position_event is null or pr.position='' or lower(o.position_event)=pr.position)
)
select jsonb_build_object('items',coalesce(jsonb_agg(to_jsonb(matched) order by deadline nulls last,title),'[]'::jsonb),'method','deterministic profile matching','explanation','Matches use declared sport, position or event and explicit athlete consent. No AI prediction is used.') from (select * from matched limit greatest(1,least(coalesce(p_limit,24),50))) matched
where (select auth.uid()) is not null;
$$;
revoke all on function public.my_opportunity_matches(integer) from public,anon;
grant execute on function public.my_opportunity_matches(integer) to authenticated;

create or replace function public.network_admin_intelligence()
returns jsonb language plpgsql stable security definer set search_path=pg_catalog,public as $$
begin
 if (select auth.uid()) is null or not public.is_platform_admin() then raise exception 'Platform admin required'; end if;
 return jsonb_build_object(
  'institutions',(select count(*) from public.institution_profiles where status='active'),
  'canonical_athletes',(select count(*) from public.sport_people where status='active' and merged_into_id is null),
  'sports',(select count(*) from public.platform_sports where is_active),
  'competitions',(select count(*) from public.competitions),
  'matches_events',(select (select count(*) from public.matches)+(select count(*) from public.game_events)),
  'verified_performances',(select count(*) from public.player_match_records where verification_status in('verified','official')),
  'followers',(select count(*) from public.entity_follows),
  'scout_activity',(select count(*) from public.scout_board_items),
  'opportunities',(select count(*) from public.recruitment_opportunities where status='published'),
  'api_requests_24h',(select count(*) from public.platform_api_usage_events where occurred_at>=now()-interval '24 hours'),
  'webhook_failures_24h',(select count(*) from public.partner_webhook_deliveries where status='failed' and created_at>=now()-interval '24 hours'),
  'data_quality',jsonb_build_object(
   'identity_conflicts',(select count(*) from public.institution_athlete_registrations where identity_resolution_status in('ambiguous','conflict')),
   'unresolved_external_identities',(select count(*) from public.game_athletes where sport_person_id is null),
   'broken_institution_links',(select count(*) from public.institution_profiles ip left join public.sport_organizations so on so.id=ip.sport_organization_id where so.id is null)
  ),'calculated_at',now()
 );
end $$;
revoke all on function public.network_admin_intelligence() from public,anon;
grant execute on function public.network_admin_intelligence() to authenticated;

create or replace function public.institution_benchmark_summary(p_institution_id uuid)
returns jsonb language plpgsql stable security definer set search_path=pg_catalog,public as $$
declare allowed boolean;
begin
 allowed:=public.has_institution_permission(p_institution_id,'analytics.view') or public.has_institution_permission(p_institution_id,'institution.manage') or public.is_platform_admin();
 if (select auth.uid()) is null or not allowed then raise exception 'Institution analytics permission required'; end if;
 return jsonb_build_object(
  'institution_id',p_institution_id,
  'athletes',(select count(distinct sport_person_id) from public.institution_academic_memberships where institution_id=p_institution_id),
  'sports',(select count(*) from public.institution_sport_activations where institution_id=p_institution_id and status='active'),
  'competitions',(select count(*) from public.institution_competition_scopes where institution_id=p_institution_id),
  'external_representations',(select count(*) from public.institution_external_representations where institution_id=p_institution_id and verification_status='verified'),
  'skor_institution_median',jsonb_build_object(
    'athletes',(select percentile_cont(.5) within group(order by athlete_count) from (select count(distinct iam.sport_person_id) athlete_count from public.institution_profiles ip left join public.institution_academic_memberships iam on iam.institution_id=ip.id where ip.status='active' group by ip.id) x),
    'competitions',(select percentile_cont(.5) within group(order by competition_count) from (select count(distinct ics.competition_id) competition_count from public.institution_profiles ip left join public.institution_competition_scopes ics on ics.institution_id=ip.id where ip.status='active' group by ip.id) x)
  ),
  'privacy_note','Only aggregate SKOR Institution medians are returned. Other Institutions private analytics are excluded.'
 );
end $$;
revoke all on function public.institution_benchmark_summary(uuid) from public,anon;
grant execute on function public.institution_benchmark_summary(uuid) to authenticated;

notify pgrst, 'reload schema';
