# v74.6.198 — Banter and SKOR Fantasy

## Run in the Supabase SQL Editor, in this order
1. `20261103120000_prediction_platform.sql` (from v74.6.197, if not run yet)
2. `20261103130000_banter.sql`
3. `20261103140000_fantasy.sql`

## Banter
- A live banter thread on every match (Banter tab, and the Fan Zone tab on public match pages). It replaces the old comment box, which had no moderation.
- Fans pick the side they support. Messages show team colours and a home vs away "fans" bar.
- Five reactions (🔥 😂 👏 😮 💔), replies, and "older messages" paging. Threads refresh every 8 seconds while a match is live.
- Safety:
  - swear words and slurs are masked, including Nigerian insults;
  - links are blocked;
  - a fan can post at most 5 messages in 30 seconds, and repeats are blocked;
  - three reports from different fans hide a message until a moderator reviews it.
- Organisers and competition moderators can hide, restore or remove a message, and mute the author.
- Organiser **Banter** tab:
  - messages, fans talking, reactions, replies, reports, hidden and muted;
  - messages per day, loudest fans, busiest matches with the home/away fan split;
  - the review queue;
  - an on/off switch.
- New **Fan Zone** section on the competition page: SKOR Fantasy, SKOR Predict, polls and a competition fan wall.

## SKOR Fantasy
- `/fantasy/<tournament id>`, linked from the Fan Zone.
- Squad rules: pick 11 approved players (1 GK, 3–5 DEF, 2–5 MID, 1–3 FWD, at most 3 from one team), then choose a captain (double points) and a vice-captain.
- The pitch and the player picker show season points, appearances and how many teams picked each player. The picker explains why a player can't be added.
- Changes are free until the first kickoff of the next round. Each round keeps the squad that was set at its deadline.
- Points come from the official player match records:
  - appearance: 1, or 2 for 60+ minutes;
  - goal: 6 for a goalkeeper or defender, 5 for a midfielder, 4 for a forward;
  - assist: 3;
  - clean sheet: 4 for a goalkeeper or defender, 1 for a midfielder;
  - goals conceded (goalkeeper or defender): −1 per 2;
  - saves: 1 per 3; penalty save: 5; penalty miss: −2;
  - yellow card: −1; red card: −3; own goal: −2;
  - Man of the Match: 3.
- Overall table, plus private league tables (the league codes from SKOR Predict work here too). Points by round.
- Organiser **Fantasy** tab:
  - teams, new and updated this week, average points;
  - most picked and most captained players, top scoring players, top fantasy teams;
  - average vs best points per round;
  - the next deadline, a copy-link button and an on/off switch.
