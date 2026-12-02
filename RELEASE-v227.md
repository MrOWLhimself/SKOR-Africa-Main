# Release v227 (app 74.6.208)

- Team officials on the match-day lineup. The lineup page (steps "Roles and bench" and "Review") has a Team officials section: name plus role (Head coach, Assistant coach, Goalkeeper coach, Team manager, Physiotherapist, Team doctor, Kit manager, Team official), up to 12. People already on the club's staff list appear as one-tap picks. Officials can be saved even after the lineup is locked, until the match is finalised. The organiser can add them too, from the same page.
- The start list, match sheet and referee report print the match-day officials. If a team entered none, its club staff is used. Before this, the documents read a staff table the club dashboard never writes to, so they always said "None recorded".
- SQL (applied live): supabase/migrations/20261104120000_lineup_team_officials.sql adds match_lineup_submissions.team_officials, skor_set_lineup_officials and skor_lineup_officials.
