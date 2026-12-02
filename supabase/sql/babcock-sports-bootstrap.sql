-- Babcock Sports institution bootstrap, applied 13 October 2026.
-- No demo match, athlete, record or medal rows are created.
begin;
do $$
declare org uuid; inst uuid;
begin
 select id into org from public.sport_organizations where lower(name)='babcock university' and merged_into_id is null limit 1;
 if org is null then
  insert into public.sport_organizations(name,short_name,organization_type,city,state,country,status)
  values('Babcock University','BU','university','Ilishan-Remo','Ogun','Nigeria','active') returning id into org;
 end if;
 insert into public.institution_profiles(sport_organization_id,institution_type,slug,public_slug,status,settings,configuration)
 values(org,'university','babcock','babcock','active',
 '{"launch_status":"proposal","official_website":"https://www.babcock.edu.ng/","sports_source":"https://www.babcock.edu.ng/sports","university_approval":"pending"}'::jsonb,
 '{"branding":{"primary":"#123f7c","accent":"#d8b573","background":"#ffffff"},"historical_references":[{"home":"BUNSA","away":"BUCC","home_score":3,"away_score":1,"source_date":"12/11/2023","verification_status":"unverified","source_url":"https://www.babcock.edu.ng/sports","counts_for_records":false}]}'::jsonb)
 on conflict(sport_organization_id) do nothing;
 select id into inst from public.institution_profiles where sport_organization_id=org;
 insert into public.institution_sport_activations(institution_id,platform_sport_id,status,settings)
 select inst,id,'active',jsonb_build_object('source_url','https://www.babcock.edu.ng/sports/facilities','programme_status','listed_on_university_website','competition_registration_open',false)
 from public.platform_sports ps where ps.slug in ('football','basketball','volleyball','athletics','swimming','tennis','table-tennis','badminton','scrabble')
 and not exists(select 1 from public.institution_sport_activations a where a.institution_id=inst and a.platform_sport_id=ps.id and a.academic_session_id is null);
end $$;
commit;
select public.public_institution_page('babcock');
