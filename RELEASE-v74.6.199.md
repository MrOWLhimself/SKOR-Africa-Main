# v74.6.199 — Team of the Week

## Run in the Supabase SQL Editor
`20261103150000_team_of_the_week.sql`. It can run before or after the prediction, banter and fantasy files. Those three still need to be run (in that order) if not done yet.

## How it works
1. **SKOR shortlists.** When a round finishes, every player who played gets a stats score (their SKOR rating, or goals, assists, clean sheets, saves, MOTM and cards). The best are shortlisted per position: about twice the places, at least 3.
   - Positions come from the registration, then the position played in the match, then the lineup goalkeeper.
   - Players with no known position fill short positions (goalkeeper by saves) and are marked "Position assumed".
2. **Fans vote** (signed in or as a guest, one vote per device). They pick a full XI from the shortlist plus their Player of the Week, and can change their vote until voting closes. Votes record which channel brought them (WhatsApp, link, share).
3. **The team is blended.** By default it's 60% stats and 40% fans; the organiser sets the weight. The suggested team and Player of the Week update live.
4. **The organiser approves.** They can swap any player, pick the Player of the Week and add a note for fans, then publish (or republish later).
5. **Automatic mode** (on by default, switchable per competition): 20 minutes after the last match of a round, the shortlist is built and voting opens for 48 hours. When voting closes, the blended team is published. A background job checks every 10 minutes.

## Fans
- `/team-of-the-week/<tournament id>`, linked from the competition Fan Zone.
- Voting screen: the shortlist with stats lines; vote counts appear after you vote.
- Published team: shown on a pitch with the Player of the Week card.
- One tap makes a 1080×1350 share image for WhatsApp Status or Instagram. Also WhatsApp and copy-link buttons.
- A round picker and a "Most selected this season" list.

## Organisers
- New **Team of the week** tab on the competition dashboard:
  - a list of finished rounds; "Build + open vote" or "Build only";
  - formation choice (4-3-3, 4-4-2, 3-5-2, 3-4-3, 4-2-3-1, 5-3-2, 4-5-1);
  - open, extend or close voting;
  - the stats-vs-fans slider;
  - every nominee with stats score, votes and Stats XI / Fans XI / Suggested labels;
  - swap players, choose the Player of the Week, publish.
