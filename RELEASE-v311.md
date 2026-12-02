# v311: Transfer market fixed end to end

Database (run SKOR-v311-only.sql):
- Final approval now works (the one-club rule ignores transferred-out and withdrawn registrations).
- Counter-offers work.
- Offers no longer get stuck when selling-club approval or player consent is switched off.
- Withdrawn, pending and other non-active players cannot be listed or bid on, and are hidden from the market.
- Notifications at every step: selling club (new bid, counter declined, bid withdrawn), buying club (accepted, rejected, counter-offer, signed elsewhere), player (consent needed, transfer complete), organiser (waiting for approval).
- Squad size (max players per team) checked when bidding and when approving; a shirt number already used at the new club is cleared and the club is told.
- Window in/out limits checked when the bid is placed; one active bid per club per player.
- A player can move back to a team he left earlier in the same competition.
- Clubs that joined after transfers were switched on get a wallet automatically.
- Club wallets and credit history are visible only to the club, the organiser and admins.
- Currency name and code can be changed.
- Correcting a score after full time adjusts the match rewards.

App:
- Plain-language offer statuses for clubs and players.
- Organiser: max spend %, currency name/code, warning when the player has no SKOR account.
- Club names instead of codes in public and private transfer lists.
- Loan option removed until loans exist.
- "Player movement verification" renamed "Outside career moves" to separate it from competition transfers.
