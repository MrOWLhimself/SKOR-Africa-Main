begin;

create or replace function public.get_public_tournament_sponsors(p_tournament_id text) returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  if nullif(btrim(p_tournament_id), '') is null then raise exception 'Tournament ID is required'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object(
    'id',s.id,'tournament_id',s.tournament_id,'company_name',s.company_name,'logo_url',s.logo_url,
    'tier',s.tier,'category',s.category,'tagline',s.tagline,'website_url',s.website_url,
    'accent_color',s.accent_color,'section_label',s.section_label,'is_active',s.is_active,
    'season_id',s.season_id,'stage_id',s.stage_id,'competition_id',s.competition_id,
    'display_order',s.display_order,'created_at',s.created_at
  ) order by coalesce(s.display_order,999999),s.created_at) from public.tournament_sponsors s
  where s.tournament_id=p_tournament_id and coalesce(s.is_active,true)), '[]'::jsonb);
end; $$;

create or replace function public.get_public_single_match_sponsors(p_event_id text) returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  if nullif(btrim(p_event_id), '') is null then raise exception 'Event ID is required'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object(
    'id',s.id,'event_id',s.event_id,'company_name',s.company_name,'logo_url',s.logo_url,
    'tier',s.tier,'tagline',s.tagline,'website_url',s.website_url,'banner_url',s.banner_url,
    'description',s.description,'is_active',s.is_active,'display_order',s.display_order,'created_at',s.created_at
  ) order by coalesce(s.display_order,999999),s.created_at) from public.single_match_sponsors s
  where s.event_id=p_event_id and coalesce(s.is_active,true)), '[]'::jsonb);
end; $$;

create or replace function public.get_public_prediction_share(p_token text) returns jsonb language plpgsql security definer set search_path = '' as $$
declare result jsonb;
begin
  if p_token is null or p_token !~ '^[A-Za-z0-9_-]{20,128}$' then return null; end if;
  select jsonb_build_object(
    'card',jsonb_build_object('id',c.id,'match_id',c.match_id,'tournament_id',c.tournament_id,
      'mode',c.mode,'card_format',c.card_format,'template_key',c.template_key,'sponsor_id',c.sponsor_id,
      'sponsor_name',c.sponsor_name,'sponsor_logo_url',c.sponsor_logo_url,'payload',c.payload,
      'share_count',c.share_count,'click_count',c.click_count,'conversion_count',c.conversion_count,'created_at',c.created_at),
    'prediction',jsonb_build_object('predicted_home_score',p.predicted_home_score,
      'predicted_away_score',p.predicted_away_score,'extras',p.extras,'confidence_level',p.confidence_level),
    'match',jsonb_build_object('id',m.id,'home_team_name',m.home_team_name,'away_team_name',m.away_team_name),
    'fan_name',coalesce((select f.display_name from public.fan_profiles f where f.user_id=c.user_id order by f.created_at limit 1),'SKOR Fan')
  ) into result from public.prediction_share_cards c
  left join public.fan_predictions p on p.id=c.prediction_id
  left join public.matches m on m.id=c.match_id where c.share_token=p_token limit 1;
  return result;
end; $$;

revoke all on function public.get_public_tournament_sponsors(text) from public;
revoke all on function public.get_public_single_match_sponsors(text) from public;
revoke all on function public.get_public_prediction_share(text) from public;
grant execute on function public.get_public_tournament_sponsors(text) to anon,authenticated,service_role;
grant execute on function public.get_public_single_match_sponsors(text) to anon,authenticated,service_role;
grant execute on function public.get_public_prediction_share(text) to anon,authenticated,service_role;

drop policy if exists tournament_sponsors_public_read on public.tournament_sponsors;
drop policy if exists single_match_sponsors_public_read on public.single_match_sponsors;
drop policy if exists prediction_share_cards_public_read on public.prediction_share_cards;
revoke select on public.tournament_sponsors from anon;
revoke select on public.single_match_sponsors from anon;
revoke select on public.prediction_share_cards from anon;

commit;
