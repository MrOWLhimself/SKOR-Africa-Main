-- Gate check-in: a player must be on their team's submitted lineup for the match.
-- Before: "Not in the submitted lineup" was only a warning (entry allowed).
-- Now: once the team has submitted its lineup, a player who is not on it is refused (the official can still override,
-- and the override is recorded). If the team has not submitted a lineup yet, the gate warns instead.
-- Registration checks (approved, this competition, one of the two teams, not suspended) are unchanged.
do $$ declare d text; o text; begin
  d := pg_get_functiondef('private.pass_verdict(public.tournament_players, public.matches)'::regprocedure);
  o := $o$if lineup_exists and not coalesce(in_lineup, false) then warnings := warnings || jsonb_build_array('Not in the submitted lineup'); end if;$o$;
  if position(o in d) = 0 then
    if position('Not in the submitted lineup for this match' in d) > 0 then return; end if;  -- already applied
    raise exception 'lineup rule not found';
  end if;
  d := replace(d, o, $n$if lineup_exists and not coalesce(in_lineup, false) then reasons := reasons || jsonb_build_array('Not in the submitted lineup for this match');
    elsif not lineup_exists and p_tp.team_id in (p_match.home_team_id, p_match.away_team_id) then warnings := warnings || jsonb_build_array('Team lineup not submitted yet: check with the team manager'); end if;$n$);
  execute d;
end $$;

-- Bug fix: "select true, bool_or(...) into in_lineup, starting from match_lineup_players ..." is an aggregate, so it
-- always returns one row and in_lineup was always true: the lineup check never fired. Use count(*) > 0 instead.
do $$ declare d text; o text; begin
  d := pg_get_functiondef('private.pass_verdict(public.tournament_players, public.matches)'::regprocedure);
  o := 'select true, bool_or(coalesce(lp.is_starting, false)) into in_lineup, starting from public.match_lineup_players lp';
  if position(o in d) = 0 then
    if position('count(*) > 0, bool_or(coalesce(lp.is_starting, false)) into in_lineup' in d) > 0 then return; end if;
    raise exception 'in_lineup query not found';
  end if;
  d := replace(d, o, 'select count(*) > 0, bool_or(coalesce(lp.is_starting, false)) into in_lineup, starting from public.match_lineup_players lp');
  execute d;
end $$;
