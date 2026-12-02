# Release v74.6.181 (2026-11-01)

## Phone alerts (web push, no Firebase)
- **Turn on phone alerts** button: in the follow dialog (when "Web push" is on) and in the notification centre. It actually subscribes the device; the old "Web push" switch only saved a preference and never subscribed, so nobody received push.
- Clear guidance when push is not possible: on iPhone, add SKOR to the Home Screen first (iOS 16.4+); if blocked, allow notifications for skor.africa in browser settings.
- Turn off per device. Subscriptions stored in `push_subscriptions` (platform `web`); expired devices are switched off automatically.

## What goes to phones (to avoid spam)
- By default: full-time results for followed competitions, plus personal notices already set up for push (suspension, match reminders 24 h and 2 h, rescheduled fixtures, official assignments, man of the match).
- Kick-off, goals and half time: in-app only, unless the user turns on "Live match phone alerts" in the notification centre (new `push_live`, default off).
- At most 8 follower phone alerts per person per 24 hours.

## Backend (applied in production)
- Migration `20261101140000_follower_web_push_alerts`: `notification_preferences.push_live`; follower match alerts create `follower_push` jobs (tested in a rolled-back transaction: full time creates a push job, goals do not).
- `skor-communications-worker` v9: delivers `follower_push` with the existing VAPID keys; health check passed.

Service worker release: v74.6.197.
