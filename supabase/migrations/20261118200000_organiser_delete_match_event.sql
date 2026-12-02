-- Organisers could not delete football match events:
--  * the delete service only recognised the tournament creator and listed moderators, not competition managers
--    (who are allowed to record events through private.can_manage_match);
--  * after full time the match is locked, the delete button was hidden and the undo function refused.
-- This function uses the same permission as recording and allows corrections after full time,
-- then rebuilds the score, player records and (for completed matches) the table, and logs the action.

create or replace function public.skor_delete_match_event(p_event_id text, p_reason text default null)
returns jsonb language plpgsql security definer set search_path to '' as $$
declare ev public.match_events%rowtype; m public.matches%rowtype; out jsonb;
begin
  if auth.uid() is null then raise exception 'Sign in to delete events' using errcode = '42501'; end if;
  select * into ev from public.match_events where id = p_event_id for update;
  if not found then raise exception 'This event was already removed.'; end if;
  if not (private.can_manage_match(ev.match_id) or private.current_user_is_admin()) then
    raise exception 'Only the organiser or a match official can delete events in this match' using errcode = '42501';
  end if;
  select * into m from public.matches where id = ev.match_id for update;
  if not found then raise exception 'Match not found'; end if;
  if m.waug_event_id is not null then raise exception 'This is a Games fixture: correct it through Games operations'; end if;

  if lower(coalesce(ev.event_type, '')) in ('goal', 'penalty_goal', 'own_goal') then
    delete from public.match_events where match_id = ev.match_id and event_type = 'assist'
      and (source_event_id = ev.id or metadata ->> 'goal_event_id' = ev.id);
  end if;
  delete from public.match_events where id = ev.id;

  perform private.phase5_recalculate_score(ev.match_id);
  perform private.rebuild_player_match_records(ev.match_id);
  if lower(coalesce(m.status, '')) = 'completed' and m.tournament_id is not null then
    perform private.recalculate_standings_core(m.tournament_id, 'event_deleted');
  end if;

  insert into public.match_operator_action_log (match_id, session_id, actor_id, action, event_id, before_value)
  values (ev.match_id, null, auth.uid(), 'EVENT_DELETED', ev.id, to_jsonb(ev) || jsonb_build_object('reason', nullif(trim(coalesce(p_reason, '')), '')));

  select jsonb_build_object('success', true, 'deleted_event', to_jsonb(ev), 'home_score', home_score, 'away_score', away_score)
    into out from public.matches where id = ev.match_id;
  return out;
end $$;

revoke all on function public.skor_delete_match_event(text, text) from public, anon;
grant execute on function public.skor_delete_match_event(text, text) to authenticated;
