-- Paper analysis sheet entry: each written tally (metric, team, shirt number, minute) from an uploaded completed sheet
-- becomes a match analysis event linked to that document, and flows into team/player stats, ratings and rankings.
-- Saving again replaces that document's earlier entries (they are soft-deleted), so the sheet can be corrected.

create or replace function private.paper_sheet_metric(p_metric text)
returns table(code text, outcome text) language sql immutable set search_path to '' as $function$
  select v.code, v.outcome from (values
    ('SHOT_ATTEMPT','SHOT','OFF_TARGET'), ('SHOT_ON_TARGET','SHOT','SAVED'), ('GOAL','SHOT','GOAL'),
    ('OFFSIDE','OFFSIDE',null), ('PROGRESSIVE_CARRY','PROGRESSIVE_CARRY',null), ('SUCCESSFUL_DRIBBLE','DRIBBLE','SUCCESSFUL'),
    ('KEY_PASS','CHANCE_CREATED',null), ('CHANCE_CREATED','CHANCE_CREATED',null), ('THROUGH_BALL','PASS','COMPLETED'),
    ('TOUCH_IN_BOX','TOUCH_IN_BOX',null), ('SUCCESSFUL_TACKLE','TACKLE','WON'), ('INTERCEPTION','INTERCEPTION',null),
    ('CLEARANCE','CLEARANCE',null), ('RECOVERY','RECOVERY',null), ('BLOCK','BLOCK',null), ('LAST_MAN_CLEARANCE','LAST_MAN_ACTION',null),
    ('GROUND_DUEL_WON','GROUND_DUEL','WON'), ('AERIAL_DUEL_WON','AERIAL_DUEL','WON'), ('DEFENSIVE_DUEL','DEFENSIVE_DUEL','WON'),
    ('PRESSURE','PRESSURE',null), ('ERROR','ERROR',null), ('ERROR_LEADING_TO_SHOT','ERROR',null), ('ERROR_LEADING_TO_GOAL','ERROR',null),
    ('CROSS','CROSS',null)
  ) v(metric, code, outcome) where v.metric = upper(p_metric);
$function$;

create or replace function public.skor_save_paper_sheet_entries(p_match_id text, p_submission_id text, p_entries jsonb)
returns jsonb language plpgsql security definer set search_path to '' as $function$
declare m public.matches%rowtype; e jsonb; idx int := 0; half int; v_code text; v_outcome text; d public.analysis_event_definitions%rowtype;
  v_player text; v_tp text; v_minute int; v_team text; v_shirt int; saved int := 0; replaced int := 0; corners int := 0; problems jsonb := '[]'::jsonb;
begin
  if auth.uid() is null or not private.phase6_can_analyze_match(p_match_id, true) then raise exception 'Organiser or analyst access required' using errcode = '42501'; end if;
  select * into m from public.matches where id = p_match_id;
  if not found then raise exception 'Match not found'; end if;
  if p_submission_id is not null and not exists (select 1 from public.match_document_submissions s where s.id::text = p_submission_id and s.match_id = p_match_id) then
    raise exception 'That uploaded document does not belong to this match';
  end if;
  if jsonb_typeof(p_entries) <> 'array' or jsonb_array_length(p_entries) > 1500 then raise exception 'Entries must be a list of at most 1500 rows'; end if;
  half := coalesce(nullif(m.period_duration_minutes, 0), 45);

  -- Replace this document's earlier entries.
  update public.match_analysis_events set deleted_at = now(), updated_at = now()
  where match_id = p_match_id and deleted_at is null and metadata->>'paper_sheet' = 'true'
    and coalesce(metadata->>'document_submission_id', '') = coalesce(p_submission_id, '');
  get diagnostics replaced = row_count;
  delete from public.match_events where match_id = p_match_id and metadata->>'paper_sheet' = 'true'
    and coalesce(metadata->>'document_submission_id', '') = coalesce(p_submission_id, '');

  for e in select value from jsonb_array_elements(p_entries) loop
    idx := idx + 1;
    v_team := e->>'team_id';
    v_shirt := nullif(e->>'shirt', '')::int;
    v_minute := nullif(e->>'minute', '')::int;
    if v_team not in (m.home_team_id, m.away_team_id) then problems := problems || jsonb_build_object('row', idx, 'error', 'Unknown team'); continue; end if;
    if v_minute is null or v_minute < 0 or v_minute > 150 then problems := problems || jsonb_build_object('row', idx, 'error', 'Minute missing or not valid'); continue; end if;

    -- Shirt number -> player: this match's line-up first, then the competition squad.
    v_tp := null;
    if v_shirt is not null then
      select coalesce(lp.tournament_player_id, lp.player_id) into v_tp from public.match_lineup_players lp
      where lp.match_id = p_match_id and lp.team_id = v_team and lp.jersey_number::int = v_shirt limit 1;
      if v_tp is null then
        select tp.id into v_tp from public.tournament_players tp where tp.tournament_id = m.tournament_id and tp.team_id = v_team and tp.jersey_number = v_shirt
          and lower(coalesce(tp.status, '')) not in ('withdrawn', 'released', 'rejected') limit 1;
      end if;
    end if;

    if upper(e->>'metric') = 'CORNER' then
      insert into public.match_events (match_id, tournament_id, season_id, competition_id, team_id, player_id, player_name, event_type, minute, period, status, created_by, metadata)
      values (p_match_id, m.tournament_id, m.season_id, m.competition_id, v_team, v_tp,
              (select display_name from public.tournament_players where id = v_tp), 'corner', v_minute,
              case when v_minute <= half then 'FIRST_HALF' else 'SECOND_HALF' end, 'approved', auth.uid(),
              jsonb_build_object('paper_sheet', true, 'document_submission_id', p_submission_id, 'shirt', v_shirt, 'client_source', 'PAPER_SHEET'));
      corners := corners + 1; continue;
    end if;

    select x.code, x.outcome into v_code, v_outcome from private.paper_sheet_metric(e->>'metric') x;
    if v_code is null then problems := problems || jsonb_build_object('row', idx, 'error', 'Unknown metric ' || coalesce(e->>'metric', '')); continue; end if;
    if v_tp is null then problems := problems || jsonb_build_object('row', idx, 'error', format('No player wears #%s for this team', coalesce(v_shirt::text, '?'))); continue; end if;
    select * into d from public.analysis_event_definitions where sport = 'FOOTBALL' and code = v_code and active limit 1;
    if d.id is null then problems := problems || jsonb_build_object('row', idx, 'error', 'Metric not available: ' || v_code); continue; end if;

    insert into public.match_analysis_events (match_id, competition_id, tournament_id, team_id, player_id, tournament_player_id, event_definition_id,
      event_type, event_category, outcome, period, minute, second, source, analyst_id, idempotency_key, metadata, created_by, official_link_status)
    values (p_match_id, m.competition_id, m.tournament_id, v_team, v_tp, v_tp, d.id, d.code, d.category, v_outcome,
      case when v_minute <= half then 'FIRST_HALF' else 'SECOND_HALF' end, v_minute, 0, 'ANALYST_MANUAL', auth.uid(), gen_random_uuid(),
      jsonb_build_object('paper_sheet', true, 'document_submission_id', p_submission_id, 'sheet_metric', upper(e->>'metric'), 'shirt', v_shirt, 'row', idx),
      auth.uid(), 'NOT_APPLICABLE');
    saved := saved + 1;
  end loop;

  if p_submission_id is not null then
    update public.match_document_submissions set status = 'ACCEPTED',
      review_note = format('%s sheet entries saved, %s corners, %s need attention', saved, corners, jsonb_array_length(problems)),
      reviewed_by = auth.uid(), reviewed_at = now()
    where id::text = p_submission_id;
  end if;
  return jsonb_build_object('saved', saved, 'corners', corners, 'replaced', replaced, 'problems', problems);
end $function$;

create or replace function public.skor_get_paper_sheet_entries(p_match_id text, p_submission_id text)
returns jsonb language sql stable security definer set search_path to '' as $function$
  select case when not private.phase6_can_analyze_match(p_match_id, false) then null else coalesce((
    select jsonb_agg(x order by (x->>'row')::int nulls last) from (
      select jsonb_build_object('row', (a.metadata->>'row')::int, 'metric', a.metadata->>'sheet_metric', 'team_id', a.team_id, 'shirt', a.metadata->>'shirt', 'minute', a.minute) x
      from public.match_analysis_events a where a.match_id = p_match_id and a.deleted_at is null and a.metadata->>'paper_sheet' = 'true'
        and coalesce(a.metadata->>'document_submission_id', '') = coalesce(p_submission_id, '')
      union all
      select jsonb_build_object('row', null, 'metric', 'CORNER', 'team_id', e.team_id, 'shirt', e.metadata->>'shirt', 'minute', e.minute)
      from public.match_events e where e.match_id = p_match_id and e.metadata->>'paper_sheet' = 'true'
        and coalesce(e.metadata->>'document_submission_id', '') = coalesce(p_submission_id, '')) z), '[]'::jsonb) end;
$function$;

revoke all on function public.skor_save_paper_sheet_entries(text, text, jsonb) from public, anon;
revoke all on function public.skor_get_paper_sheet_entries(text, text) from public, anon;
grant execute on function public.skor_save_paper_sheet_entries(text, text, jsonb) to authenticated;
grant execute on function public.skor_get_paper_sheet_entries(text, text) to authenticated;
