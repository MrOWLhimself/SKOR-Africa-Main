# v74.6.188 – Competition, season and tournament properly linked

## Deleted (owner request)
A day with chief eto marathon, Sagamu Day Football Tournament, Hdfhfdhi 2026, PRE-SEMESTER CUP, OOU SUG Games 2026/27
(and the empty OOU SUG Games competition), with everything that pointed at them: 1 team (Computer Science, OOU),
stages, sport bindings, the OOU institution scope/destination, 40 page-view rows, 1 notification log. None had fixtures.

## Links enforced by the database (`20261102100000_competition_hierarchy_links.sql`, applied)
- 18 foreign keys: competition → seasons, tournaments; season ↔ tournament; tournament → teams, fixtures, registrations,
  table, stages; team → registrations; season → club entries. A record can no longer point at something that does not exist.
- Deleting a competition removes its seasons and tournaments; deleting a tournament removes its teams, fixtures,
  registrations, table and stages (before, they were left behind as invisible orphans).
- Organisers cannot delete a competition or tournament with played or live matches through the database (admins can).
- New fixtures and teams automatically get the tournament's season and competition.
- Editing a tournament's registration, fee, match length or points updates its season too.
- Single-match events (no tournament) are unaffected.
- `seasons.competition_id` is enforced for new rows; one old draft ("Season 6") still points at a deleted competition.

## App
Delete buttons now show the real reason when a delete is refused.
