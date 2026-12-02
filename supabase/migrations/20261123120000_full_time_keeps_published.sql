-- v323: results were un-published by their own full-time whistle.
-- Full Time publishes the result and then records a "full_time" event. Any change to match events marked the
-- result "correction required", so that marker undid the publication straight away. 54 finished matches were stuck
-- (Ability Cup: 22 of 24 group games), and group-to-knockout qualification, which only counts published results,
-- never filled the quarter-finals. Now match-clock markers (kick-off, half time, full time, periods, shoot-out start)
-- and no-change saves do not re-open a result. Real event corrections (goals, cards, subs...) still do.
-- The stuck results are restored and brackets refreshed. Safe to re-run.

create or replace function private.phase10_invalidate_on_canonical_change()
returns trigger language plpgsql security definer set search_path to '' as $function$
declare mid text; v public.match_verifications%rowtype;
  markers text[] := array['kickoff','half_time','second_half_start','second_half','full_time','period_start','period_end',
    'extra_time_first_half','extra_time_break','extra_time_second_half','penalty_shootout_start'];
begin
  -- WAUG event statistics use the verified Games record.
  if tg_table_schema='public' and tg_table_name='match_events' and exists(select 1 from public.matches where id=(case when tg_op='DELETE' then to_jsonb(old) else to_jsonb(new) end)->>'match_id' and waug_event_id is not null) then if tg_op='DELETE' then return old;else return new;end if;end if;
  -- Match-clock markers do not change the result.
  if tg_table_name='match_events'
     and lower(coalesce((case when tg_op='INSERT' then to_jsonb(new) else to_jsonb(old) end)->>'event_type',''))=any(markers)
     and lower(coalesce((case when tg_op='DELETE' then to_jsonb(old) else to_jsonb(new) end)->>'event_type',''))=any(markers) then
    return coalesce(new,old);
  end if;
  -- A save that changes nothing is not a correction.
  if tg_op='UPDATE' and (to_jsonb(new)-'updated_at')=(to_jsonb(old)-'updated_at') then return new; end if;
 mid:=coalesce(new.match_id,old.match_id); select * into v from public.match_verifications where match_id=mid;
 if found and v.verification_status in ('UNDER_REVIEW','VERIFIED','PUBLISHED') then
  update public.match_verifications set verification_status='CORRECTION_REQUIRED',source_revision=source_revision+1,official_events_verified=false,analysis_verified=false,statistics_verified=false,ratings_verified=false,updated_at=now() where match_id=mid;
  update public.match_verification_signoffs set status='INVALIDATED',invalidated_at=now(),invalidation_reason='Canonical source changed' where match_id=mid and verification_revision=v.current_revision and status='SIGNED';
  update public.matches set publication_status='CORRECTION_REQUIRED',official_verified_lock=false where id=mid;
 end if;
 return coalesce(new,old);
end $function$;

-- Restore results whose only "correction" was the full-time marker (competitions with automatic approval).
do $$
declare r record; n int := 0; skipped int := 0;
begin
  for r in
    select v.match_id, m.tournament_id from public.match_verifications v join public.matches m on m.id = v.match_id
    where v.verification_status = 'CORRECTION_REQUIRED' and lower(m.status) in ('completed','ft','finished','full_time')
      and m.waug_event_id is null and not private.requires_manual_verification(m.tournament_id)
      and exists (select 1 from public.match_events e where e.match_id = m.id and lower(e.event_type) = 'full_time' and e.created_at = v.updated_at)
  loop
    begin
      update public.match_verifications set verification_status = 'VERIFIED', organizer_review_status = 'APPROVED', official_events_verified = true,
        verified_at = coalesce(verified_at, now()), notes = 'Approved automatically at full time (restored v323)', updated_at = now()
      where match_id = r.match_id;
      update public.matches set publication_status = 'PUBLISHED', result_under_review = false where id = r.match_id;
      n := n + 1;
    exception when others then
      skipped := skipped + 1; -- e.g. an old knockout game whose next round has been played: left for the organiser
      raise notice 'not restored %: %', r.match_id, sqlerrm;
    end;
  end loop;
  raise notice 'restored % results, % left for the organiser', n, skipped;
end $$;

-- Fill knockout places from finished groups.
do $$
declare t record;
begin
  for t in select id from public.tournaments where qualification_rules->>'early_bracket' = 'true' loop
    begin perform private.refresh_bracket_qualifiers_v190(t.id);
    exception when others then raise notice 'bracket % not refreshed: %', t.id, sqlerrm; end;
  end loop;
end $$;

-- Check: Ability Cup quarter-finals.
select s.slot_number, s.home_placeholder, s.home_team_name, s.away_placeholder, s.away_team_name
from public.knockout_slots s where s.tournament_id = 'tournament-3e8b4024-8b62-4197-9251-61067840e078' and s.round_number = 1 order by s.slot_number;
