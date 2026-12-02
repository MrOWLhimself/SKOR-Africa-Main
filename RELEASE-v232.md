# SKOR Africa v232 (app 74.6.213, service worker v74.6.229)

## Alerts with sound
- Phone sound: audio now unlocks on iPhone (touchend/click plus a silent unlock sound). Before, iPhones never unlocked it, so the chime never played. The iPhone silent switch still mutes web sound.
- When a new alert arrives, a pop-up shows its title, message and an Open button, not just the number on the bell.
- Lineup, squad and registration alerts use a stronger three-note chime and a longer vibration, and stay on screen until tapped.
- "Turn on phone alerts" prompt on the organiser competition dashboard and on the team lineup page. Phone alerts also sound when the app is closed.
- DB (SKOR-alerts-and-shootout.sql):
  - organisers are alerted when a team registers, submits a squad or submits a lineup;
  - team managers are alerted when a squad is approved or rejected, and when a lineup is approved, locked, rejected or sent back for changes (with the organiser's note);
  - the person who did the action is not alerted.

## Penalty shootout
- The public match page (Events tab) shows a Penalty Shootout panel with the score and the winner.
- Each kick (taker, scored or missed) is now saved when the organiser confirms the shootout, and shown kick by kick. Kicks are stored on the match, so they never count as goals in stats. Needs the same SQL file.
