# SKOR Africa v238 (app 74.6.219, service worker v74.6.235)

Clean sheets.
- Database (already live): clean sheets were never calculated. Every player match record on the platform had clean_sheet = false. A new step runs after every stats rebuild: for each completed match, the team's starting goalkeeper (from the submitted lineup, or the player recorded or registered as goalkeeper) gets a clean sheet when the team conceded 0, and goals conceded is stored for keepers.
- Backfill: 35 clean sheets across the platform, 7 in the FUOYE Champions League. Ten more FUOYE games had a team concede nothing, but those teams never submitted a lineup and have no player records for the game, so no keeper can be credited.
- Competition page → Statistics: new "🧤 Clean Sheets" leaderboard.
