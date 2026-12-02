# v74.6.195 – Man of the Match on Match Desk, notification sound, kick-off countdown, match-day lifecycle

- Match Desk: "Man of the Match" button. Pick a player who appeared; the top-rated player from the rating engine is
  marked. Saves through the existing MOTM confirmation (counts toward MOTM awards and records).
- Notification bell: two-note chime + vibration (Android) + bell shake when new notifications arrive; checks every
  30 s. Sound on/off on the Notifications page. Browsers need one tap on the page first before they allow sound;
  iPhones do not allow vibration from websites.
- Competition page countdown now counts to the first scheduled match's kick-off (date and time, Lagos), and shows
  "Tournament underway" once any match has started.
- Database (SQL `20261103100000_matchday_lifecycle_and_club_squad.sql`):
  - Tournament (and season) switch from Open to Live when the first match kicks off; tournaments already playing fixed.
  - Competition closes automatically after the final for results that are live/synced, not only formally published;
    semi-finals / quarter-finals / third-place matches can no longer be taken for the final.
  - Players registered directly to a competition for a club team are added to the club's squad (and backfill of
    about 2,900 existing registrations).
