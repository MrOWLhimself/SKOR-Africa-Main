-- Sponsor contact details, payments and campaign values were readable by anyone (public SELECT policy "true").
-- Public pages already read sponsors through security-definer functions that return safe fields only.

-- 1. Older tournament sponsors: organisers/admins only (existing tournament_sponsors_manager_write covers them).
drop policy if exists tournament_sponsors_public_read on public.tournament_sponsors;

-- 2. Legacy sponsor metrics (campaign_value): organisers/admins only (sponsor_metrics_manager_write covers them).
drop policy if exists sponsor_metrics_public_read on public.sponsor_metrics;

-- 3. Single-match sponsors (WhatsApp numbers): organisers/admins only; public pages use get_public_single_match_sponsors.
drop policy if exists single_match_sponsors_public_read on public.single_match_sponsors;

-- 4. Safe data for legacy sponsor report links (/sponsor-report?id=<uuid>), by id only.
create or replace function public.get_public_legacy_sponsor_report(p_sponsor_id text)
returns jsonb language plpgsql stable security definer set search_path to '' as $function$
declare v_sponsor jsonb;
begin
  if nullif(btrim(p_sponsor_id),'') is null then return null; end if;
  select jsonb_build_object('id',s.id,'name',s.company_name,'company_name',s.company_name,'logo_url',s.logo_url,'tier',s.tier,
           'category',s.category,'tagline',s.tagline,'website_url',s.website_url,'accent_color',s.accent_color,
           'tournament_id',s.tournament_id,'competition_id',s.competition_id)
    into v_sponsor from public.tournament_sponsors s where s.id::text=p_sponsor_id;
  if v_sponsor is null then return null; end if;
  return jsonb_build_object(
    'sponsor', v_sponsor,
    'metrics', coalesce((select jsonb_agg(jsonb_build_object('sponsor_id',m.sponsor_id,'competition_id',m.competition_id,'tournament_id',m.tournament_id,
        'placement',m.placement,'metric_type',m.metric_type,'date',m.date,'created_at',m.created_at,'impressions',m.impressions,'clicks',m.clicks,
        'checkins',m.checkins,'lead_captures',m.lead_captures,'campaign_value',m.campaign_value,'engagements',m.engagements,'unique_reach',m.unique_reach) order by m.created_at)
      from public.sponsor_metrics m where m.sponsor_id::text=p_sponsor_id), '[]'::jsonb),
    'competitions', coalesce((select jsonb_agg(jsonb_build_object('id',c.id,'name',c.name,'logo_url',c.logo_url,'sport',c.sport,'status',c.status))
      from public.competitions c where c.id in (select m.competition_id from public.sponsor_metrics m where m.sponsor_id::text=p_sponsor_id)), '[]'::jsonb));
end $function$;
revoke all on function public.get_public_legacy_sponsor_report(text) from public;
grant execute on function public.get_public_legacy_sponsor_report(text) to anon, authenticated;

-- 5. Header notification bell: fast unread count per user.
create index if not exists app_notifications_user_unread_idx on public.app_notifications (user_id) where read_at is null;
