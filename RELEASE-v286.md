# SKOR Africa v286: referee workflow, end to end

## Referees
- /referee/onboarding: create or edit the referee profile (photo, badge, licence, association, sports, availability,
  location, bio, public or not). Saving links every assignment and competition invitation made with the same
  account or email (the XMAS CUP crews link as soon as those officials save their profile), and turns a fan or
  player account into a referee account.
- /referee-dashboard (rebuilt): invitations to competition referee lists (accept / decline), assignments in every
  role (referee, assistants, fourth official, reserve, commissioner) with accept / decline (reason goes to the
  organiser), reports due, upcoming, history, crew per match, organiser rating per match, record (matches, as
  referee, as assistant, finals, cards, reports, organiser rating), SKOR rating and rank; links to public profile,
  digital ID and rankings. Signed-in users with the referee role land here from /dashboard; anyone else with
  assignments sees a "You're a match official" banner on their dashboard.
- /referee/match/:matchId: match console with line-ups, live events and incidents. Depending on the competition's
  rights, the referee (or commissioner) records cards and injuries, or every Match Desk event, through the same
  shared match operation as the Match Desk (same validation, stats and tables). Starting, finishing, result and
  reopen stay with the organiser. Incidents are logged for the organiser.
- /referee/report/:matchId: the referee's report (score, cards, penalties, pitch, weather, attendance, delay,
  interruptions, discipline, incidents, protests, remarks): save draft, submit; returned reports reopen with the
  organiser's note; accepted reports count towards the SKOR rating. Print / save as PDF.

## Organisers (competition and tournament dashboards: "Referees" tab)
- Fixtures & crews: six crew slots per fixture, filled from the referee list or by email; replacement history kept;
  filters for upcoming, no referee yet, completed; report status per fixture.
- Referee list: search SKOR referees by name, email or phone, or invite by email (invitation email with a link to
  create a profile); see matches here / total and SKOR rating; remove.
- Reports & ratings: open and accept or return referee reports; rate each official (control, consistency,
  communication, reporting, professionalism).
- Settings: match-day rights (view only / cards and incidents / full match), officials must accept assignments,
  reports required, ratings on, show crew on the public match page.
- The fixture editor's single referee picker remains and points to the Referees tab for full crews.

## Everywhere else
- Public match page: "Match officials" box with the confirmed crew (names link to public referee profiles).
- Account menu: "Referee dashboard" for referee accounts; Explore menu: "Referees" rankings.
- Rankings page: "Create your free profile" call to action; public profile: "Edit my profile" for the owner and
  "Verify referee" for admins, plus page titles and previews.
- Notifications: email / Telegram / push for assignments (now also for invitations waiting for a reply), in-app
  notices for assignments, responses, report submitted / accepted / returned.

## Database (run in the SQL editor)
- 20261118360000_referee_workflow.sql: skor_ref_* functions, tournament_referee_settings, referee list columns,
  rating per official, fixed stats (declined or replaced assignments no longer count; only completed matches),
  crews marked completed at full time, public officiating history includes accepted assignments, the Match Desk
  event functions accept officials the competition allows, invitation email template.
