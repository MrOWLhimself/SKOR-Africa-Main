-- v311b: allow score-correction entries in the Club Credits history (needed by v311's reward correction).
alter table public.tournament_credit_ledger drop constraint if exists tournament_credit_ledger_entry_type_check;
alter table public.tournament_credit_ledger add constraint tournament_credit_ledger_entry_type_check check (entry_type = any (array[
  'starting_allocation','match_reward','match_correction','transfer_income','transfer_spend','manual_adjustment']));
-- Check: should list match_correction
select pg_get_constraintdef(oid) as allowed_entries from pg_constraint where conname = 'tournament_credit_ledger_entry_type_check';
