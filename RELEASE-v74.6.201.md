# v74.6.201 — Phone alerts fixed, plus fan alerts

## Already live (edge functions deployed)
- **Phone push was broken for everyone.** Browsers were given one VAPID public key (edge-function environment) while the worker signed with another (vault). Every push failed with `VapidPkHashMismatch`; only 2 push jobs were ever attempted and both failed. Email (671 sent) and Telegram were fine.
  - `communications-engine` (v18) now serves the vault key, the same one the worker signs with.
  - `skor-communications-worker` (v10) now also delivers the new `fan_push` alerts.

## Needs this release uploaded
- Phones re-subscribe by themselves. A device that allowed alerts with the old key is detected about 4 seconds after sign-in; its old subscription is switched off and a new one saved. No action is needed from fans.
- A small "Turn on alerts" prompt appears at the right moments: after a prediction, a Fan MOTM vote, a Team of the Week vote, a fan check-in and saving a fantasy team. It hides once alerts are on, when the browser can't do push, or for a week after "Not now". iPhone users get the "Add to Home Screen" instruction.

## Run in the Supabase SQL Editor (after the five earlier files)
`20261103170000_fan_alerts.sql`: in-app and phone alerts for:
- Prediction scored ("Exact score! +21 points"), to the predictor.
- Fan Man of the Match open, to fans who predicted, checked in or posted banter on that match.
- Team of the Week: "vote open" to competition followers; "is out" to followers and voters; "You made the Team of the Week" / "You are Player of the Week" to selected players with a SKOR account.
- Banter reply, to the person replied to (at most one every 10 minutes per message).
- Fantasy deadline in 2 hours, to that competition's managers (checked hourly).

Each alert has a unique key, so nobody is alerted twice. Alerts never block a match, prediction or award update; if one fails, it is skipped with a warning.
