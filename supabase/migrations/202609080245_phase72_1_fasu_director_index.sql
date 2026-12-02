-- Cover the optional sport-scoped operator-role foreign key.
create index if not exists fasu_operator_roles_sport_fk_idx
on public.fasu_operator_roles(sport_id)
where sport_id is not null;
