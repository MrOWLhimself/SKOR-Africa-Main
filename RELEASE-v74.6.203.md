# v74.6.203 — Lineups on the Match Desk, contact privacy, player profiles, card reasons, pass reissue

## Already live in the database
- **Lineups lock at kick-off.** Starting a match locks every submitted (or approved) lineup and turns it into on-pitch players and bench. Before, only "Approve and lock" did this, and 24 finished matches still had unapproved lineups. The match in play (ROCK BOYS FA v IMMACULATE FC) was fixed: 17 and 16 players.
- **Player profile on registration.** Every registration gets a SKOR player profile straight away, or is linked to the existing one (same club squad entry, or the same person by account, email or phone; never by name alone). 321 missing profiles were filled in; the 225 left are WAUG athletes handled by Games operations.
- **Player accounts are linked correctly.** "My match day pass" and "You made the Team of the Week" were looking in the wrong table; 1,356 players with accounts are now found.
- **Reissue a lost pass** (organiser or club manager).

## In this app release
- **Match Desk shows submitted lineups** before kick-off (starters on the pitch, substitutes on the bench) instead of the whole squad.
- **"Lineups waiting for your approval"**:
  - at the top of the competition dashboard, on every tab;
  - on the Match Desk for that match;
  - one tap "Approve & lock", plus a link to the detailed review.
- **Card reasons on the Match Desk.** When confirming a yellow or red card, pick the Law 12 reason; it is saved with the card and printed on the referee report.
- **Pass reissue button** on the printable passes page.
- Visitors who are not signed in now load only public columns from the player, squad, profile, registration and team tables.

## Run AFTER uploading this release
`20261103200000_hide_contacts_from_public.sql` hides these from anyone not signed in:
- player phone, email and pass code;
- squad phone and email;
- profile email, phone, WhatsApp, agent contacts and date of birth;
- team registration manager email, phone and captain WhatsApp;
- team captain WhatsApp, manager email, payer email and Paystack reference.

Uploading first matters: an older copy of the app asks for every column and would get an error.
