-- GATIG 2026 integrity correction: two Athletics finals were marked completed/verified
-- before their scheduled 2026-09-04 event date. Preserve the schedule, clear premature
-- verification and remove premature medal awards.
update public.game_events
set status = 'scheduled',
    verification_status = 'unverified',
    verified_by = null,
    verified_at = null,
    actual_end_at = null,
    updated_at = now()
where game_id = '4bb02808-e763-4aac-95c5-7c60db38085e'
  and event_date > current_date
  and lower(coalesce(status,'')) in ('completed','finished','ended','closed','full time','full-time','full_time','ft');

delete from public.game_medals gm
where gm.game_id = '4bb02808-e763-4aac-95c5-7c60db38085e'
  and gm.event_id in (
    select ge.id from public.game_events ge
    where ge.game_id = '4bb02808-e763-4aac-95c5-7c60db38085e'
      and ge.event_date > current_date
      and lower(coalesce(ge.status,'')) = 'scheduled'
      and ge.title in ('Long Jump Male Final','Shot Put Male Final')
  );
