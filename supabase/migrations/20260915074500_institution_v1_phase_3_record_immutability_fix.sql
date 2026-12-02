-- Allow the evaluator to attach the canonical current-record row immediately after verification.
-- All other verified event changes continue through the controlled recalculation context.
create or replace function private.prevent_verified_record_event_mutation()
returns trigger language plpgsql set search_path=pg_catalog,public as $$
begin
  if old.verified_at is not null and current_setting('skor.record_recalculation',true) is distinct from 'on' then
    if tg_op='UPDATE' and old.record_id is null and new.record_id is not null
       and (to_jsonb(new)-'record_id')=(to_jsonb(old)-'record_id') then
      return new;
    end if;
    raise exception 'Verified record events are immutable. Use the controlled recalculation workflow.';
  end if;
  return new;
end $$;
