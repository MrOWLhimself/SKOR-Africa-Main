alter table public.clubs add column if not exists legacy_trophy_count integer not null default 0;
-- Known verified legacy count which predates identifiable season rows.
update public.clubs set legacy_trophy_count=greatest(legacy_trophy_count,1) where id='6a0fda74e60208ac59485b63';
