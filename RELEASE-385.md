# SKOR Africa v74.6.385: Dashboard always lists your workspaces

## Problem
A fan account that is also a player and moderates a competition tapped **Dashboard** and went straight to its last-used workspace (e.g. the Player hub). The list (Organizer / Club / Player) never appeared, so the competition it moderates seemed missing.

Checked on the database (rolled-back test): the server already counts competition moderators (`competition_access`, role `moderator`) as organisers, so all 10 moderator accounts get the Organizer workspace. The organiser hub lists moderated competitions (moderators have management rights). The only problem was the Dashboard jumping to the saved last-used workspace.

## Fix
- `/dashboard` opens the workspace directly only when the account has exactly one.
- With two or more it always shows the list. The last-used workspace comes first, marked **Last used**.
- The Organizer card now reads "Competitions you run or moderate…".
- No database change.

## Checked
Browser test with mocked data (sample account):
- A fan who is a player and a moderator, with Player last used, now sees both cards on the Dashboard.
- A moderator-only account opens the organiser hub, and the moderated competition is listed.
