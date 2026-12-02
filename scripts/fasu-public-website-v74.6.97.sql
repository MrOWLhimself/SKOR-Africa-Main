-- Purpose-built public projection. The base registration tables retain operator-only RLS.
-- SECURITY DEFINER is intentional here: only these allowlisted public fields are returned.
create or replace function public.fasu_public_website(p_slug text default 'cairo-2026')
returns jsonb language plpgsql stable security definer set search_path = public, pg_temp as $$
declare e public.fasu_games_editions;
begin
 select * into e from public.fasu_games_editions where slug=p_slug and public_status='published';
 if e.id is null then return jsonb_build_object('edition',null,'sports','[]'::jsonb,'events','[]'::jsonb,'schedule','[]'::jsonb,'results','[]'::jsonb,'institutions','[]'::jsonb,'athletes','[]'::jsonb,'institutionMedals','[]'::jsonb,'countryMedals','[]'::jsonb); end if;
 return jsonb_build_object(
 'edition',jsonb_build_object('id',e.id,'slug',e.slug,'name',e.name,'year',e.year,'host_city',e.host_city,'host_country',e.host_country,'starts_on',e.starts_on,'ends_on',e.ends_on,'status',e.status,'public_status',e.public_status),
 'sports',coalesce((select jsonb_agg(x order by x.sort_order,x.name) from (select id,sport_key,name,sort_order from public.fasu_sports where edition_id=e.id and active) x),'[]'::jsonb),
 'events',coalesce((select jsonb_agg(x order by x.name) from (select id,sport_id,name,event_key,category,gender,scoring_type from public.fasu_events where edition_id=e.id) x),'[]'::jsonb),
 'schedule',coalesce((select jsonb_agg(x order by x.starts_at nulls last) from (select id,sport_id,event_id,venue_id,title,round_name,starts_at,ends_at,status,competition_area from public.fasu_schedule_items where edition_id=e.id and public_status='published') x),'[]'::jsonb),
 'results',coalesce((select jsonb_agg(x order by x.official_at desc nulls last,x.id) from (select id,event_id,schedule_item_id,result_key,result_payload,source_reference,official_at,version from public.fasu_results where edition_id=e.id and verification_status='official') x),'[]'::jsonb),
 'institutions',coalesce((select jsonb_agg(x order by x.name) from (select id,name,short_name,country_name,city,logo_url from public.fasu_institutions where edition_id=e.id and is_active and archived_at is null and verification_status in ('submitted','verified')) x),'[]'::jsonb),
 'athletes',coalesce((select jsonb_agg(x order by x.full_name,x.id) from (select a.id,a.external_id,a.full_name,a.gender,a.nationality,a.photo_url,a.institution_id,i.name institution_name,i.short_name institution_short_name,coalesce(i.country_name,a.nationality) country_name from public.fasu_athletes a left join public.fasu_institutions i on i.id=a.institution_id and i.edition_id=e.id where a.edition_id=e.id and a.is_active and a.archived_at is null and a.eligibility_status='eligible' and a.verification_status in ('submitted','verified')) x),'[]'::jsonb),
 'institutionMedals',coalesce((select jsonb_agg(x order by x.rank_position,x.entity_name) from public.fasu_medal_table x where x.edition_id=e.id and x.scope='institution'),'[]'::jsonb),
 'countryMedals',coalesce((select jsonb_agg(x order by x.rank_position,x.entity_name) from public.fasu_medal_table x where x.edition_id=e.id and x.scope='country'),'[]'::jsonb)
 );
end $$;
revoke all on function public.fasu_public_website(text) from public;
grant execute on function public.fasu_public_website(text) to anon, authenticated;
comment on function public.fasu_public_website(text) is 'Public published FASU identity, programme and official results. No birth dates, registration contacts or operator data.';
