-- 1xCup 2026 official individual awards, as published by the organiser (1xCup awards list).
-- Players are linked to their 1xCup 2026 registrations; the coach is not a registered player, so his name and
-- club are stored as text. No numbers are recorded (the SKOR match data for this competition is incomplete).
-- Rollback: delete from public.tournament_awards where tournament_id = '1xcup-2026-tournament'
--           (there were no awards before this migration; see audit_logs OFFICIAL_AWARDS_SET).
do $mig$
declare n int;
begin
  select count(*) into n from public.tournament_awards where tournament_id = '1xcup-2026-tournament';
  if n > 0 then raise exception '1xCup 2026 already has % awards; not overwriting', n; end if;

  insert into public.tournament_awards
    (tournament_id, award_key, label, tournament_player_id, profile_id, player_name, team_id, team_name, sort_order, created_by)
  select '1xcup-2026-tournament', v.award_key, v.label, tp.id, tp.profile_id,
         coalesce(tp.display_name, v.name), coalesce(tp.team_id, v.team_id), t.name, v.sort_order, null
  from (values
    (1, 'player_of_tournament', 'MVP of the Tournament', '3a82d997-6156-4b9d-ba99-5400cfc3d2dd', null, null),
    (2, 'golden_boot', 'Golden Boot', '4f094c2c-f349-4c4b-a5c8-2ed53602a859', null, null),
    (3, 'best_goalkeeper', 'Golden Glove', '9e5e5af3-60b4-483f-a141-928fe08bfa59', null, null),
    (4, 'coach_of_tournament', 'Best Coach', null, 'Waheed Kosoko', '1xcup-team-young-strikers-fc'),
    (5, 'custom', 'Goal of the Tournament', '70cb833e-a988-4857-8728-5059be6d38c3', null, null),
    (6, 'custom', 'Save of the Season', '9e5e5af3-60b4-483f-a141-928fe08bfa59', null, null)
  ) as v(sort_order, award_key, label, tp_id, name, team_id)
  left join public.tournament_players tp on tp.id = v.tp_id and tp.tournament_id = '1xcup-2026-tournament'
  left join public.teams t on t.id = coalesce(tp.team_id, v.team_id);

  get diagnostics n = row_count;
  if n <> 6 then raise exception 'expected 6 awards, inserted %', n; end if;
  if exists (select 1 from public.tournament_awards where tournament_id = '1xcup-2026-tournament'
             and (team_name is null or (label <> 'Best Coach' and tournament_player_id is null))) then
    raise exception 'an award did not match its player or team';
  end if;

  insert into public.audit_logs (action_type, entity_type, entity_id, summary, old_value, new_value)
  values ('OFFICIAL_AWARDS_SET', 'tournament', '1xcup-2026-tournament',
    'Recorded the 1xCup 2026 official individual awards from the organiser''s published awards list',
    '[]'::jsonb,
    (select jsonb_agg(jsonb_build_object('label', label, 'player', player_name, 'team', team_name) order by sort_order)
       from public.tournament_awards where tournament_id = '1xcup-2026-tournament'));
end $mig$;
