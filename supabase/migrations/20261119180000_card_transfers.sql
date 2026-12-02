-- v319: transfer share cards (done deals, club bids, player market values, players on the market). Safe to re-run.

-- Saved / sent cards can be transfer and market value cards.
alter table public.share_cards drop constraint if exists share_cards_kind_check;
alter table public.share_cards add constraint share_cards_kind_check check (kind = any (array['fixtures','fixture','result','motm','top_scorers','table','award','player',
  'player_match','milestone','team_of_week','recap_player','recap_club','lineup','squad','schedule','goal','match_stats','bracket','transfer','market_values']));

-- Organisers can pick a default design and tagline for the new card types.
do $$
declare v text;
begin
  v := pg_get_functiondef('public.skor_card_templates_save(text,jsonb)'::regprocedure);
  if position('''market_values''' in v) = 0 then
    v := replace(v, $a$'match_stats', 'bracket'] loop$a$, $b$'match_stats', 'bracket', 'transfer', 'market_values'] loop$b$);
    if position('''market_values''' in v) > 0 then execute v; else raise notice 'skor_card_templates_save has changed; new card types not added to saved defaults'; end if;
  end if;
end $$;

-- Data for the transfer cards (organiser only, because bids in progress are private to the clubs and organiser).
create or replace function public.skor_card_transfers(p_tournament_id text) returns jsonb
language plpgsql stable security definer set search_path to '' as $$
declare cur text; on_ boolean;
begin
  if not coalesce(private.can_manage_tournament(p_tournament_id), false) then raise exception 'Organiser access only' using errcode = '42501'; end if;
  select coalesce(s.currency_code, 'CC'), s.enabled into cur, on_ from public.tournament_transfer_settings s where s.tournament_id = p_tournament_id;
  return jsonb_build_object(
    'enabled', coalesce(on_, false), 'currency', coalesce(cur, 'CC'),
    'deals', coalesce((select jsonb_agg(jsonb_build_object('id', h.id, 'player', h.player_name, 'photo', np.photo_url, 'position', np.position,
        'from', private.card_club_name(p_tournament_id, h.from_club_id), 'from_logo', private.card_club_logo(p_tournament_id, h.from_club_id),
        'to', private.card_club_name(p_tournament_id, h.to_club_id), 'to_logo', private.card_club_logo(p_tournament_id, h.to_club_id),
        'fee', h.transfer_value, 'date', h.effective_at, 'team_ids', jsonb_build_array(h.from_team_id, h.to_team_id), 'player_id', h.new_tournament_player_id) order by h.effective_at desc)
      from public.tournament_player_transfer_history h left join public.tournament_players np on np.id = h.new_tournament_player_id
      where h.tournament_id = p_tournament_id and h.effective_at > now() - interval '90 days'), '[]'::jsonb),
    'bids', coalesce((select jsonb_agg(jsonb_build_object('id', o.id, 'player', o.player_name, 'photo', tp.photo_url, 'position', tp.position, 'status', o.status,
        'from', private.card_club_name(p_tournament_id, o.from_club_id), 'from_logo', private.card_club_logo(p_tournament_id, o.from_club_id),
        'to', private.card_club_name(p_tournament_id, o.to_club_id), 'to_logo', private.card_club_logo(p_tournament_id, o.to_club_id),
        'amount', o.amount, 'counter', o.counter_amount, 'date', o.created_at, 'team_ids', jsonb_build_array(o.from_team_id, o.to_team_id), 'player_id', o.tournament_player_id) order by o.updated_at desc)
      from public.tournament_transfer_offers o left join public.tournament_players tp on tp.id = o.tournament_player_id
      where o.tournament_id = p_tournament_id and o.status in ('submitted','seller_countered','seller_accepted','player_accepted') and o.created_at > now() - interval '45 days'), '[]'::jsonb),
    'values', coalesce((select jsonb_agg(x order by (x->>'value')::bigint desc) from (
        select jsonb_build_object('player_id', mv.tournament_player_id, 'name', mv.display_name, 'team', coalesce(mv.club_name, private.card_club_name(p_tournament_id, mv.club_id)),
          'team_logo', private.card_club_logo(p_tournament_id, mv.club_id), 'photo', tp.photo_url, 'position', tp.position, 'value', mv.market_value,
          'goals', mv.tournament_goals, 'assists', mv.tournament_assists, 'apps', mv.tournament_appearances, 'team_id', mv.team_id,
          'listed', mv.listing_id is not null, 'asking', mv.asking_price, 'negotiable', mv.negotiable) x
        from public.tournament_transfer_market_v1 mv left join public.tournament_players tp on tp.id = mv.tournament_player_id
        where mv.tournament_id = p_tournament_id order by mv.market_value desc, mv.display_name limit 10) q), '[]'::jsonb),
    'listed', coalesce((select jsonb_agg(jsonb_build_object('player_id', mv.tournament_player_id, 'name', mv.display_name, 'team', coalesce(mv.club_name, private.card_club_name(p_tournament_id, mv.club_id)),
          'team_logo', private.card_club_logo(p_tournament_id, mv.club_id), 'photo', tp.photo_url, 'position', tp.position, 'value', mv.market_value, 'asking', mv.asking_price,
          'negotiable', mv.negotiable, 'team_id', mv.team_id) order by mv.asking_price desc nulls last)
      from public.tournament_transfer_market_v1 mv left join public.tournament_players tp on tp.id = mv.tournament_player_id
      where mv.tournament_id = p_tournament_id and mv.listing_id is not null), '[]'::jsonb));
end $$;

create or replace function private.card_club_name(p_tournament text, p_club text) returns text language sql stable security definer set search_path to '' as $$
  select coalesce((select t.name from public.teams t where t.tournament_id = p_tournament and t.club_id = p_club order by t.id limit 1), (select c.name from public.clubs c where c.id = p_club), 'Club');
$$;
create or replace function private.card_club_logo(p_tournament text, p_club text) returns text language sql stable security definer set search_path to '' as $$
  select coalesce((select t.logo_url from public.teams t where t.tournament_id = p_tournament and t.club_id = p_club and t.logo_url is not null order by t.id limit 1), (select c.logo_url from public.clubs c where c.id = p_club));
$$;
grant execute on function public.skor_card_transfers(text) to authenticated;
revoke execute on function public.skor_card_transfers(text) from public, anon;

-- Check: the card data function exists and the new card types are allowed.
select to_regprocedure('public.skor_card_transfers(text)') is not null as transfer_cards_ready,
  position('market_values' in (select pg_get_constraintdef(oid) from pg_constraint where conname = 'share_cards_kind_check')) > 0 as card_types_allowed;
