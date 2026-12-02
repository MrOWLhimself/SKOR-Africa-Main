# Audience analytics and profile claim access, v74.6.159

The competition analytics screen and tournament settings analytics modal now use the same organizer-only report: `get_competition_audience_report_v2`. The report is already deployed in Supabase. Its checked-in SQL is in `supabase/sql/competition-audience-v2.sql`.

## Report

Date windows: 7, 30, 90 and 365 days, or all time. Scope: whole competition or one edition. Whole-competition totals include the tagged competition landing page and linked tournament/match pages. An edition excludes shared landing-page visits.

Page views, identified browsers, sessions, returning browsers, edition totals, page counts, tab openings, traffic sources, devices, daily/hourly activity, current subscriptions and recorded interactions appear with definitions. All aggregation happens in the database without the 1,000-row client sample limit. Tab openings and mirrored analytics events are never added to page views. Match routes are attributed to their recorded fixture ID.

Suggestions are tied to observed counts and propose experiments. Missing tab duration remains unavailable. Shared player pages and untagged historic visits are excluded. Follower subscriptions do not represent a conversion funnel or verified unique people. Date comparisons use equal previous periods, including the earlier count; new competitions can have extreme percentages against a small baseline. All displayed reporting times use Africa/Lagos.

Errors do not display cached totals as success. Charts have a daily-count table alternative. Mobile filters have explicit accessible names, and the modal uses the existing z-index 101 portal above editor footers. Older tournaments without a competition retain a paginated section-activity report, clearly labelled as tab openings rather than page views.

The existing separate sponsor reporting section remains available with its own scope and filters.

## Profile claim authorization

Live function `player-profile-control-v39`, version 6, now reads the server-managed `app_users.role` and accepts only `admin` or `super_admin` for claim review and queue access. User-editable account metadata and the hard-coded email override no longer grant admin access. Existing profile ownership and approved-claim checks remain in place. The reported account was confirmed as super_admin. Browser extension font warnings and the deferred PWA install prompt are separate from the 403.

## Validation

- Live combined RPC checked with authenticated owner context, denied unrelated/anonymous contexts, edition isolation, invalid ranges, totals reconciliation and counts above 1,000.
- Mocked Edge Function handler verifies server admin roles, denies forged metadata and email overrides, and denies reading claims for non-admins. A signed-in browser recheck is still required for the exact reported session; no browser session was impersonated.
- Real headless Chromium checks 320, 390 and 1280px layouts, date and edition RPC arguments, separate page/tab totals, empty/error states, dialog bounds, scrolling, z-index, and standalone pagination above 1,000 records. Browser API responses are mocked, with live RPC access tested separately.
- Production build includes the existing public-page, competition-sync, WAUG and asset-integrity checks.

## Installation

The database report and profile-function correction are live. Upload the contents of the Hostinger dist ZIP to the website root, including index.html, assets and sw.js, to install the interface changes. This release has not been deployed to Hostinger by the assistant. The source ZIP is for development, not direct public hosting.
