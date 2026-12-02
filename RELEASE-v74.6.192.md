# v74.6.192 – One organiser dashboard

## Why two different organiser pages
Same page (/organizer-hub), different data: FUOYE and HUPERECHO competitions were created by another account, while
their organisers created the tournament inside them and had no access to the competition. The hub only found the
tournament and listed it under "Other tournaments", which opened the old tournament control room (a second page for
the same job).

## Fixed
- Organiser hub: a competition counts as yours when you run its tournament, so it appears under "Your competitions";
  "Other tournaments" now only lists standalone tournaments.
- The old tournament control room (/organizer/tournament) now opens the competition workspace for any tournament that
  belongs to a competition. Its only unique feature, Transfers, moved into the competition workspace (More → Transfers).
- Season links (/season?id=) and shared workspace links open the competition workspace directly.
- SQL `20261102170000_organizer_access_and_analysis_fix.sql` (to run): gives the 2 organisers organiser access to their
  competitions, grants it automatically for future tournaments, and fixes the Match Desk analysis-event error.

## One purpose, several pages (remaining)
- Organiser: /organizer-hub (main), /dashboard?classic=1 (old tools page, kept under More), /organizer/tournament (now redirects).
- Club: /my-club (main), /club-manager-dashboard (advanced tools), /club-os (documents/website), /my-teams = /team-dashboard (team view).
