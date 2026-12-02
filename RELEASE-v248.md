# SKOR Africa v248: single match ownership and where to create one

## Problem
"Fresher Female Final" (Staylite vs Freshers) was created outside the app (no request from the site). It was saved with
the organiser email only: no created_by and no organizer_id.
- The dashboard listed single matches by organizer_id only, so it didn't show.
- The manage page and lineup access recognised the organiser by account ID only, so the organiser couldn't manage it
  even though the database allowed them to.

## Fixes
- **Database** (run SKOR-single-match-owner.sql):
  - every single match now gets an owner on save: the signed-in user, or the account with the organiser email;
  - existing ownerless matches are backfilled, with their linked match rows;
  - lineup access uses the same owner rule as editing (owner, organiser email or admin).
- **Dashboard:** "My single matches" includes matches you created, where you're the organiser, or where your email is the
  organiser email.
- **Manage page:** the organiser is also recognised by email.
- **Goal score:** the latest score is read before adding a goal, so two devices or an old page can't overwrite each other.
- **Where to create a single match:**
  - Dashboard quick actions: new "Single Match" tile (next to Create Event);
  - Competition dashboard → Matches: new "Single match" button.
