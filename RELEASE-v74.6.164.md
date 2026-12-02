# v74.6.164

The public match timeline now uses recorded event periods rather than a hard-coded 45-minute split. Events with no period use the match period_duration_minutes, falling back to 45 only when no valid length is available. Explicit first-half stoppage time remains in the first half. Paired substitutions display In and Out names.

Three Mathematics substitutions for Adult Education versus Mathematics on 22 October were recorded at second-half minutes 36, 39 and 39. The match was already configured for 25-minute halves and the screenshot events were already stored as SECOND_HALF. No clock, score, card, goal or match duration change was needed. The two changes at 39 share one substitution opportunity. Outgoing minutes were verified as 36, 39 and 39.

Validation: targeted period-classification and server-rendered timeline tests, component lint and complete production build including public-page, competition, player-registration, WAUG, asset-integrity and startup-budget checks.

Upload this build to Hostinger to correct the visible grouping. No new database migration is required for this release.
