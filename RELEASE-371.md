# Release 371 · No-goalkeeper option, rating and upload fixes

Includes everything from v368, v369 and v370. If those were not uploaded yet, upload this one instead.

## No-goalkeeper option
- Organisers of 3s, street and Skor Ballers games can set the format's goalkeeper to **none**.
- Squad and lineup builders then have no goalkeeper slot and no keeper flag.
- Match desks (SKOR desk, station desk, add-event panel) hide Save and other goalkeeping events; the rolling
  substitutions board turns off the long-press goalkeeper change.
- Ratings treat everyone as outfield players; clean sheets stay with the team, not a player.
- Team of the Week shapes have no goalkeeper row and read "1-1-1 · no keeper".
- Competitions that keep a goalkeeper, and all legacy competitions, are unchanged.

## Fixes (server side, already live)
- Saving a competition's match rules template no longer fails with a 400 error.
- Player photos and Fan League posts accept images uploaded through the media library
  ("Upload the photo from this page" error on club join pages).
- Small-sided rating switched on for new 3s, 4s, 5s, 6s and futsal matches.
