# v326: matchday fixes from the developer handoff

Source: v325 + this release. Database changes ALREADY APPLIED to production (20261129090000_matchday_handoff_fixes.sql).
Upload: SKOR-Africa-dist-v326.zip -> extract into public_html (compiled site). Source: SKOR-Africa-Full-Source-v326.zip.

## Fixed
- Handoff 3: player/stat corrections no longer fail with "A knockout match has started..." A started knockout match keeps its teams.
- Handoff 4: second-yellow dismissals recorded as second yellows in player match records (37 records backfilled; were shown as straight reds).
- Handoff 5: organiser "Reopen lineup (override)" on approved/locked/started lineups, reason required, logged as REOPEN_OVERRIDE.
  Lineup errors now plain sentences.
- Handoff 6: a goalkeeper on the bench no longer satisfies "starting goalkeeper".

## Verified, no code change needed
- Handoff 1: IHFL playoffs (27 Nov 15:00/16:00/17:00) completed and published; Fixtures and Bracket read the same match rows; league table (11 teams) intact.
- Handoff 2: IHFL, Ability Cup and Titan League 2026 tables match their completed results exactly. Titan League 2026 is the older season of the same competition (season picker / History).
- Handoff 4 data: Adedeji Okikiola straight-red sanction already revoked and replaced by second-yellow ban; Ayomide Ogundare wrong suspension revoked (1 yellow).
- Handoff 11: FUOYE route (Oye 2 direct + 3-14 two playoff rounds; Ikole 1 direct + 2-5 one round) builds an 8-team quarter-final (v325).
- Handoff 17: TCC sync scheduled twice daily and running (league 60/132 results, last update 29 Nov 21:00 UTC).
