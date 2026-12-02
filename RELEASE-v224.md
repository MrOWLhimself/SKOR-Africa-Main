# Release v224 (app 74.6.205)

FUOYE Champions League final check.

- Fan Zone "Share table" now uses the current stage table and makes one image per group (for example Oye Campus and Ikole Campus). Before, it mixed each team's overall row with its group row, so teams appeared twice.

Checked end to end with a rollback test (nothing saved): fixture to live to goal to full time. The group table, scorer goals, player match records, lineup status and the Fan Man of the Match opening all updated, and fan alerts were queued.
