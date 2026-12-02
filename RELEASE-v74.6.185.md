# Release v74.6.185 (2026-11-01)

## SKOR Match Desk (admin preview) additions
- Pop-up capture (on by default; switch off to use the original "arm then tap the list" flow): tap an event, choose Home or Away (team names), then tap the player on a pitch showing the starting XI in formation (goalkeeper, defenders, midfielders, forwards from registered positions; players without a position fill a 4-4-2 by shirt number). Bench below the pitch. Passes keep the pop-up open on the same team for rapid taps. Substitution: tap the player off on the pitch, then the player on from the bench. Official events confirm inside the pop-up.
- Type a player name for players not on the list (official events: goals, cards, shots...). Analysis events still need a registered lineup player.
- Match length: set minutes per half before kick-off (presets 20-45, or 5-90 custom), using the existing match timing operation. Half time and full time use this length; the clock shows added time (e.g. +2') once the half's time has passed.
- Match stats panel (refreshes every 15 s): possession, goals, shots on/off/blocked, big chances, corners, fouls, offsides, cards, saves, passes completed, pass accuracy, tackles won, interceptions, recoveries, duels won.
- Match report PDF (any time, including after full time): score, date/venue, match length, possession bar, full team stats table and key events timeline (goals, cards, substitutions).
- Tested in a browser with sample data: team choice, 11 players on the pitch, stats computed correctly, report downloads as a valid PDF.

Service worker release: v74.6.201.
