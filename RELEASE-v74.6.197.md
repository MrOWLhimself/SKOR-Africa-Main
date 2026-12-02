# v74.6.197 — SKOR Predict and poll vote control

## Run first (Supabase SQL Editor)
`supabase/migrations/20261103120000_prediction_platform.sql`

## SKOR Predict (points only, no money)
- Football picks are now scored automatically from the official result. Before this, football predictions were never settled.
  - The migration scores every existing pick on finished matches. Cancelled or postponed matches are voided.
  - Points: correct result 3, exact score +4.
  - Confidence stake: 2× High doubles the result points (−2 if the result is wrong); 3× Max triples them (−5 if wrong).
  - Side picks: both teams score +1, over/under 2.5 +1, first goalscorer +3, player of the match +2.
  - Score corrections, late goals and a Man of the Match change rescore automatically. A reopened match puts picks back to pending.
- Picks are editable until kickoff (Lagos time) and locked after. Fans cannot write their own points.
- New slip:
  - score steppers;
  - side picks with each team's players;
  - live "up to +N pts" and risk;
  - the crowd split once you have picked.
- Leaderboards for this week, this month, the season and all time.
- Private leagues: create a league, share a 6-letter code or invite link, join with a code, league table.
- Organiser **Predictions** tab on the competition dashboard:
  - predictions, fans predicting, people reached, shares, share clicks, new fans from shares;
  - accuracy, exact scores, predictions per day, view→pick rate, side-pick rate, confidence mix;
  - a per-match split (home/draw/away and most-picked score), top predictors;
  - an on/off switch for the competition.
- WAUG 2026 matches keep their own prediction rules.

## Polls
- The organiser chooses whether fans can change their vote.
