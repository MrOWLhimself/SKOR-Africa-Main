# v74.6.191 – Organiser squad review, approved-only lineups

## Why squads showed "not submitted" (TASFUED Fresher's Cup 7.0)
27 of 31 club registrations pointed at last edition's team record, so the organiser saw 0 players and "not submitted"
while the players were registered on this edition's team. Fixed (`20261102140000`): registrations now point at the right
team; the 20 with players are marked "submitted" for review; 7 clubs have no players yet. A database rule now keeps a
registration's team inside its own tournament.

## Organiser: review each club's squad (Registrations → open a club)
- View every submitted player with its state: approved, awaiting, rejected.
- Approve or reject one player, set back to awaiting, edit (name, position, shirt number), remove.
- Approve all, or Return to club (unlocks the squad for the club to change and resubmit).
- Over-limit squads are flagged ("Over limit 26/20") and Approve all is disabled until trimmed.
- Organisers can edit or remove players even after approving the squad; clubs stay locked out.
- Row badges: Squad approved / Squad awaiting review / No players yet. "Incomplete squad" removed: it compared with the
  club's whole permanent squad, which is not a problem.
- "squad / roster" renamed "registered / in club": registered = players entered for this competition; in club = all
  players on the club's permanent SKOR squad across every competition.

## Lineups
Only organiser-approved (or organiser-confirmed) players can be picked; the server already enforces this. The lineup
page now lists approved players first and explains how many are waiting for organiser approval.
