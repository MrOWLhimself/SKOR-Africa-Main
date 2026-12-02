-- v322: suspensions follow card corrections.
-- Before: when a card was moved to another player, changed (e.g. red -> yellow) or deleted, the suspension it had
-- created stayed on the original player (IHFL, 23 Nov: Adeyemi Usman Olamilekan was blocked from a lineup by a red card
-- that had been moved to Adekoya Abraham). Now the old player's unserved suspension from that card is cancelled and
-- their team is told; the new player still gets theirs (existing trigger). If a card is moved back, the suspension it
-- created becomes active again. Suspensions already (partly) served are never touched. Safe to re-run.

create or replace function private.discipline_follow_card_correction() returns trigger
language plpgsql security definer set search_path to '' as $$
declare old_kind text; old_profile text; still boolean; d record; club text; uid uuid; pname text;
begin
  old_kind := lower(coalesce(old.event_type, ''));
  if old_kind not in ('yellow_card', 'red_card', 'second_yellow', 'second_yellow_red') then
    if tg_op = 'DELETE' then return old; end if; return new;
  end if;
  if tg_op = 'UPDATE' and new.player_id is not distinct from old.player_id and new.profile_id is not distinct from old.profile_id
     and lower(coalesce(new.event_type, '')) = old_kind and lower(coalesce(new.status, 'approved')) not in ('deleted', 'cancelled', 'void', 'rejected') then
    return new; -- same player, same card, still valid
  end if;
  old_profile := coalesce(old.profile_id::text, (select tp.profile_id::text from public.tournament_players tp where tp.id::text = old.player_id::text limit 1), old.player_id::text);
  if old_profile is null then if tg_op = 'DELETE' then return old; end if; return new; end if;

  for d in select * from public.season_player_discipline x
    where x.player_profile_id = old_profile and x.source_match_id = old.match_id::text and x.status = 'active' and coalesce(x.matches_served, 0) = 0
      and x.sanction_type = case when old_kind = 'yellow_card' then 'yellow_accumulation' when old_kind = 'red_card' then 'straight_red' else 'second_yellow_red' end
  loop
    -- Keep it if the player still has a card of that kind in that match.
    select exists (select 1 from public.match_events e where e.match_id = old.match_id and e.id <> old.id
        and coalesce(e.profile_id::text, (select tp.profile_id::text from public.tournament_players tp where tp.id::text = e.player_id::text limit 1), e.player_id::text) = old_profile
        and lower(coalesce(e.status, 'approved')) not in ('deleted', 'cancelled', 'void', 'rejected')
        and case d.sanction_type when 'yellow_accumulation' then lower(e.event_type) = 'yellow_card'
                                 when 'straight_red' then lower(e.event_type) = 'red_card'
                                 else lower(e.event_type) in ('second_yellow', 'second_yellow_red') end) into still;
    continue when still;
    update public.season_player_discipline set status = 'cancelled', reason = d.reason || ' (cancelled: the card was corrected or removed)', updated_at = now() where id = d.id;
    select tp.display_name into pname from public.tournament_players tp where tp.profile_id::text = old_profile and tp.tournament_id = d.tournament_id order by (lower(coalesce(tp.status, 'active')) = 'active') desc limit 1;
    select t.club_id into club from public.teams t where t.id = d.team_id;
    for uid in select unnest(private.transfer_club_staff(d.tournament_id, club)) loop
      insert into public.app_notifications (user_id, type, title, body, action_url, entity_type, entity_id)
      values (uid, 'discipline_card', format('Suspension cancelled: %s', coalesce(pname, 'player')),
        format('%s is no longer suspended. The card behind the suspension was corrected or removed by the match officials, so he can be selected.', coalesce(pname, 'Your player')),
        '/club-manager-dashboard?section=discipline', 'player', old_profile);
    end loop;
  end loop;
  if tg_op = 'DELETE' then return old; end if; return new;
exception when others then
  raise warning 'discipline_follow_card_correction: %', sqlerrm; -- never block a match correction
  if tg_op = 'DELETE' then return old; end if; return new;
end $$;
drop trigger if exists trg_discipline_follow_card_correction on public.match_events;
create trigger trg_discipline_follow_card_correction after update of event_type, status, player_id, profile_id or delete on public.match_events
  for each row execute function private.discipline_follow_card_correction();

-- A card moved back to a player re-activates the (unserved) suspension it created.
do $$
declare v text; n text;
begin
  v := pg_get_functiondef('public.apply_match_event_discipline'::regproc);
  if position('cancelled: the card was corrected' in v) = 0 then
    n := replace(v, 'do update set matches_suspended=excluded.matches_suspended,',
      $r$do update set status=case when public.season_player_discipline.status='cancelled' and public.season_player_discipline.reason like '%(cancelled: the card was corrected or removed)' and coalesce(public.season_player_discipline.matches_served,0)=0 then 'active' else public.season_player_discipline.status end, matches_suspended=excluded.matches_suspended,$r$);
    if n = v then raise exception 'apply_match_event_discipline: on conflict clause not found; not patched'; end if;
    execute n;
  end if;
end $$;

-- Check: trigger installed and the engine re-activates moved-back cards.
select (select count(*) from pg_trigger where tgname = 'trg_discipline_follow_card_correction') as correction_trigger,
  position('cancelled: the card was corrected' in pg_get_functiondef('public.apply_match_event_discipline'::regproc)) > 0 as moved_back_reactivates;
