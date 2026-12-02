-- SKOR Africa v71.22.1
-- FASU Phase 3 staging hotfix discovered during authenticated RLS verification.
grant usage on schema private to authenticated;
revoke usage on schema private from anon;
comment on schema private is 'Internal SKOR/FASU helper schema. Authenticated may resolve explicitly granted helper functions; anon has no schema usage.';
