# SKOR Africa v241: no more broken pages after an upload

When a new release is uploaded, the old build's JavaScript files are replaced. Tabs that were already open still asked for
the old files and got 404s (e.g. CompetitionFollowControl-*.js, PushAlertsButton-*.js), so pages failed to open.

- The app now reloads once by itself when that happens and picks up the new build.
- A 20-second guard prevents reload loops.
- The error screen also reloads by itself for this case.
- Includes the v240 Live Centre.

Database fixes already applied live (no upload needed): Man of the Match credited to player records, dead image links cleared.
