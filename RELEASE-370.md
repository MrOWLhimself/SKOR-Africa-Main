# Release 370 · Football formats and rolling substitutions

Includes everything from v368 and v369. If those were not uploaded yet, upload this one instead.

## Football formats
- Competitions choose a format (3-, 4-, 5-, 6-, 7-, 8-, 9-, 11-a-side, futsal or custom) on the Match format card
  and in the competition wizard: players on the pitch, goalkeeper, squad size, substitutions, offside, sin bin,
  red-card rule, shootout takers and shapes. Existing competitions keep their old rules ("legacy") until changed.
- The format is locked once a match kicks off (super-admins can change it with a logged reason).
- **Registered players per team** (at least / at most) on the Match format card. Follows the format unless the
  organiser changes it; can be changed at any time, logged.

## Lineups
- The lineup builder reads the format: 4-a-side = 4 starters including a goalkeeper, squad 4-6 (up to 8).
  No more fixed 23-player squad cap.
- **Small pitch** with the format's shapes (2-1, 1-2, 1-1-1 for 4-a-side). Drag a player to another spot or tap two
  players to swap; drop a player on the goalkeeper spot to make them keeper. Positions and shape are saved.
- Messages use the format's numbers ("Pick 4 starters including a goalkeeper. You have 3.").

## Rolling substitutions (match desk)
- Rolling formats get a substitutions board: tap a bench player then a pitch player to swap, 10-second Undo,
  line changes, long-press to make goalkeeper, "playing short" after a red card.
- Limited formats show "Subs n/max used".
- Public match page: Playing time panel, folded substitution list, lineup card shows "Starting N" and, after
  full time, each player's minutes and spells.
- Skor Cast lineup shows who is on the pitch. Penalty shootouts default to players on the pitch at the whistle.

## Stats by format
- Player page: **By format** card ("8-a-side · 5 apps · 5 goals"); per-game and per-90 rates never mix formats;
  the Stats tab has a format picker. Rolling formats use goals per 20 minutes.
- Rankings Centre: **Format** filter.

## Fixes
- Saving a competition no longer makes the person saving it the owner (this had undone the San Siro ffcc transfer;
  ownership was restored and the database now guards against it).
- Team registration treats a missing team limit as no limit.

## Database (already applied)
football formats, rolling substitutions, format lineups and registration limits, stats by format,
small-sided rating configuration (draft, not active), San Siro ffcc owner restore.
