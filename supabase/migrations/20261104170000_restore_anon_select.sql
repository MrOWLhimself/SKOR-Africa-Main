-- (Applied live 2026-11-04.) Emergency rollback of 20261103200000_hide_contacts_from_public: column-level grants broke every
-- public read that uses select=* (signed-out visitors got 401 and "Competition could not load"; 561 failures in 6 hours).
-- Contact hiding returns once the app reads only public columns (planned in the next release).
grant select on public.tournament_players to anon;
grant select on public.team_players to anon;
grant select on public.profiles to anon;
grant select on public.team_registrations to anon;
grant select on public.teams to anon;
grant select on public.player_profiles to anon;
