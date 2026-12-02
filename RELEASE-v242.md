# SKOR Africa v242: competition player card and stricter gate check-in

## Competition player card (new)
Once a player is registered for a competition, they can share an official card for that competition:
- player photo (or initials), shirt number, position;
- competition name (and logo), team name (and logo);
- a QR code that opens the live pass check (/pass/<code>);
- a "✓ REGISTERED" stamp, or "PENDING APPROVAL" until the organiser approves the registration.

Where to find it:
- Players: "Share competition card" under their Match day pass (player page, dashboard and profile; owner only).
- Club managers and organisers: "Share card" on each player on the Print passes page.

## Gate check-in (database, applied live)
- A player who is not on their team's submitted lineup for that match is now refused. Officials can still override, and the
  override is recorded.
- If the team hasn't submitted a lineup yet, the gate shows a warning.
- Bug fix: the lineup check never fired before, because "is this player on the lineup?" always came back yes.
- Registration checks are unchanged: approved, this competition, one of the two teams, not suspended.
