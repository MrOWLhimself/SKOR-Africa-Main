# v328: analyst tagging from match video

Database: 20261130100000_video_analyst_tagging.sql (ALREADY APPLIED to production).
Upload: SKOR-Africa-dist-v328.zip into public_html (includes v324-v327).

- New page /analyst/video?match=ID ("Tag actions from this video" in the match page's Full match video panel).
  Analyst plays the YouTube match video, picks a player from the locked lineup and taps what they did (27 actions:
  passes, crosses, key passes, shots by outcome, dribbles, carries, tackles, interceptions, recoveries, clearances,
  blocks, duels, aerials, saves, catches, punches, fouls won), optionally where on the pitch. The video time becomes
  the match minute (kick-off and second-half sync). Keyboard: space, arrows, 1/2 teams, a letter per action.
  Tags list with jump-to-moment and delete; "Update player stats" recalculates player stats, ratings and totals.
- Tags are analysis events with their own source ANALYST_VIDEO and the video second in metadata (labelled dataset for
  future AI work). Only organisers, admins and assigned match analysts can tag; players must be in the locked lineup.
- Fix: analysis events no longer un-publish a result (they only flag analysis/statistics for re-check). Before, any
  tagged pass on a published match would have set it back to "correction required" and broken brackets/tables.
- Tested: database in a rolled-back transaction (published match stayed PUBLISHED; pass counted after refresh);
  page in a browser with sample data (tap and keyboard tags saved at the right match minute).
