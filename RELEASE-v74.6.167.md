# SKOR Africa v74.6.167

Football head-to-head now follows a club across its linked tournament team entries and defaults to all published completed meetings across SKOR Africa. The comparison accepts either team IDs or club IDs. It does not infer identity from similar names, merge a club with itself, or combine different sports. Teams without a club link retain exact team-ID matching, with an explicit coverage note.

The existing public_team_head_to_head API was replaced with a read-only SECURITY INVOKER implementation that obeys caller RLS. No grants or RLS policies were expanded. Existing calls without a competition filter immediately receive platform-wide history. A competition parameter still explicitly narrows the result. The full paired match history, rather than only five recent matches, drives the totals and optional frontend competition/season filters. Recent meeting cards show their edition, date and result.

One shared panel and query service are now used by both competition website fixture layouts, the universal competition portal, the public and organizer football match centres, and club comparison. The club comparison previously compared club IDs directly against match team IDs, which could return no results. Query errors have a visible retry action. Walkovers count in official wins but their awarded goals are shown separately from goals in played matches. Penalty shootout wins are reported separately from drawn match scores.

## Political Science result correction

Political Science vs Health Education on 20 October 2026 remains 3–0, now explicitly recorded as a walkover with an audited award record. There were no player match records, ratings, analyst events or team statistics. The old full-time control event was retained as void, with a correction reason. The match stays completed and locked, with the clock reset to not-played. No player goals or appearances were added. The score and standings points were preserved.

The public match page and competition result cards identify walkovers. The public statistics sidebar excludes playing statistics for a match not played.

## Validation

Anonymous database checks cover team/club inputs, cross-edition meetings, reversed orientation, identical-club exclusion, walkover win/goal separation and non-public match exclusion. Geography vs Chemistry returns three platform meetings across two competitions, versus two when filtered to Freshers Cup. The temporary non-public visibility test was rolled back. The Political Science correction was tested in a rollback transaction before committing and was verified to retain 3–0, one active award and zero player match records.

The shared panel browser checks cover global scope, competition and season filters, swapped teams, walkovers, query failure/retry and mobile page overflow at 320, 390 and 1280 pixels. Unit checks cover summaries and filter restoration. All targeted unit and browser checks, component lint and the full production build passed. Asset verification passed for 612 files; the eight initial assets total 1,094,725 uncompressed bytes.

## Deployment

The read-only head-to-head backend and Political Science correction are live. Upload the Hostinger dist contents for the shared interface and walkover display changes. The separate unapplied v165 disciplinary-card database proposal remains pending; this release does not apply it.
