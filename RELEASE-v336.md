# SKOR Africa v336 — Coach accounts (also includes v334–v335 database fixes)

## For coaches
- **/coach** — set up a coach account (licence, years coaching, preferred formation, strengths, association, bio).
- **Join a team**: search the team, pick your role (head coach, assistant, goalkeeper coach, fitness coach), ask to join.
  The team manager or organiser approves. If you already manage the team it is approved straight away.
- **Coach page**: each approved team with its table position, suspended players, the next fixtures with lineup status,
  a **Submit lineup** button (approved head and assistant coaches can now submit lineups) and a **Scout report** button.
- **Scout report** (/coach/report): the opponent's record and form, when they score and concede (first/second half, last
  10 minutes), danger men, usual starting XI with shirt numbers, cards, suspensions, head-to-head, and plain-language tips
  ("They score late: 6 of their 7 goals came in the second half…"). Save as PDF.
- **Coach CV** (/coach/<name>): public, printable record at every team coached on SKOR (P W D L, goals, finish), totals and win rate.

## For organisers and team managers
- Organiser **Today** shows "Coaches to approve" with Approve / Decline.
- The Coaches page now sends coaches to the new setup.

## Database (already applied)
- `20261201110000_coach_accounts.sql` (coach links, lineup rights for coaches, dashboard, scout report, coach CV).
- Also live since this morning: `20261201090000_withdrawn_teams.sql`, `20261201100000_standings_sync_merge.sql`.

## Upload
Extract `SKOR-Africa-dist-v336.zip` into `public_html` (includes everything since v329). Service worker version v74.6.326.
