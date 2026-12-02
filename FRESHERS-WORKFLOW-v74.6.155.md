# Freshers Cup stage progression and campaign editing

## Outcome

Freshers Cup 7.0 stays in its group stage. Preparing a knockout stage does not publish or activate it. The live public API was verified to return Group Stage, one visible stage, 48 group fixtures and zero knockout fixtures. Fourteen previously prepared knockout fixtures remain saved as drafts for organizer use.

Automatic advancement is enabled for this edition. After every configured group fixture has a published, final result, with no result under review and no unresolved qualification tiebreak, SKOR seeds the next prepared knockout stage and switches the current stage. This workflow supports an even, power-of-two number of groups with two qualifiers per group, using adjacent group winners against runners-up. Other qualification formats remain organizer-managed. The stage builder exposes an opt-in control and reports progression problems.

The old R16 preparation skipped quarter-finals. New preparation creates all rounds correctly. At advancement, the guarded backend repairs the old unplayed R16 structure, preserves its existing fixture IDs and dates, adds missing semi-final fixtures, creates managed knockout slots and fills qualifiers. Started knockout fixtures are never overwritten. Newly added fixtures have no kickoff date until the organizer schedules them. Historical completed stages remain available after advancement.

The old bracket generator also used provisional standings to populate teams before the group stage finished. New preparation uses qualification placeholders until final results are available.

## Advertising

Database check: one live Midas campaign, one approved image creative, fourteen active booked placements. These are placements for one campaign, not fourteen separate advertisers. Display remains subject to the approved placements, dates and frequency cap.

Organizer navigation: Competition workspace > More > Sponsors & campaigns > Edit campaign. Tournament settings > Public also retains sponsor and campaign management.

Sponsor navigation: /sponsor-portal > Campaigns > Edit campaign. Linked owner, manager and editor accounts may submit changes. Unrelated accounts and read-only users cannot edit. Sponsor changes await organizer approval while the currently approved creative stays live.

The editor supports campaign name, button text, destination URL and selected banner image. It preserves booking dates, placement scope, budgets, payments and contractual terms. Organizer edits apply directly. Sponsor changes are reviewed through the same editor. Existing per-placement banner submission remains available for replacements that need placement-specific dimensions.

## Verification

- Five new unit tests plus four public projection regression tests passed.
- Isolated SQL tests used session-local tables and synthetic identities only. They verified incomplete groups and unresolved ties are blocked, 16-team bracket repair and qualification, activation and idempotence, sponsor approval, organizer publishing, protected-field filtering and unrelated-account rejection.
- Browser tests at 320, 390 and 1280px passed for organizer saves, sponsor submissions, review controls and hidden prepared knockout navigation. All external writes were mocked.
- Full production build, ESLint and asset integrity verification passed.
- Live privilege checks confirmed anonymous editor execution and direct progression execution are denied. Freshers Cup's campaign content and real match results were not changed by tests.

## Deployment

Backend functions, progression triggers, campaign editing RPC and draft-publication guard are applied live. Upload the contents of the v74.6.155 Hostinger dist ZIP into public_html for the new organizer and sponsor editing screens and fixture navigation. This source includes the earlier registration, Telegram and settings fixes.
