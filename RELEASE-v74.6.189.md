# v74.6.189 – Organiser-added clubs unclaimed, dashboard switch, one fixture order for competition and edition

## Clubs added by an organiser
- "Add club" in the organiser's competition no longer makes the organiser the club's (or team's) manager. The club is
  created **unclaimed** so the real club can claim it, and the form no longer pre-fills the organiser's own name, email or WhatsApp.
- Converting a team to a club: the competition organiser does not become the club manager either.
- Existing data (applied, `20261102120000_organizer_added_clubs_unclaimed.sql`): 29 clubs were released from the organiser
  who created them (24 FUOYE, 2 HUPERECHO, 2 Inter Hostel, plus 1). Clubs claimed by a real person keep that owner; only
  the organiser was removed. 26 teams no longer list the organiser as team manager. They no longer appear as "my club"
  for the organiser.

## Switch dashboard
People who are both organiser and club manager (or player) get a **Switch dashboard** bar at the top of the organiser
dashboard and My Club. The last choice is remembered, so /dashboard opens where they left off. Club-only accounts now
land on My Club. The workspace list uses the same club rule as My Club, and organiser includes staff access.

## Organiser dashboard
- Section menu (Home, Competitions, Matches, People, Settings) now shows on phones; before it was hidden below tablet size.
- Upcoming / today / awaiting-result lists use the shared fixture order (times like 9:00 sorted correctly, undated last).

## Competition page vs tournament (edition) page
Both already load the same edition data. They now share one fixture order: the tournament page broke on times like
"9:00" and the competition page put undated fixtures first, so their "Next match" could differ.

## Pending (SQL file to run)
`20261102121000_presemester_duplicates_and_totals.sql`: deletes 4 empty duplicate "PRE-SEMESTER CUP" competitions and
corrects the TASFUED Fresher's Cup goal total (182 shown, 218 actual).
