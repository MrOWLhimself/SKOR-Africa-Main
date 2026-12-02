-- Access is only through scoped, audited RPCs. Direct metadata access is denied.
create policy waug_lineup_metadata_private on public.waug_lineup_submissions for all to anon,authenticated using(false) with check(false);
