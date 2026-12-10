# Release 74.6.348: team list upload fix and players joining from outside the league

## Database (already applied to the live project on 10 Dec 2026)
`supabase/migrations/20261210090000_incoming_transfers.sql`:
- A `transferred_from_name` field on squad players, so the previous team or department is kept as a name only. No team or club is created for it.
- `skor_incoming_transfers(tournament)` is the public list.
- `skor_set_player_transferred_from(player, from)` lets an organiser record or clear it (organisers and admins only).

## Fixes
- **Upload team list failed** with "Could not find the 'is_verified' column of 'tournament_players'". The upload sent a field that does not exist on that table, so every row was refused. The field is removed.

## New
- The team list upload takes an optional fifth column, **moved from**:
  - columns are name, position, shirt number, phone, moved from;
  - for example `Adeyemi Favour,Midfielder,,,Civil Engineering`;
  - the preview shows a "From" column.
- The competition's public **Transfers** tab has a "Joined from outside the league" list: player, position, old department → new team.
  - The tab now also appears when the paid transfer market is off but such players exist.

## FUOYE Champions League data (done in the database)
The 10 players were already in their new teams (added at 06:55 UTC on 10 Dec). Their previous departments are now recorded:

| Player | From | To |
|---|---|---|
| Adeyemi Favour | Civil Engineering | Mechatronics |
| Gbadebo Micheal | Crop Science | Mechatronics |
| Olaitan Adeleke | EMT | Animal and Environmental Biology |
| Yinusa Ridhwan | Accounting | Linguistics |
| Dare Usman | Civil Engineering | ABESA |
| Ojo Seyifunmi | Crop Science | ABESA |
| Daniel Stephen | MLS | Radiography |
| Akanni Elijah | Physiology | Radiography |
| Fatoye Michael | DCC | Economics |
| Abdulfatai Ameen | EMT | Biochemistry |
