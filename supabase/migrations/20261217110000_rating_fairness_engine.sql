-- B: rating fairness. Engine support plus a NEW, INACTIVE configuration version ("SKOR Football Rating v3").
-- Nothing changes for published ratings until v3 is activated with phase9_activate_rating_configuration (after the
-- before/after report is approved). v1 stays as it is and can be re-activated at any time.
--
-- Engine (applies only when the configuration asks for it, so v1 gives identical numbers):
--   * fairness_rules: derived BASIC stats
--       clean_sheet_basic            1 when the team conceded 0 and the player played 60+ minutes (or the full match on a short format)
--       goals_conceded_after_first   goals the team conceded beyond the first, same minutes rule
--       official_motm                1 for the official Man of the Match (confirm_match_motm), never the fan vote
--     and a keeper fallback: with no lineup position, a player with goalkeeper saves (or the lineup goalkeeper flag) rates as a goalkeeper.
--   * advanced_cap_positive / advanced_cap_negative: total cap on what ADVANCED-only rules can add or take away in one match.
--   * basic_rating (player_match_ratings) / rating_basic (player_match_records): the rating from BASIC rules only, for awards.
--
-- Down: update rating_configurations set active=true,status='ACTIVE' where id='126d3a17-1aa3-4d67-8abb-e23a1bce9d84' (and deactivate v3);
--       drop function private.phase9_compute(public.player_match_records, public.rating_configurations); restore phase9_calculate_one from
--       20261217110000 "previous definition" below; the new columns are nullable and can be dropped.

alter table public.rating_configurations
  add column if not exists fairness_rules boolean not null default false,
  add column if not exists advanced_cap_positive numeric,
  add column if not exists advanced_cap_negative numeric;
alter table public.player_match_ratings
  add column if not exists basic_rating numeric,
  add column if not exists advanced_contribution numeric;
alter table public.player_match_records add column if not exists rating_basic numeric;

-- Pure calculation (no writes): used by phase9_calculate_one and by the before/after preview.
create or replace function private.phase9_compute(s public.player_match_records, c public.rating_configurations)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare r public.rating_rules%rowtype; tp public.tournament_players%rowtype; m public.matches%rowtype; pos text; mode text;
  basic numeric := 0; adv numeric := 0; adv_used numeric; contribution numeric; statv numeric; breakdown jsonb := '[]'::jsonb;
  eligible boolean; reason text; st jsonb; conceded int; mm int; full_match boolean; raw numeric; known_pos text;
begin
  select * into tp from public.tournament_players where id = s.tournament_player_id;
  known_pos := nullif(trim(coalesce(s.position_played, tp.position, '')), '');
  pos := private.phase9_position_group(known_pos);
  st := to_jsonb(s);
  if c.fairness_rules then
    select * into m from public.matches where id = s.match_id;
    if pos <> 'GOALKEEPER' and (
         exists (select 1 from public.match_lineup_players lp where lp.match_id = s.match_id and lp.tournament_player_id = s.tournament_player_id and coalesce(lp.is_goalkeeper, false))
         or (known_pos is null and coalesce(s.goalkeeper_saves, 0) > 0)) then
      pos := 'GOALKEEPER';
    end if;
    conceded := case when s.team_id = m.home_team_id then m.away_score when s.team_id = m.away_team_id then m.home_score end;
    mm := coalesce(private.football_elapsed_minutes_v161(m), 90);
    full_match := coalesce(s.minutes_played, 0) >= case when mm >= 70 then 60 else greatest(1, mm - 2) end;
    st := st || jsonb_build_object(
      'clean_sheet_basic', case when full_match and conceded = 0 then 1 else 0 end,
      'goals_conceded_after_first', case when full_match and conceded > 1 then conceded - 1 else 0 end,
      'official_motm', case when coalesce(s.player_of_match, false) then 1 else 0 end);
  end if;
  mode := case when s.coverage_level = 'ADVANCED' then 'ADVANCED' when c.allow_basic_ratings then 'BASIC' else 'UNAVAILABLE' end;
  eligible := coalesce(s.appearance, false) and coalesce(s.minutes_played, 0) >= c.minimum_minutes_for_public_rating and mode <> 'UNAVAILABLE';
  reason := case when not coalesce(s.appearance, false) then 'NO_APPEARANCE' when coalesce(s.minutes_played, 0) < c.minimum_minutes_for_public_rating then 'MINIMUM_MINUTES'
                 when mode = 'UNAVAILABLE' then 'COVERAGE_UNAVAILABLE' end;
  if eligible then
    for r in select * from public.rating_rules where rating_configuration_id = c.id and enabled and (position_group is null or position_group = pos)
               and (required_coverage = 'BASIC' or mode = 'ADVANCED') order by sort_order, id loop
      statv := private.phase9_stat_value(st, r.stat_code);
      if r.threshold is not null and abs(statv) < r.threshold then contribution := 0; else contribution := (statv / nullif(r.per_unit, 0)) * r.weight; end if;
      contribution := coalesce(contribution, 0);
      if contribution > 0 and r.cap_positive is not null then contribution := least(contribution, r.cap_positive); end if;
      if contribution < 0 and r.cap_negative is not null then contribution := greatest(contribution, r.cap_negative); end if;
      if contribution <> 0 then
        breakdown := breakdown || jsonb_build_array(jsonb_build_object('stat', r.stat_code, 'label', coalesce(r.label, r.stat_code), 'value', statv, 'weight', r.weight,
          'contribution', round(contribution, 3), 'position_rule', r.position_group, 'coverage', r.required_coverage));
      end if;
      if r.required_coverage = 'ADVANCED' then adv := adv + contribution; else basic := basic + contribution; end if;
    end loop;
  end if;
  adv_used := adv;
  if c.advanced_cap_positive is not null then adv_used := least(adv_used, c.advanced_cap_positive); end if;
  if c.advanced_cap_negative is not null then adv_used := greatest(adv_used, c.advanced_cap_negative); end if;
  raw := c.baseline_rating + basic + adv_used;
  return jsonb_build_object('position_group', pos, 'mode', mode, 'eligible', eligible, 'reason', reason,
    'raw', round(raw, 3), 'final', round(greatest(c.minimum_rating, least(c.maximum_rating, raw)), 2),
    'basic', round(greatest(c.minimum_rating, least(c.maximum_rating, c.baseline_rating + basic)), 2),
    'advanced', round(adv, 3), 'advanced_used', round(adv_used, 3), 'breakdown', breakdown);
end $$;
revoke all on function private.phase9_compute(public.player_match_records, public.rating_configurations) from public, anon, authenticated;

-- Same writes as before, now from phase9_compute, plus basic_rating / advanced_contribution / rating_basic.
create or replace function private.phase9_calculate_one(p_match_id text, p_tournament_player_id text, p_configuration_id uuid)
returns public.player_match_ratings language plpgsql security definer set search_path = '' as $$
declare s public.player_match_records%rowtype; c public.rating_configurations%rowtype; x jsonb; outrow public.player_match_ratings%rowtype; beforej jsonb; mode text;
begin
  select * into s from public.player_match_records where match_id = p_match_id and tournament_player_id = p_tournament_player_id order by last_calculated_at desc nulls last limit 1;
  if not found then raise exception 'Player match statistics not found'; end if;
  select * into c from public.rating_configurations where id = p_configuration_id;
  if not found then raise exception 'Rating configuration not found'; end if;
  x := private.phase9_compute(s, c); mode := x->>'mode';
  select to_jsonb(y) into beforej from public.player_match_ratings y where y.match_id = p_match_id and y.tournament_player_id = p_tournament_player_id;
  insert into public.player_match_ratings(id, match_id, tournament_id, tournament_player_id, rating, rated_by, created_at, updated_at, competition_id, team_id,
    rating_configuration_id, rating_version, raw_rating, final_rating, minutes_played, eligible, eligibility_reason, rating_mode, calculation_breakdown,
    stats_calculation_version, stats_calculated_at, status, publication_status, calculated_at, position_group, basic_rating, advanced_contribution)
  values (gen_random_uuid()::text, p_match_id, s.tournament_id, p_tournament_player_id, round((x->>'final')::numeric, 1), auth.uid(), now(), now(), s.competition_id, s.team_id,
    c.id, c.version, (x->>'raw')::numeric, (x->>'final')::numeric, s.minutes_played, (x->>'eligible')::boolean, x->>'reason', mode,
    jsonb_build_object('baseline', c.baseline_rating, 'contributions', x->'breakdown', 'raw', x->'raw', 'final', x->'final', 'basic', x->'basic',
      'advanced', x->'advanced', 'advanced_used', x->'advanced_used'),
    s.calculation_version, s.last_calculated_at, 'CURRENT', 'PROVISIONAL', now(), x->>'position_group', (x->>'basic')::numeric, (x->>'advanced_used')::numeric)
  on conflict (match_id, tournament_player_id) do update set tournament_id = excluded.tournament_id, competition_id = excluded.competition_id, team_id = excluded.team_id,
    rating = excluded.rating, rated_by = auth.uid(), updated_at = now(), rating_configuration_id = excluded.rating_configuration_id, rating_version = excluded.rating_version,
    raw_rating = excluded.raw_rating, final_rating = excluded.final_rating, minutes_played = excluded.minutes_played, eligible = excluded.eligible,
    eligibility_reason = excluded.eligibility_reason, rating_mode = excluded.rating_mode, calculation_breakdown = excluded.calculation_breakdown,
    stats_calculation_version = excluded.stats_calculation_version, stats_calculated_at = excluded.stats_calculated_at, status = 'CURRENT', calculated_at = now(),
    position_group = excluded.position_group, basic_rating = excluded.basic_rating, advanced_contribution = excluded.advanced_contribution
  returning * into outrow;
  update public.player_match_records set rating = outrow.final_rating, rating_basic = outrow.basic_rating,
    rating_confidence = case when mode = 'ADVANCED' then 'advanced' when mode = 'BASIC' then 'basic' else 'no_rating' end
  where id = s.id;
  insert into public.rating_calculation_audit(match_id, tournament_player_id, action, rating_configuration_id, rating_version, before_value, after_value)
  values (p_match_id, p_tournament_player_id, 'RATING_RECALCULATED', c.id, c.version, beforej, to_jsonb(outrow));
  return outrow;
end $$;

-- Fix: rule codes are stored lower case (goals, assists); the upsert upper-cased them, so new rules read 0 and never matched existing rows.
create or replace function public.phase9_upsert_rating_rule(p_configuration_id uuid, p_stat_code text, p_weight numeric, p_required_coverage text default 'ADVANCED',
  p_position_group text default null, p_cap_positive numeric default null, p_cap_negative numeric default null, p_label text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare c public.rating_configurations%rowtype; r public.rating_rules%rowtype; code text := lower(trim(p_stat_code));
begin
  if not private.phase9_can_manage_config() then raise exception 'Admin permission required'; end if;
  select * into c from public.rating_configurations where id = p_configuration_id; if not found then raise exception 'Configuration not found'; end if;
  if c.active or c.status <> 'DRAFT' then raise exception 'Active/historical configurations are immutable; clone a new version'; end if;
  select * into r from public.rating_rules where rating_configuration_id = p_configuration_id and lower(stat_code) = code and position_group is not distinct from p_position_group limit 1;
  if found then
    update public.rating_rules set stat_code = code, weight = p_weight, required_coverage = upper(p_required_coverage), cap_positive = p_cap_positive, cap_negative = p_cap_negative,
      label = coalesce(p_label, label), enabled = true, updated_at = now() where id = r.id returning * into r;
  else
    insert into public.rating_rules(rating_configuration_id, stat_code, weight, required_coverage, position_group, cap_positive, cap_negative, label)
    values (p_configuration_id, code, p_weight, upper(p_required_coverage), p_position_group, p_cap_positive, p_cap_negative, p_label) returning * into r;
  end if;
  insert into public.rating_configuration_audit(configuration_id, action, after_value) values (p_configuration_id, 'RULE_UPSERTED', to_jsonb(r));
  return to_jsonb(r);
end $$;

-- v3: a clone of the active v1 (same steps as phase9_clone_rating_configuration, audited), then the fairness rules.
do $mig$
declare src public.rating_configurations%rowtype; dst public.rating_configurations%rowtype;
begin
  if exists (select 1 from public.rating_configurations where sport = 'football' and version = 3) then return; end if;
  select * into src from public.rating_configurations where id = '126d3a17-1aa3-4d67-8abb-e23a1bce9d84';
  insert into public.rating_configurations(sport, name, description, version, baseline_rating, minimum_rating, maximum_rating, allow_basic_ratings,
    minimum_minutes_for_public_rating, minimum_minutes_for_average_rating, minimum_minutes_for_leaderboard, minimum_appearances_for_leaderboard,
    minimum_pass_attempts_percentage, minimum_duel_attempts_percentage, minimum_shots_faced_save_percentage, active, status,
    fairness_rules, advanced_cap_positive, advanced_cap_negative)
  values (src.sport, 'SKOR Football Rating v3',
    'Fairness update: official Man of the Match +0.30; clean sheets and keeper saves count in basic-coverage matches; advanced-only stats capped at +/-0.80 a match. Awards compare basic ratings when coverage is mixed.',
    3, src.baseline_rating, src.minimum_rating, src.maximum_rating, src.allow_basic_ratings, src.minimum_minutes_for_public_rating, src.minimum_minutes_for_average_rating,
    src.minimum_minutes_for_leaderboard, src.minimum_appearances_for_leaderboard, src.minimum_pass_attempts_percentage, src.minimum_duel_attempts_percentage,
    src.minimum_shots_faced_save_percentage, false, 'DRAFT', true, 0.80, -0.80)
  returning * into dst;
  insert into public.rating_rules(rating_configuration_id, stat_code, weight, per_unit, threshold, position_group, required_coverage, cap_positive, cap_negative, enabled, sort_order, label, metadata)
  select dst.id, stat_code, weight, per_unit, threshold, position_group, required_coverage, cap_positive, cap_negative,
    -- replaced below by BASIC versions
    not (stat_code = 'clean_sheet' or (stat_code = 'goalkeeper_saves' and position_group is null)), sort_order, label, metadata
  from public.rating_rules where rating_configuration_id = src.id;
  insert into public.rating_rules(rating_configuration_id, stat_code, weight, per_unit, position_group, required_coverage, cap_positive, cap_negative, enabled, sort_order, label) values
    (dst.id, 'official_motm', 0.30, 1, null, 'BASIC', 0.30, null, true, 90, 'Official Man of the Match'),
    (dst.id, 'clean_sheet_basic', 0.60, 1, 'GOALKEEPER', 'BASIC', 0.60, null, true, 400, 'Clean sheet (goalkeeper, 60+ minutes)'),
    (dst.id, 'clean_sheet_basic', 0.40, 1, 'DEFENDER', 'BASIC', 0.40, null, true, 410, 'Clean sheet (defender, 60+ minutes)'),
    (dst.id, 'clean_sheet_basic', 0.10, 1, 'MIDFIELDER', 'BASIC', 0.10, null, true, 420, 'Clean sheet (midfielder, 60+ minutes)'),
    (dst.id, 'goals_conceded_after_first', -0.10, 1, 'GOALKEEPER', 'BASIC', null, -0.60, true, 430, 'Goals conceded after the first (goalkeeper)'),
    (dst.id, 'goals_conceded_after_first', -0.07, 1, 'DEFENDER', 'BASIC', null, -0.42, true, 440, 'Goals conceded after the first (defender)');
  -- Keeper saves: the goalkeeper save rule now counts in basic matches (+0.08 each, up to +0.6); the all-positions advanced save rule is off.
  update public.rating_rules set weight = 0.08, required_coverage = 'BASIC', cap_positive = 0.60, enabled = true, label = 'Goalkeeper saves'
  where rating_configuration_id = dst.id and stat_code = 'goalkeeper_saves' and position_group = 'GOALKEEPER';
  insert into public.rating_configuration_audit(configuration_id, action, after_value)
  values (dst.id, 'CLONED', to_jsonb(dst) || jsonb_build_object('cloned_from', src.id, 'reason', 'Rating fairness v3 (MOTM, basic clean sheets and saves, advanced cap)'));
end $mig$;

-- Before/after preview without writing anything: one row per player match record.
create or replace function private.phase9_preview(p_tournament_id text, p_old uuid, p_new uuid)
returns table(match_id text, tournament_player_id text, player_name text, team_id text, coverage text, old_pos text, new_pos text,
  old_final numeric, new_final numeric, new_basic numeric, new_advanced numeric, eligible boolean, goals int, assists int, motm boolean, minutes int, match_date date)
language sql stable security definer set search_path = '' as $$
  with c1 as (select * from public.rating_configurations where id = p_old), c2 as (select * from public.rating_configurations where id = p_new),
  rows as (
    select s, m.match_date from public.player_match_records s join public.matches m on m.id = s.match_id
    where m.tournament_id = p_tournament_id and s.tournament_player_id is not null
      and lower(coalesce(m.status, '')) in ('completed', 'ft', 'finished', 'ended', 'full_time') and lower(coalesce(m.result_type, '')) <> 'walkover')
  select (r.s).match_id, (r.s).tournament_player_id, (r.s).player_name, (r.s).team_id, (r.s).coverage_level,
    a->>'position_group', b->>'position_group', (a->>'final')::numeric, (b->>'final')::numeric, (b->>'basic')::numeric, (b->>'advanced_used')::numeric,
    (b->>'eligible')::boolean, coalesce((r.s).goals, 0), coalesce((r.s).assists, 0), coalesce((r.s).player_of_match, false), (r.s).minutes_played, r.match_date
  from rows r, c1, c2, lateral private.phase9_compute(r.s, c1) a, lateral private.phase9_compute(r.s, c2) b;
$$;
revoke all on function private.phase9_preview(text, uuid, uuid) from public, anon, authenticated;
