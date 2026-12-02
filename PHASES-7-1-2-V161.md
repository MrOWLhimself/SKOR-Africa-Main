# SKOR Africa v74.6.161: communications and football operations

Backend changes applied on 22 October 2026. Frontend controls require the supplied Hostinger dist upload. This release implements the core of Phases 7, 1 and 2; the limitations below remain relevant.

## Phase 7

- New permanent club welcome and competition registration acknowledgement templates, with idempotent creation events. These are separate from approval and payment receipts.
- Registration approval links directly to the team dashboard. Fixture changes show previous and updated date, time and venue, and the template is correctly marked active.
- Both email workers prefer Mailtrap. The follower worker reads matches and tournaments separately because no implicit PostgREST relationship exists between those tables. It records useful provider errors, rechecks preferences and suppresses obsolete kickoff/goal notices.
- The main Match Centre no longer makes a second automatic kickoff email call alongside the database notification queue.
- The template worker requires a validated worker secret for cron requests. The protected scheduler sends that secret without exposing it to the browser.
- Abandoned processing claims can be recovered. Existing retry/backoff and attempt limits remain in place. Exhausted historical messages are retained for review, rather than replayed as stale match alerts.
- WhatsApp triggers and retries for an unconfigured WhatsApp channel are disabled. No new messaging provider credentials were added.
- Two actual new-club welcome and two registration acknowledgement messages were recorded as sent after deployment. This is provider-send evidence, not inbox delivery evidence.

## Phase 1

- A tournament organizer can award an unplayed no-show fixture 3-0 with a reason. The decision records actor, timestamp, original fixture and an idempotent request ID in a private audit table.
- The award updates the existing standings/progression path but creates no played events, appearances, player goals, goalkeeper clean sheets, suspension service, ratings or club-credit rewards. Match predictions are void for the awarded result.
- Direct award score edits and played-stat writes are blocked. A reasoned withdrawal restores the fixture, unless knockout fixtures already use that winner and progression needs review.
- The public match page labels the award and excludes played-event/stat entry. Tournament attacking-goal totals exclude awards; analytics distinguish awarded goals and walkovers.
- Basic statistics can again be calculated from accepted official events. Normal goals, penalty goals and own goals use the correct team attribution. Goalkeeper saves cannot be counted as goals by the browser aggregation helper.
- Player totals are deduplicated internally. A submitted team sheet before kickoff does not credit playing time. Unused substitutes, including those cautioned on the bench, do not gain appearances. Dismissed players stop accruing minutes at dismissal.
- Goalkeeper clean sheets require confirmed participation with playing time. No universal 60-minute fantasy threshold is assumed; current policy also requires the team's clean sheet.
- Full-time publication refreshes basic statistics before ratings. The missing actual_full_time_at field is supplied.

## Phase 2

- Match Centre > Competition match rules lets the organizer save substitution count, opportunities, named bench size, extra-time allowance and strict lineup checks.
- Suggested numbers are not activated automatically. Limits are snapshotted at kickoff and future setting changes cannot change an ongoing match's limits.
- Strict 11-a-side validation checks 7–11 starters, exactly one identified starting goalkeeper, named bench size, duplicate player IDs, duplicate supplied shirt numbers and existing eligibility checks for linked players.
- Paired substitution recording uses incoming player, outgoing player and an explicit opportunity. Multiple changes may share an opportunity at the same official minute and period. Half-time and extra-time breaks do not consume an opportunity.
- Incoming/outgoing lineup state, the configured substitution count and the configured opportunity count are checked on the server. Sent-off players cannot be substituted or record playing actions.
- A second accepted yellow becomes a second-yellow dismissal, with a separate caution context for shootout events.
- Recorded player counts below seven produce an organizer warning for referee review. The software does not make an automatic abandonment decision.
- These changes are scoped to football and exclude WAUG source-managed matches and other sports.

## Validation

- Full release build passed existing public-page, competition-sync, player-registration and WAUG checks, asset integrity and the initial-load asset budget (8 assets, 1,094,499 uncompressed bytes).
- Browser harness at 320, 390 and 1280px passed rule configuration, walkover preview, permission-error recovery, retained input, repeat request ID and no horizontal overflow.
- Database rollback tests passed award/withdrawal, points/GF, no player rewards, no score editing, no played-event insertion, authorized configuration, invalid lineups, duplicate shirt numbers, rule snapshots, paired substitutions, count/opportunity limits, shared opportunities, second-yellow dismissal, suspended-player checks, own-goal attribution, unused bench caution, dismissal minutes, live minutes, goalkeeper clean sheet and Full Time publication.
- All test fixtures, teams, profiles and communications were rolled back. No real fixture was converted to a walkover. No limits were silently chosen for an existing tournament.
- No anonymous player-record view was created. The deduplication view stays private with anonymous access revoked.

## Limits and later work

- Walkover covers a pre-kickoff no-show. Abandonment, team withdrawals, double absence and broader appeals require the exceptional-decisions phase.
- Advanced analyst worksheets remain under their existing provisional visibility. This release restores BASIC event calculations, not an automatically verified full advanced-analysis engine. Unrecorded advanced metrics stay blank.
- A goalkeeper change within a match and alternative minimum-minute clean-sheet policies need their own agreed statistical rules.
- Return/concussion substitution protocols and temporary dismissals are not enabled by these ordinary substitution controls.
- Full shootout validation remains Phase 3. Rulebook/eligibility extensions, disciplinary appeals and automatic reversal propagation remain later phases.
- Historical failed notification records remain available for review; no blanket resend was performed.

## Deployment

The connected backend already has the migrations. Do not re-run the SQL files against it. They are retained as source/change records and include intentionally one-time DDL.
Upload and extract the dist ZIP contents to the Hostinger website root, including .htaccess. The service worker release is v74.6.161.
Then open a scheduled football match's official console, expand Competition match rules and save the organizer-approved limits before kickoff. The no-show workflow is beside those controls.
