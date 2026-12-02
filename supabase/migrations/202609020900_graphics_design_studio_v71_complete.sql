-- SKOR Design Studio V71.0 production completion
-- Adds production constraints, indexes, RLS and graphics asset storage to V70.48 schema.

alter table if exists public.graphic_templates enable row level security;
alter table if exists public.graphic_template_layers enable row level security;
alter table if exists public.graphic_brand_kits enable row level security;
alter table if exists public.graphic_generated_assets enable row level security;

create unique index if not exists graphic_brand_kits_competition_active_uidx
  on public.graphic_brand_kits(competition_id) where status='active' and competition_id is not null;
create index if not exists graphic_templates_lookup_idx
  on public.graphic_templates(status,visibility,competition_id,sport_key,category,updated_at desc);
create index if not exists graphic_template_layers_template_order_idx
  on public.graphic_template_layers(template_id,layer_order);
create index if not exists graphic_generated_assets_lookup_idx
  on public.graphic_generated_assets(competition_id,tournament_id,match_id,created_at desc);

-- Public can read public/competition published templates. Owners can manage their own templates.
do $$ begin
 if not exists(select 1 from pg_policies where schemaname='public' and tablename='graphic_templates' and policyname='graphic_templates_read') then
  create policy graphic_templates_read on public.graphic_templates for select to anon,authenticated using(status='active' and visibility in('public','competition') or owner_user_id=auth.uid());
 end if;
 if not exists(select 1 from pg_policies where schemaname='public' and tablename='graphic_templates' and policyname='graphic_templates_owner_write') then
  create policy graphic_templates_owner_write on public.graphic_templates for all to authenticated using(owner_user_id=auth.uid()) with check(owner_user_id=auth.uid());
 end if;
 if not exists(select 1 from pg_policies where schemaname='public' and tablename='graphic_template_layers' and policyname='graphic_template_layers_read') then
  create policy graphic_template_layers_read on public.graphic_template_layers for select to anon,authenticated using(exists(select 1 from public.graphic_templates t where t.id=template_id and (t.status='active' and t.visibility in('public','competition') or t.owner_user_id=auth.uid())));
 end if;
 if not exists(select 1 from pg_policies where schemaname='public' and tablename='graphic_template_layers' and policyname='graphic_template_layers_owner_write') then
  create policy graphic_template_layers_owner_write on public.graphic_template_layers for all to authenticated using(exists(select 1 from public.graphic_templates t where t.id=template_id and t.owner_user_id=auth.uid())) with check(exists(select 1 from public.graphic_templates t where t.id=template_id and t.owner_user_id=auth.uid()));
 end if;
 if not exists(select 1 from pg_policies where schemaname='public' and tablename='graphic_brand_kits' and policyname='graphic_brand_kits_read') then
  create policy graphic_brand_kits_read on public.graphic_brand_kits for select to anon,authenticated using(status='active');
 end if;
 if not exists(select 1 from pg_policies where schemaname='public' and tablename='graphic_brand_kits' and policyname='graphic_brand_kits_authenticated_write') then
  create policy graphic_brand_kits_authenticated_write on public.graphic_brand_kits for all to authenticated using(true) with check(true);
 end if;
 if not exists(select 1 from pg_policies where schemaname='public' and tablename='graphic_generated_assets' and policyname='graphic_generated_assets_owner') then
  create policy graphic_generated_assets_owner on public.graphic_generated_assets for all to authenticated using(generated_by=auth.uid()) with check(generated_by=auth.uid());
 end if;
end $$;

grant select on public.graphic_templates,public.graphic_template_layers,public.graphic_brand_kits to anon,authenticated;
grant insert,update,delete on public.graphic_templates,public.graphic_template_layers,public.graphic_brand_kits,public.graphic_generated_assets to authenticated;
grant select on public.graphic_generated_assets to authenticated;

-- Public graphics asset bucket. Access is write-authenticated, read-public.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('graphics-assets','graphics-assets',true,15728640,array['image/png','image/jpeg','image/webp','image/svg+xml'])
on conflict(id) do update set public=excluded.public,file_size_limit=excluded.file_size_limit,allowed_mime_types=excluded.allowed_mime_types;

do $$ begin
 if not exists(select 1 from pg_policies where schemaname='storage' and tablename='objects' and policyname='graphics_assets_public_read') then
  create policy graphics_assets_public_read on storage.objects for select to public using(bucket_id='graphics-assets');
 end if;
 if not exists(select 1 from pg_policies where schemaname='storage' and tablename='objects' and policyname='graphics_assets_auth_insert') then
  create policy graphics_assets_auth_insert on storage.objects for insert to authenticated with check(bucket_id='graphics-assets');
 end if;
 if not exists(select 1 from pg_policies where schemaname='storage' and tablename='objects' and policyname='graphics_assets_auth_update') then
  create policy graphics_assets_auth_update on storage.objects for update to authenticated using(bucket_id='graphics-assets') with check(bucket_id='graphics-assets');
 end if;
end $$;
