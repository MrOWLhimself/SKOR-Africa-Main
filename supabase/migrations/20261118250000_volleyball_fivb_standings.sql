-- Volleyball / beach volleyball league tables use the FIVB system:
--   win in straight sets or by one set short of the deciding set (3-0, 3-1, 2-0): winner 3 points, loser 0
--   win in the deciding set (3-2, 2-1): winner 2 points, loser 1
--   ranking: match points, matches won, set ratio (sets won / sets lost), point ratio (rally points won / lost).
-- Every table recalculation goes through private.recalculate_standings_core, so the original function is kept as
-- private.recalculate_standings_core_base and the new core applies the volleyball points after it. Other sports are
-- untouched.

do $$
begin
  if not exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
                 where n.nspname = 'private' and p.proname = 'recalculate_standings_core_base') then
    alter function private.recalculate_standings_core(text, text) rename to recalculate_standings_core_base;
  end if;
end $$;

create or replace function private.is_volleyball_tournament(p_tournament_id text) returns boolean
language sql stable security definer set search_path to '' as $$
  select exists (select 1 from public.tournaments t where t.id = p_tournament_id
    and lower(trim(coalesce(t.sport, ''))) in ('volleyball', 'beach volleyball'))
$$;

-- Match points for one side of a completed match (sets won by the side and by the opponent).
create or replace function private.fivb_match_points(p_sets_for int, p_sets_against int, p_walkover boolean default false) returns int
language sql immutable set search_path to '' as $$
  select case
    when p_sets_for is null or p_sets_against is null or p_sets_for = p_sets_against then 0
    when p_walkover then case when p_sets_for > p_sets_against then 3 else 0 end
    when p_sets_for > p_sets_against then case when p_sets_for >= 2 and p_sets_against = p_sets_for - 1 then 2 else 3 end
    else case when p_sets_against >= 2 and p_sets_for = p_sets_against - 1 then 1 else 0 end
  end
$$;

create or replace function private.volleyball_standings_apply(p_tournament_id text) returns int
language plpgsql security definer set search_path to '' as $$
declare t public.tournaments%rowtype; gm boolean; typ text; n int := 0;
begin
  select * into t from public.tournaments where id = p_tournament_id;
  typ := lower(trim(coalesce(t.tournament_type, '')));
  gm := typ like '%group%' or typ like '%round robin%';
  with eligible as (
    select m.* from public.matches m
    where m.tournament_id = p_tournament_id and lower(coalesce(m.status, '')) = 'completed'
      and (not gm or lower(coalesce(m.stage, 'group')) in ('group', 'group stage', 'league', 'round robin', 'round_robin') or m.group_name is not null)
  ), sides as (
    select e.home_team_id team_id, e.home_score sf, e.away_score sa, lower(coalesce(e.result_type, '')) = 'walkover' wo,
      (select coalesce(sum((u ->> 'home_score')::int), 0) from jsonb_array_elements(case when jsonb_typeof(e.games_score_units) = 'array' then e.games_score_units else '[]'::jsonb end) u
        where coalesce(u ->> 'status', 'completed') <> 'in_progress' and (u ->> 'home_score') ~ '^\d+$') pf,
      (select coalesce(sum((u ->> 'away_score')::int), 0) from jsonb_array_elements(case when jsonb_typeof(e.games_score_units) = 'array' then e.games_score_units else '[]'::jsonb end) u
        where coalesce(u ->> 'status', 'completed') <> 'in_progress' and (u ->> 'away_score') ~ '^\d+$') pa
    from eligible e
    union all
    select e.away_team_id, e.away_score, e.home_score, lower(coalesce(e.result_type, '')) = 'walkover',
      (select coalesce(sum((u ->> 'away_score')::int), 0) from jsonb_array_elements(case when jsonb_typeof(e.games_score_units) = 'array' then e.games_score_units else '[]'::jsonb end) u
        where coalesce(u ->> 'status', 'completed') <> 'in_progress' and (u ->> 'away_score') ~ '^\d+$'),
      (select coalesce(sum((u ->> 'home_score')::int), 0) from jsonb_array_elements(case when jsonb_typeof(e.games_score_units) = 'array' then e.games_score_units else '[]'::jsonb end) u
        where coalesce(u ->> 'status', 'completed') <> 'in_progress' and (u ->> 'home_score') ~ '^\d+$')
    from eligible e
  ), agg as (
    select team_id, sum(private.fivb_match_points(sf, sa, wo))::int mp,
      count(*) filter (where sf > sa and sa = sf - 1 and sf >= 2 and not wo)::int won_deciding,
      count(*) filter (where sa > sf and sf = sa - 1 and sa >= 2 and not wo)::int lost_deciding,
      sum(pf)::int pf, sum(pa)::int pa
    from sides where team_id is not null group by team_id
  )
  update public.standings s set
    points = coalesce(a.mp, 0) + coalesce(s.points_adjustment, 0),
    drawn = 0,
    ranking_detail = coalesce(s.ranking_detail, '{}'::jsonb) || jsonb_build_object(
      'points_system', 'fivb', 'match_points', coalesce(a.mp, 0),
      'won_in_deciding_set', coalesce(a.won_deciding, 0), 'lost_in_deciding_set', coalesce(a.lost_deciding, 0),
      'sets_won', s.goals_for, 'sets_lost', s.goals_against,
      'set_ratio', case when coalesce(s.goals_against, 0) = 0 then case when coalesce(s.goals_for, 0) > 0 then 'MAX' else '0' end
                        else round(s.goals_for::numeric / s.goals_against, 3)::text end,
      'points_won', coalesce(a.pf, 0), 'points_lost', coalesce(a.pa, 0),
      'point_ratio', case when coalesce(a.pa, 0) = 0 then case when coalesce(a.pf, 0) > 0 then 'MAX' else '0' end
                          else round(a.pf::numeric / a.pa, 3)::text end),
    updated_at = now()
  from public.standings s2 left join agg a on a.team_id = s2.team_id
  where s.id = s2.id and s.tournament_id = p_tournament_id and s.stage_id is null;
  get diagnostics n = row_count;

  -- Re-rank: points, matches won, set ratio, point ratio.
  with r as (
    select s.id, row_number() over (partition by case when gm then coalesce(s.group_name, '__UNGROUPED__') else '__ALL__' end
      order by s.points desc, s.won desc,
        case when coalesce(s.goals_against, 0) = 0 then case when coalesce(s.goals_for, 0) > 0 then 1e9 else 0 end else s.goals_for::numeric / s.goals_against end desc,
        case when coalesce((s.ranking_detail ->> 'points_lost')::int, 0) = 0 then case when coalesce((s.ranking_detail ->> 'points_won')::int, 0) > 0 then 1e9 else 0 end
             else (s.ranking_detail ->> 'points_won')::numeric / (s.ranking_detail ->> 'points_lost')::numeric end desc,
        s.team_name asc)::int pos
    from public.standings s where s.tournament_id = p_tournament_id and s.stage_id is null
  )
  update public.standings s set rank_position = r.pos from r where s.id = r.id;

  update public.standings staged set rank_position = base.rank_position, points = base.points, ranking_detail = base.ranking_detail, updated_at = now()
  from public.standings base
  where gm and staged.tournament_id = p_tournament_id and staged.stage_id is not null
    and base.tournament_id = p_tournament_id and base.stage_id is null and staged.team_id = base.team_id
    and coalesce(staged.group_name, '') = coalesce(base.group_name, '');
  return n;
end $$;

create or replace function private.recalculate_standings_core(p_tournament_id text, p_reason text default 'automatic') returns jsonb
language plpgsql security definer set search_path to '' as $$
declare r jsonb;
begin
  r := private.recalculate_standings_core_base(p_tournament_id, p_reason);
  if r ? 'win_points' and not coalesce((r ->> 'skipped')::boolean, false) and private.is_volleyball_tournament(p_tournament_id) then
    perform private.volleyball_standings_apply(p_tournament_id);
    r := r || jsonb_build_object('points_system', 'fivb', 'win_points', '3 (2 in the deciding set)', 'loss_points', '0 (1 in the deciding set)');
  end if;
  return r;
end $$;

-- Recalculate existing volleyball tables now (Games fixtures keep their own tables).
do $$
declare x record;
begin
  for x in select t.id from public.tournaments t where lower(trim(coalesce(t.sport, ''))) in ('volleyball', 'beach volleyball')
      and not exists (select 1 from public.matches m where m.tournament_id = t.id and m.waug_event_id is not null) loop
    perform private.recalculate_standings_core(x.id, 'fivb_points_system');
  end loop;
end $$;
