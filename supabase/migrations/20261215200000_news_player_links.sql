-- SKOR News: player names in widgets link to the player's SKOR profile (/athlete/<slug> or /player?id=<profile id>).
-- Widgets hold tournament player ids; the profile is tournament_players.profile_id. No profile -> href null (no link).
create or replace function private.news_player_href(p_tp text) returns text
language sql stable security definer set search_path = '' as $$
  select case when coalesce(pp.public_slug, '') <> '' then '/athlete/' || pp.public_slug else '/player?id=' || pp.id::text end
  from public.tournament_players tp join public.player_profiles pp on pp.id::text = tp.profile_id::text
  where tp.id::text = p_tp and coalesce(pp.is_public, true) limit 1
$$;
create or replace function private.news_add_hrefs(arr jsonb, k text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select case when jsonb_typeof(arr) = 'array' then coalesce((select jsonb_agg(case when jsonb_typeof(e) = 'object' then e || jsonb_build_object('href', private.news_player_href(e ->> k)) else e end order by o)
    from jsonb_array_elements(arr) with ordinality x(e, o)), '[]'::jsonb) else arr end
$$;
do $$ begin
  if to_regprocedure('private.news_match_bundle_core(text)') is null then
    alter function public.news_match_bundle(text) rename to news_match_bundle_core;
    alter function public.news_match_bundle_core(text) set schema private;
  end if;
  if to_regprocedure('private.news_competition_strip_core(text)') is null then
    alter function public.news_competition_strip(text) rename to news_competition_strip_core;
    alter function public.news_competition_strip_core(text) set schema private;
  end if;
  if to_regprocedure('private.news_player_card_core(text)') is null then
    alter function public.news_player_card(text) rename to news_player_card_core;
    alter function public.news_player_card_core(text) set schema private;
  end if;
  if to_regprocedure('private.news_totw_build_core(text,date,date)') is null then
    alter function public.news_totw_build(text, date, date) rename to news_totw_build_core;
    alter function public.news_totw_build_core(text, date, date) set schema private;
  end if;
end $$;
revoke all on function private.news_match_bundle_core(text), private.news_competition_strip_core(text), private.news_player_card_core(text), private.news_totw_build_core(text, date, date) from anon, authenticated, public;

create or replace function public.news_match_bundle(p_match_id text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v jsonb := private.news_match_bundle_core(p_match_id);
begin
  if v is null then return null; end if;
  return v || jsonb_build_object('lineups', private.news_add_hrefs(v -> 'lineups', 'tp_id'), 'ratings', private.news_add_hrefs(v -> 'ratings', 'tp_id'));
end $$;
create or replace function public.news_competition_strip(p_competition_id text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v jsonb := private.news_competition_strip_core(p_competition_id);
begin
  if v is null then return null; end if;
  return v || jsonb_build_object('scorers', private.news_add_hrefs(v -> 'scorers', 'id'));
end $$;
create or replace function public.news_player_card(p_tournament_player_id text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v jsonb := private.news_player_card_core(p_tournament_player_id);
begin
  if v is null then return null; end if;
  return v || jsonb_build_object('href', private.news_player_href(p_tournament_player_id));
end $$;
create or replace function public.news_totw_build(p_competition_id text, p_from date, p_to date) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v jsonb := private.news_totw_build_core(p_competition_id, p_from, p_to);
begin
  if v is null then return null; end if;
  return v || jsonb_build_object('players', private.news_add_hrefs(v -> 'players', 'tp_id'));
end $$;
grant execute on function public.news_match_bundle(text), public.news_competition_strip(text), public.news_player_card(text), public.news_totw_build(text, date, date) to anon, authenticated;
