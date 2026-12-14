# Release 352: Past players

Version 74.6.352, 14 December 2026. Builds on release 351 (upload 352 instead of 351; it includes 350 and 351).

## The problem
When a student graduates or a player leaves, the club had only "Released", which hid the player completely.
Clubs lost the record of who played for them.

## What changed
- Club managers can now mark a player as **Graduated**, **Transferred**, **Left the club** or **Retired**.
  - One player at a time: Edit player > Status.
  - In bulk, for the end of a session: Club roster > "Mark players who left", tick the players, choose the reason, confirm.
- Past players leave the squad. They cannot be picked for new matches, squads or awards, exactly as before
  (they keep status `released` everywhere the platform checks).
- The club roster has a new **Past Players** section with the reason, the year and an "Edit / return" button.
- The public club page (Squad tab) has a new **Past players** list: name, position, "Graduated 2026",
  appearances, goals and assists from their competitions with the club, and a link to their player profile.
  Their old competition entries no longer appear in the current squad.
- A past player who is registered for a new competition with the club comes back into the squad automatically.
- Players released before this release have no reason. They stay hidden on the public page until a manager sets one.

## Database (applied live)
- `20261214160000_team_players_past_players.sql`:
  - `team_players.departure_reason` (graduated, transferred, left, retired);
  - a trigger that dates departures and clears them on return;
  - automatic return on a new competition registration;
  - the public catalog now includes the reason.
- `20261214161000_club_mark_past_players.sql`:
  - `skor_club_edit_player` accepts the reasons;
  - new `skor_club_mark_past_players` for bulk marking (club managers only);
  - public read of the new column.
