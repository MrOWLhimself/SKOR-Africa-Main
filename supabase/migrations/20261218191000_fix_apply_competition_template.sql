-- skor_apply_competition_template failed on every call with 22P02 "malformed array literal: match_rules"
-- (HTTP 400 in the app): `applied := applied || 'match_rules'` makes Postgres read the bare string as an
-- array literal. The match-format card and the competition wizard could not save match length or points.
-- Fix: array_append(applied, '...'::text). Nothing else in the function changes.
--
-- Rollback: execute the old definition stored in audit_logs (TEMPLATE_RPC_FIXED, old_value->>'def').

do $$
declare d text; n text;
begin
  d := pg_get_functiondef('public.skor_apply_competition_template(text,jsonb)'::regprocedure);
  insert into public.audit_logs (action_type, entity_type, entity_id, summary, old_value, new_value)
  values ('TEMPLATE_RPC_FIXED', 'system', 'skor_apply_competition_template',
    'Fix malformed array literal (400) when applying competition match rules', jsonb_build_object('def', d), '{}'::jsonb);
  n := regexp_replace(d, 'applied := applied \|\| (''[a-z_]+'');', 'applied := array_append(applied, \1::text);', 'g');
  if position('applied := applied ||' in n) > 0 or n = d then raise exception 'skor_apply_competition_template did not match the expected text'; end if;
  execute n;
end $$;
