-- Applied live 2026-11-09.
-- 1) private.skor_fan_notify queued phone pushes without recipient_email (NOT NULL), so for anyone with phone alerts
--    on the insert failed and the function's exception handler rolled back the in-app alert too: those users got
--    no fan alerts at all. Push does not use the email; the job now stores ''.
-- 2) Lineup approved/locked alerts no longer repeat an old "changes requested" note.
do $$
declare d text;
begin
  d := pg_get_functiondef('private.skor_fan_notify(uuid[],text,text,text,text,text,text,text)'::regprocedure);
  if position('recipient_user_id, recipient_email, subject' in d) = 0 then
    d := replace(d, 'insert into private.communication_jobs (event_key, kind, recipient_user_id, subject', 'insert into private.communication_jobs (event_key, kind, recipient_user_id, recipient_email, subject');
    d := replace(d, 'select p_key || '':'' || u, ''fan_push'', u, left(p_title, 120)', 'select p_key || '':'' || u, ''fan_push'', u, '''', left(p_title, 120)');
    execute d;
  end if;
  d := pg_get_functiondef('private.trg_alert_lineup_status()'::regprocedure);
  d := replace(d, 'then new.rejection_reason else new.change_request_notes end', 'then new.rejection_reason when st = ''CHANGES_REQUESTED'' then new.change_request_notes end');
  execute d;
end $$;
