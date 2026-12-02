# v263: fix 404 errors in the browser console

The app called database functions that did not exist; the server answered 404.

Added in the database (applied live, migration 20261117180000_missing_public_rpcs.sql):
- get_public_poll_vote_activity: poll results on the competition TV/players screen (no voter names or emails returned).
- get_public_fan_prediction_count: Fan Zone prediction counter.
- get_public_match_prediction_sentiment: "fans predicted" bar on matches.
- get_public_prediction_share: prediction share landing page.
- submit_public_contact_request: club website contact form (saved to contact_submissions, 3 per 10 minutes per email).

Frontend:
- Season workspace "Start competition" now uses the working fixture generator (skor_generate_fixtures) instead of a missing function.
- Removed unused code that called missing functions (FixtureGenerationModal, old next-stage handler).
