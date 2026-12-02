# SKOR Africa v256: club logos everywhere teams appear

## Database (applied live)
- Teams without a logo now take their club's logo. Every team whose club has a logo now has one; none are left with the logo
  only on the club.
- New teams take the club logo automatically, and changing a club logo updates its teams.

## App: shared TeamCrest (team or club logo, or initials on the team colour)
One cached request per screen loads every logo on it.
- **Competition page:** featured match, fixture rows, results (big and compact), match rows, and the final in the hero.
- **Match page:** both headers (scoreboard hero and match details) now find the logo by team. Before, they read logo fields
  that don't exist on matches, so they always showed initials.
- **Competition dashboard / organiser match lists:** two-line rows with crests and scores.
- **Organiser Match Day screen.**
- **Club dashboard:** next match (large crests) and the fixtures list.
- **Fan League prediction cards.**
- **Prediction Centre:** "your predictions".
- **TV / big-screen score display.**
- **Share cards:** the result/scoreboard share card draws real logos (initials only when a team has none).
- The Live Centre already showed logos; it now also gets the club logos.
