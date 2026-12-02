# Club manager dashboard audit, 23 October 2026

## Changes
- Joined competitions are derived from both registered tournament teams and registration records, with deduplication. Missing registration records no longer hide existing tournament participation.
- Registration load failures are displayed instead of being reported as no competitions.
- Club roles are discovered by user ID as well as email.
- Approved club claims are scoped to the selected club. Approved claims now receive their role permissions correctly.
- Empty identities cannot match empty owner fields.
- Read-only competition cards cannot submit squads or run the roster repair action.
- Tournament details load even when an entry also has a competition ID.
- Retains v172 direct club/team fixture discovery, pagination, error states and lineup entry fixes.

## Database audit
Freshers Cup 7.0 has 32 teams. 28 lack a registration record linked to their team ID; 27 of those have a club link. Cyber Security lacks a club link. Existing team registration status is retained by the display fallback; this release does not manufacture approvals or payments.
All eight checked public functions exist: get_my_workspace_home, set_my_workspace_preference, get_club_platform_overview, club_platform_action, submit_club_analysis, get_club_newsroom_queue, review_club_news_submission and shared_match_operation_v1.
Lineup preparation permission function and team/registration/club-role policies were inspected. Function existence and source inspection do not certify successful authenticated execution.

## Validation and limits
Five focused automated tests cover competition entry fallback/deduplication, claim scope and role permissions, empty identities, fixture pagination/error propagation and custom match-duration grouping.
The required production build checks are run before packaging.
Still requires an authenticated club-manager browser acceptance test: club switching, squad save/submit, lineup save/submit and published lineup display.
Payments, email and Telegram delivery have not been exercised by this audit.
Missing legacy registration records need reconciliation to enable squad submission for fallback entries. The UI explicitly displays this limitation.
This is not a certification that every platform workflow has been tested.

## Deployment
Upload the extracted dist contents to Hostinger. These frontend changes are not live until deployed.
The earlier v170 core period compatibility SQL was separately applied after explicit approval on 23 October; historical pending notes are superseded. This does not apply the separate v165 broad migration.
