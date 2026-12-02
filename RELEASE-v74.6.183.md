# Release v74.6.183 (2026-11-01)

## SKOR Match Desk (admin-only preview)
New live capture console at `/admin/match-desk` (match picker) and `/admin/match-desk/:matchId`. Admins only (route and every database call check admin). The existing Match Centre is unchanged.

- Header: score, live match clock and period; Kick off / Half time / Start 2nd half / Full time (same match operations as the Match Centre); Undo last; Simple / Advanced mode.
- Possession: give the ball to either team, "Dead ball" to stop; live percentage bar. Timed on the match clock, so half time does not count. Auto possession (on by default) gives the ball to the team that just kept or won it (completed pass, dribble won, tackle won, interception, recovery, shot, corner...).
- Capture: arm an event, then tap the player. Passes stay armed for repeated taps. Substitution: tap player off, then player on. Team events (corner) tap the team badge.
- Official events (goal, own goal, penalties, cards, substitution, shots, offside, foul, corner, goalkeeper save) use the Match Centre recorder and its rules; goals, cards and substitutions ask for confirmation. Analysis events (passes, dribbles, carries, duels, tackles, crosses, goalkeeping actions) go to the analysis engine and never change the score.
- Advanced mode: full catalogue (40 events) and an optional 18-zone pitch that attaches a location.
- Capture log with undo on any line (official undo recalculates the score).
- Squads: approved lineup (on the pitch / bench) when available; otherwise the registered squad (official events only; analysis events need an approved lineup).

## Backend (applied)
- Migration `20261101160000_skor_match_desk_possession`: `match_possession_spells` table (admin read only), `skor_set_match_possession` and `skor_match_possession` (admin only). Tested in a rolled-back transaction: 75/25 split computed correctly; a non-admin is refused.

Service worker release: v74.6.199.
