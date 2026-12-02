-- match_analysis_events gained required client_event_id / captured_at columns, but the live-capture function
-- (phase6_record_analysis_event) never sets them, so every analysis event (tackle, pass...) failed.
-- Fill them automatically for any writer that leaves them empty.
create or replace function private.fill_analysis_event_client_fields()
returns trigger language plpgsql set search_path to '' as $function$
begin
  new.client_event_id := coalesce(new.client_event_id, new.idempotency_key, gen_random_uuid());
  new.captured_at := coalesce(new.captured_at, new.created_at, now());
  return new;
end $function$;
drop trigger if exists trg_fill_analysis_event_client_fields on public.match_analysis_events;
create trigger trg_fill_analysis_event_client_fields before insert on public.match_analysis_events
  for each row execute function private.fill_analysis_event_client_fields();
