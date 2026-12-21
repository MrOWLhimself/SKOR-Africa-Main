# SKOR Africa v74.6.378

Frontend only. No database or edge function changes.

## Notifications
- Red unread count on the installed app icon (Home Screen, dock, taskbar) using the App Badging API. It follows the bell count, goes up by one for each phone alert that arrives while the app is closed, goes down when an alert is tapped, and clears on sign-out.
  - Works on: iPhone/iPad Home Screen app (iOS 16.4+, notifications allowed), Windows, macOS, ChromeOS.
  - Android: the launcher shows its own dot while SKOR alerts are in the notification shade (Android does not allow apps to set a number).
- New monochrome status-bar icon (`/badge-96.png`) instead of the full-colour icon, which Android showed as a white square.
- Phone alerts now carry a type: goal, kick-off, half time, full time, card, coming up, action needed, awards, news. Each gets its own mark, label, vibration and button ("Watch live", "See result", "Read story", "Open").
- Alerts for one match replace each other (kick-off → goal → half time → full time) instead of stacking.
- "Action needed" alerts (lineups, squads, registrations, assignments) stay on screen until handled.
- Payload may now include `image`, `actionTitle`, `type`, `timestamp` (optional; current sender works unchanged).
- Bell count is red. Inbox rebuilt: icon and colour per alert type, relative time ("5m ago"), red unread dot, two-line preview.

## Player profiles
- Three visibly different tiers on /athlete/<slug>:
  - Verified (ID approved by SKOR): gold ring around the photo, gold seal on the photo and after the name, "Verified athlete" badge, "Identity and age checked by SKOR", warmer hero glow and gold underline.
  - Claimed (not yet verified): "Claimed profile" badge; the owner sees "Get verified: upload your ID", linking to the request form on their CV page (/player/cv/<slug>#verify).
  - Unclaimed: plain hero with dashed photo frame and the existing "Claim this profile" card.
- The match-data badge is now "SKOR match record" so it is not confused with identity verification.

## Checks
- Build PASS, unit and reliability tests pass, mocked screenshots of all three profile tiers on phone and desktop with no page errors.
