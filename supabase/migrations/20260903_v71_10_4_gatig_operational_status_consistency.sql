update public.game_events
set operational_status = 'scheduled',
    operational_note = 'Future event restored to scheduled state by GATIG data integrity audit.',
    updated_at = now()
where game_id = '4bb02808-e763-4aac-95c5-7c60db38085e'
  and event_date > current_date
  and lower(coalesce(status,'')) = 'scheduled'
  and lower(coalesce(operational_status,'')) in ('completed','finished','ended','closed');
