# SKOR Africa v289: SKOR Ballers profile, registered-only lineups, fuller Match Desk, Match Desk stations

Run `supabase/migrations/20261118390000_ballers_lineups_desk_stations.sql` after v288 (appended under "v289").

## SKOR Ballers
- Settings → Group profile: cover photo, logo, up to 12 photos, description, several playing days (each with time and
  optional pitch), team/bib colours, WhatsApp group, Instagram, fee and house rules. New public "About" tab.
- Any colour for sides and permanent teams (colour picker), with the group's own kit colours offered first. New games
  start with the group's kit colours instead of red and blue.

## Lineups
- A competition lineup can only contain players registered for that team in that competition, on every save path
  (draft, submit, the older submit route). The older route now also requires approved players. Background sync jobs are
  not affected.

## Match Desk events
- New: Big chance missed, Penalty won, Penalty conceded, Penalty saved (keeper), Hit the woodwork, Goal-line clearance,
  Error led to shot / goal. Big chance created/missed, penalty won/conceded and penalty saved are in Simple mode.
- Organiser match centre event list gains the same events plus shot blocked. Match stats: big chances created/missed,
  penalties won, woodwork, penalties saved, errors.

## Match Desk stations
- Organiser match centre → "Match Desk team": add people by email to a part of the desk (Possession, Attack, Defence,
  Goalkeeping, Discipline) for one team or both. Presets: passing per team, attack, defence, goalkeepers, discipline.
- They open /match-desk/<match> on their phone and see only their buttons: tap a player, tap the action (players stay
  selected for passes), undo their own last entry. Server checks every entry against their station (team + part).
