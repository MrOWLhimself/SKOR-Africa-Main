create or replace function public.sync_competition_registry_from_competition()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  registry_id uuid;
  inferred_type text;
  modules jsonb := '{"fixtures":true,"results":true,"standings":true,"teams":true,"players":true,"news":true,"media":true}'::jsonb;
begin
  inferred_type := case when new.name ilike '%cup%' then 'tournament' else 'league' end;

  select id into registry_id
  from public.competition_registry
  where source_type = 'competition' and source_id = new.id
  limit 1;

  if registry_id is null then
    select id into registry_id from public.competition_registry where slug = new.slug limit 1;
  end if;

  if registry_id is null then
    insert into public.competition_registry (
      id, slug, name, short_name, competition_type, sport_mode, source_type, source_id,
      template_key, country, city, logo_url, hero_image_url, primary_color, secondary_color,
      accent_color, description, organizer_name, visibility, discovery_enabled, seo_enabled,
      sitemap_enabled, seo_title, seo_description, share_image_url, canonical_path,
      module_config, brand_config, data_status, status, created_by, country_code,
      currency_code, timezone, locale, admin_region_1, admin_region_2, supported_languages
    ) values (
      gen_random_uuid(), new.slug, new.name, new.name, inferred_type, 'single_sport',
      'competition', new.id, inferred_type, new.country_code,
      coalesce(new.location_city,new.location_state), new.logo_url,
      coalesce(new.banner_url,new.share_image_url), coalesce(new.accent_color,'#BFFE00'),
      '#080d0a', coalesce(new.accent_color,'#BFFE00'), new.description, new.organizer_name,
      case when new.is_public then 'public' else 'private' end, new.is_public, true,
      new.is_public, new.seo_title, new.seo_description, new.share_image_url,
      '/competition/' || new.slug, modules, '{}'::jsonb,
      case when coalesce(new.total_matches,0) > 0 then 'connected' else 'configured' end,
      new.status, new.created_by, new.country_code, new.currency_code, new.timezone,
      new.locale, new.admin_region_1, new.admin_region_2, new.supported_languages
    );
  else
    update public.competition_registry set
      slug = new.slug,
      name = new.name,
      short_name = new.name,
      competition_type = inferred_type,
      source_type = 'competition',
      source_id = new.id,
      template_key = inferred_type,
      country = new.country_code,
      city = coalesce(new.location_city,new.location_state),
      logo_url = new.logo_url,
      hero_image_url = coalesce(new.banner_url,new.share_image_url),
      primary_color = coalesce(new.accent_color,primary_color,'#BFFE00'),
      accent_color = coalesce(new.accent_color,accent_color,'#BFFE00'),
      description = new.description,
      organizer_name = new.organizer_name,
      visibility = case when new.is_public then 'public' else 'private' end,
      discovery_enabled = new.is_public,
      sitemap_enabled = new.is_public,
      seo_title = new.seo_title,
      seo_description = new.seo_description,
      share_image_url = new.share_image_url,
      canonical_path = '/competition/' || new.slug,
      module_config = modules,
      data_status = case when coalesce(new.total_matches,0) > 0 then 'connected' else 'configured' end,
      status = new.status,
      country_code = new.country_code,
      currency_code = new.currency_code,
      timezone = new.timezone,
      locale = new.locale,
      admin_region_1 = new.admin_region_1,
      admin_region_2 = new.admin_region_2,
      supported_languages = new.supported_languages,
      updated_at = now()
    where id = registry_id;
  end if;

  return new;
end;
$$;

drop trigger if exists trg_sync_competition_registry on public.competitions;
create trigger trg_sync_competition_registry
after insert or update on public.competitions
for each row execute function public.sync_competition_registry_from_competition();

update public.competitions set updated_at = updated_at where is_public = true;
