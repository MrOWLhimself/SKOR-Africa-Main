# Release 74.6.344: coach area

Run the database update first: `supabase/migrations/20261208120000_coach_area.sql` (paste it into the Supabase SQL editor and run it; every value in the final check row should be `true`). It is safe to run again. If the app goes live before the SQL, the coach home still works and the new parts show "still being switched on".

## Coach home (/coach)
- Next match card: opponent, date, venue, a kick-off countdown and the lineup status.
- Squad counts: fit, doubtful, injured or away, suspended.
- "This week" checklist: mark availability, pick and submit the lineup, read the opponent report, and rate players and add notes for the last unreported match. Each item has one button.
- Form for the last five results (tap one to open its report), plus the season record and clean sheets.
- Later fixtures are folded away.

## Squad (/coach/squad)
- Mark each player Fit, Doubt, Injured or Away with one tap. It saves straight away and undoes itself if the save fails.
- Suspended players are marked automatically from the discipline records.
- "Not fully fit" filter, and a button to go to the lineup picker.
- The lineup picker now shows Doubtful / Injured / Away next to each player.

## After the match (/coach/match-report)
- Rate each player who played 1 to 5 stars, and write private notes.
- Drafts stay on the phone until saved, so a weak connection doesn't lose them.
- Only the team's own coaches and club staff can see reports and availability. Competition organisers and other teams cannot.

## Reminders
- Approved head and assistant coaches get a lineup reminder about 24 hours and 3 hours before kick-off if no lineup is in. Club staff who already get reminders are not sent a second one.

## Database (new)
- Tables `coach_player_availability` and `coach_match_reports`. Row-level security is on and there is no direct access; everything goes through the functions below.
- Functions `skor_coach_squad`, `skor_set_player_availability`, `skor_coach_match_report` and `skor_save_coach_match_report`, plus helper `private.is_team_staff`.
- Scheduled job `skor-coach-lineup-reminders` runs every 10 minutes.
