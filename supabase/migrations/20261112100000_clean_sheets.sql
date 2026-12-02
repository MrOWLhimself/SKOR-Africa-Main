-- Clean sheets were never calculated: player_match_records.clean_sheet was false for every record on the platform,
-- so the competition page, player pages and Golden Glove showed nothing.
-- For each completed match and team: goals conceded = the opponent's final score. The team's keeper is the starting
-- goalkeeper in the submitted lineup; without a lineup, the player recorded (or registered) as a goalkeeper.
-- The keeper gets clean_sheet = true when the team conceded 0, and goals_conceded is stored for keepers.
create or replace function private.apply_clean_sheets(p_match text) returns int
language plpgsql security definer set search_path to '' as $$
declare m public.matches; side record; keeper text; n int := 0; k int;
begin
  select * into m from public.matches where id = p_match;
  if m.id is null then return 0; end if;
  if lower(coalesce(m.status, '')) not in ('completed', 'finished', 'ft', 'full time', 'ended') or m.home_score is null or m.away_score is null then return 0; end if;
  for side in select * from (values (m.home_team_id, m.away_score::int), (m.away_team_id, m.home_score::int)) v(team_id, conceded) where team_id is not null loop
    keeper := null;
    -- 1) starting goalkeeper from the submitted lineup
    select lp.tournament_player_id into keeper from public.match_lineup_players lp
      where lp.match_id = m.id and lp.team_id = side.team_id and coalesce(lp.is_starting, false) and (coalesce(lp.is_goalkeeper, false) or lower(coalesce(lp.position, '')) in ('gk', 'goalkeeper'))
        and lp.tournament_player_id is not null
      order by coalesce(lp.is_goalkeeper, false) desc limit 1;
    -- 2) a player in this match recorded or registered as goalkeeper
    if keeper is null then
      select r.tournament_player_id into keeper from public.player_match_records r
        left join public.tournament_players tp on tp.id = r.tournament_player_id
        where r.match_id = m.id and r.team_id = side.team_id and coalesce(r.appearance_confirmed, r.appearance, true)
          and (lower(coalesce(r.position_played, '')) ~ '^(gk|goal)' or lower(coalesce(tp.position, '')) ~ '^(gk|goal)')
        order by coalesce(r.is_starter, false) desc, coalesce(r.minutes_played, 0) desc limit 1;
    end if;
    update public.player_match_records r
      set clean_sheet = (keeper is not null and r.tournament_player_id = keeper and side.conceded = 0),
          goals_conceded = case when keeper is not null and r.tournament_player_id = keeper then side.conceded else r.goals_conceded end
      where r.match_id = m.id and r.team_id = side.team_id
        and (r.clean_sheet is distinct from (keeper is not null and r.tournament_player_id = keeper and side.conceded = 0)
             or (keeper is not null and r.tournament_player_id = keeper and r.goals_conceded is distinct from side.conceded));
    get diagnostics k = row_count; n := n + k;
  end loop;
  return n;
exception when others then
  raise warning 'apply_clean_sheets %: %', p_match, sqlerrm;
  return 0;
end $$;

-- Run it at the end of every stats rebuild.
do $$ declare d text; begin
  d := pg_get_functiondef('private.rebuild_player_match_records(text)'::regprocedure);
  if position('apply_clean_sheets' in d) = 0 then
    d := regexp_replace(d, 'end;\s*\$function\$\s*$', E'  perform private.apply_clean_sheets($1);\nend;\n$function$\n');
    if position('apply_clean_sheets' in d) = 0 then raise exception 'rebuild patch did not apply'; end if;
    execute d;
  end if;
end $$;

-- Backfill every completed match.
select count(*) filter (where private.apply_clean_sheets(id) > 0) from public.matches
where lower(coalesce(status, '')) in ('completed', 'finished', 'ft', 'full time', 'ended') and home_score is not null and away_score is not null;
