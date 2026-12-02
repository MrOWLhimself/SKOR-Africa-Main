create or replace function public.get_public_tournament_sponsors(p_tournament_id text) returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if nullif(btrim(p_tournament_id), '') is null then raise exception 'Tournament ID is required'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id',s.id,'tournament_id',s.tournament_id,'company_name',s.company_name,'logo_url',s.logo_url,'tier',s.tier,'category',s.category,'tagline',s.tagline,'website_url',s.website_url,'accent_color',s.accent_color,'section_label',s.section_label,'is_active',s.is_active,'season_id',s.season_id,'stage_id',s.stage_id,'competition_id',s.competition_id,'display_order',s.display_order,'created_at',s.created_at) order by coalesce(s.display_order,999999),s.created_at) from public.tournament_sponsors s where s.tournament_id=p_tournament_id and coalesce(s.is_active,true)), '[]'::jsonb);
end; $$;
revoke all on function public.get_public_tournament_sponsors(text) from public;
grant execute on function public.get_public_tournament_sponsors(text) to anon,authenticated,service_role;
