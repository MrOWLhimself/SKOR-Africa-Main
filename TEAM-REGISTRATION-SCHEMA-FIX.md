# Team registration schema compatibility fix

Applied to the connected production database on 22 October 2026.

The deployed RegisterTeamDialog sent registration_kind to teams, but that column was absent. A payload comparison also found missing club contact, season enrollment and standings linkage fields. The additive migration in supabase/sql/team-registration-schema-compat.sql supplies all eleven fields without changing existing registrations, permissions or payment amounts. PostgREST schema reload was requested.

Verification: the public REST API returned HTTP 200 for projections of all new fields on teams, clubs, season_clubs and standings. scripts/verify-team-registration-schema.sql exercised the full deployed save sequence as the authenticated organizer role, including new club, team, registration, existing-season-link lookup, team registration link and standings. The sequence passed and rolled back. Season synchronization was checked to create only one team. No test clubs or teams remained afterward.

No frontend changes or Hostinger upload are required. Tracking-prevention, PWA install-banner and Grammarly extension messages are separate from the missing-column failure.

The earlier football walkover implementation remains a draft outside the source release and has not been applied.
