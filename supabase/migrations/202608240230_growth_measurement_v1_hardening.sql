create index if not exists youtube_media_sources_created_by_idx on public.youtube_media_sources(created_by);
create index if not exists growth_referral_codes_owner_user_id_idx on public.growth_referral_codes(owner_user_id);
create index if not exists growth_referral_codes_created_by_idx on public.growth_referral_codes(created_by);
create index if not exists growth_attributions_converted_user_id_idx on public.growth_attributions(converted_user_id);
create index if not exists growth_attributions_referral_code_idx on public.growth_attributions(referral_code);
create index if not exists growth_campaign_costs_created_by_idx on public.growth_campaign_costs(created_by);
create index if not exists growth_commission_ledger_referral_code_id_idx on public.growth_commission_ledger(referral_code_id);
create index if not exists growth_commission_ledger_attribution_id_idx on public.growth_commission_ledger(attribution_id);
create index if not exists ad_placements_updated_by_idx on public.ad_placements(updated_by);

drop policy if exists youtube_media_public_read on public.youtube_media_sources;
drop policy if exists youtube_media_admin_read on public.youtube_media_sources;
drop policy if exists youtube_media_admin_write on public.youtube_media_sources;
create policy youtube_media_anon_read on public.youtube_media_sources for select to anon using (status='published');
create policy youtube_media_authenticated_read on public.youtube_media_sources for select to authenticated using (status='published' or (select private.current_user_is_admin()));
create policy youtube_media_admin_insert on public.youtube_media_sources for insert to authenticated with check ((select private.current_user_is_admin()));
create policy youtube_media_admin_update on public.youtube_media_sources for update to authenticated using ((select private.current_user_is_admin())) with check ((select private.current_user_is_admin()));
create policy youtube_media_admin_delete on public.youtube_media_sources for delete to authenticated using ((select private.current_user_is_admin()));

drop policy if exists referral_codes_admin_write on public.growth_referral_codes;
create policy referral_codes_admin_insert on public.growth_referral_codes for insert to authenticated with check ((select private.current_user_is_admin()));
create policy referral_codes_admin_update on public.growth_referral_codes for update to authenticated using ((select private.current_user_is_admin())) with check ((select private.current_user_is_admin()));
create policy referral_codes_admin_delete on public.growth_referral_codes for delete to authenticated using ((select private.current_user_is_admin()));

drop policy if exists growth_commissions_admin_write on public.growth_commission_ledger;
create policy growth_commissions_admin_insert on public.growth_commission_ledger for insert to authenticated with check ((select private.current_user_is_admin()));
create policy growth_commissions_admin_update on public.growth_commission_ledger for update to authenticated using ((select private.current_user_is_admin())) with check ((select private.current_user_is_admin()));
create policy growth_commissions_admin_delete on public.growth_commission_ledger for delete to authenticated using ((select private.current_user_is_admin()));

drop policy if exists ad_placements_public_read on public.ad_placements;
drop policy if exists ad_placements_admin_write on public.ad_placements;
create policy ad_placements_anon_read on public.ad_placements for select to anon using (true);
create policy ad_placements_authenticated_read on public.ad_placements for select to authenticated using (true);
create policy ad_placements_admin_insert on public.ad_placements for insert to authenticated with check ((select private.current_user_is_admin()));
create policy ad_placements_admin_update on public.ad_placements for update to authenticated using ((select private.current_user_is_admin())) with check ((select private.current_user_is_admin()));
create policy ad_placements_admin_delete on public.ad_placements for delete to authenticated using ((select private.current_user_is_admin()));
