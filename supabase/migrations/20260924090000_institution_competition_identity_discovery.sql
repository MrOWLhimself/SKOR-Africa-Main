-- Institution pages discover competitions by explicit scope or canonical institution organization identity.
-- This keeps legacy/current competitions visible before an academic-session scope is created.
create or replace function public.public_institution_page(p_slug text)
returns jsonb language sql stable security definer set search_path=pg_catalog,public as $$
with i as (
 select ip.id,ip.slug,ip.institution_type,ip.cover_media_asset_id,ip.sport_organization_id,so.name,so.short_name,so.logo_url
 from public.institution_profiles ip join public.sport_organizations so on so.id=ip.sport_organization_id
 where (ip.slug=p_slug or ip.public_slug=p_slug) and ip.status='active'
), scoped_competitions as (
 select c.id,c.name,c.slug,c.status,coalesce(s.representation_type,'institution') representation_type
 from public.competitions c
 left join public.institution_competition_scopes s on s.competition_id=c.id and s.institution_id=(select id from i)
 where c.is_public and (s.institution_id=(select id from i) or c.organization_id=(select sport_organization_id::text from i))
)
select case when not exists(select 1 from i) then null else jsonb_build_object(
 'institution',(select to_jsonb(i.*) from i),
 'units',coalesce((select jsonb_agg(jsonb_build_object('id',u.id,'parent_unit_id',u.parent_unit_id,'unit_type',u.unit_type,'name',u.name,'short_name',u.short_name,'slug',u.slug,'logo_media_asset_id',u.logo_media_asset_id,'cover_media_asset_id',u.cover_media_asset_id,'sport_organization_id',u.sport_organization_id) order by u.unit_type,u.name) from public.institution_units u where u.institution_id=(select id from i) and u.status='active'),'[]'),
 'sports',coalesce((select jsonb_agg(jsonb_build_object('id',ps.id,'slug',ps.slug,'name',ps.name,'category',ps.category) order by ps.display_order) from public.institution_sport_activations a join public.platform_sports ps on ps.id=a.platform_sport_id where a.institution_id=(select id from i) and a.status='active'),'[]'),
 'teams',coalesce((select jsonb_agg(jsonb_build_object('id',t.id,'name',t.name,'logo_url',t.logo_url,'team_type',l.team_type,'unit_id',l.unit_id,'unit_name',u.name,'unit_type',u.unit_type,'sport_id',ps.id,'sport_name',ps.name,'sport_slug',ps.slug,'public_path','/teams/'||t.id) order by t.name) from public.team_sport_organization_links l join public.teams t on t.id=l.team_id left join public.institution_units u on u.id=l.unit_id left join public.platform_sports ps on ps.id=l.platform_sport_id where l.institution_id=(select id from i)),'[]'),
 'competitions',coalesce((select jsonb_agg(jsonb_build_object('id',c.id,'name',c.name,'slug',c.slug,'status',c.status,'representation_type',c.representation_type,'public_path','/competition/'||coalesce(c.slug,c.id::text)) order by c.name) from (select distinct on(id) * from scoped_competitions order by id) c),'[]'),
 'news',coalesce((select jsonb_agg(jsonb_build_object('id',b.id,'title',b.title,'slug',b.slug,'excerpt',b.excerpt,'cover_image_url',coalesce(b.cover_image_url,b.cover_image),'published_at',b.published_at,'public_path','/blog/'||b.slug) order by b.published_at desc) from public.blog_posts b where b.institution_id=(select id from i) and b.status='published'),'[]'),
 'follower_count',public.entity_follower_count('institution',(select id::text from i))
) end from i limit 1 $$;
notify pgrst,'reload schema';
