# Release v74.6.179 (2026-11-01)

## Stale tabs after a deploy
- Problem: a tab opened before a deploy keeps running the previous release. When it later loads a part of the app on demand (e.g. the player-list download), it asks for a file name from the old build that no longer exists on the server (404, e.g. `squadDocumentService-DkHtV3jC.js`). The existing recovery only ran during the initial loading screen, so the action simply failed.
- Fix (`index.html`): once the app has loaded, a missing release file now shows a small bar, "SKOR has been updated. Reload to continue", with a Reload button. The page never reloads on its own after loading, so unsaved form work is not lost. The initial-load automatic recovery is unchanged.
- Tested in a browser against the production build: bar appears, no automatic reload, Reload loads a fresh copy.

## Notes
- The single 500 from `build_competition_sponsor_report_v1` (campaigns section, 14:42 UTC) could not be reproduced: the report returns for 7/30/90/365 days and all time in under 2 s, and no database error was logged. A brief burst of 503/521 errors across many endpoints was also seen at 12:21 UTC.

Service worker release: v74.6.195.
