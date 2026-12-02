# SKOR Africa v290: Match Desk stations by team or by part, assists on the admin Match Desk

Run `supabase/migrations/20261118400000_desk_station_groups.sql` after v289 (appended under "v290").

- Stations covering both teams (e.g. "Attack"): the person sees only their buttons; tapping one asks which team, then
  which player did it. One-team stations keep "tap a player, then the action" (and can also tap the action first).
- After a goal (station or admin Match Desk), "Who assisted?" lists the scorer's teammates; the assist is saved as its
  own event linked to the goal (counts in assists; undoing the goal removes it).
- Admin Match Desk: assist picker in the goal confirmation; match list now has a competition filter (remembered) and
  shows the competition name, and loads all upcoming matches (it previously stopped at 120, cutting off IHFL fixtures).
- Own goals belong to the Attack part of the desk on the server too (matches the buttons).
