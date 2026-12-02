# SKOR Africa v259: Club managers can re-edit player registrations

## Already live (database)
- Migration `20261117120000_manager_reedit_players.sql`:
  - `skor_club_edit_player`: edit a club squad player (name, position, shirt, WhatsApp, email, photo, status) with duplicate name/email/shirt checks; optionally copies the change to the player's competition entries.
  - `skor_edit_competition_entry`: edit a competition entry. Open squad: applied at once (with duplicate shirt check). Approved squad: becomes a change request. Organisers' own edits apply directly. Players can still edit their own entry.
  - `tournament_player_change_requests` + `skor_review_competition_change` (approve / reject / withdraw) + `skor_competition_change_requests`.

## In this upload
- Club dashboard → Squad: Edit button on every player (and "Edit / re-activate" for released players), with photo replacement and "Also update this player in competition squads".
- Competition squad: "Edit entry" while open; "Request change" after approval, with a "Waiting for organiser approval" list and Withdraw.
- Organiser registration dashboard: banner with the number of waiting requests; each club's squad review shows old → new values with Approve / Reject.

## Still to run (from earlier)
- SKOR-squad-profile-merge.sql (duplicate squad entries such as Jaiyeola).
