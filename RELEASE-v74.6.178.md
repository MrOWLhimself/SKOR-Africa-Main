# Release v74.6.178 (2026-11-01)

## Knockout fixtures: round names and order
- Knockout fixtures are now grouped and labelled by what is being played: Round of 32, Round of 16, Quarter-finals, Semi-finals, Third-place match, Final. They no longer show "Round 2" or "Round ?".
- The third-place match is now listed before the final on fixture lists, results and brackets.
- Stored names are normalised (`third_place`, `3rd Place Playoff`, `semifinal`, `Quarter-final 3`, a cut-off "Round of"...).
- Knockouts saved with no round names or numbers (e.g. 1xCup 2026) are named from the bracket itself: rounds are worked out in date order and the third-place match is identified as the match between the two semi-final losers.
- Group/league rounds still show "Round N" and come before the knockout rounds.
- New shared helper `src/lib/knockoutRounds.js`, used by the public competition page (fixtures, results, bracket, match cards), the organiser fixtures tab, and the public/TV knockout bracket. Bracket previews list the third-place match before the final.
- Tests: `tests/unit/knockoutRounds.test.mjs`.

## Organiser player list downloads
- "Download player list" on the organiser competition dashboard now downloads exactly the squad shown on the club card. It previously re-read the team and failed with an error when the team's record did not match the season's tournament (48 of 332 season registrations) or the lookup returned nothing.
- Downloads use a sturdier save routine (link attached to the page, URL kept alive), which is more reliable on phones.
- New "Download list (CSV)" button on the "All registered players" list, exporting the list as filtered (team, player, shirt number, position, registration status). Opens in Excel/Google Sheets; protected against spreadsheet formula injection.

Service worker release: v74.6.194.
