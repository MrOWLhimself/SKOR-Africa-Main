# Public participant filtering, 21 October 2026

LAGPRO Youth League Season 2027 had two Oaklag team records: an earlier rejected application without a linked club and a confirmed registration linked to Oaklag Football Club. Both were returned by the public API because its team query omitted registration_status.

Both competition-directory-public-v33 and tournament-public-api now select registration_status, filter explicitly rejected, declined, withdrawn, cancelled or removed registrations, and compute the public team_count from the visible list. Legacy blank, Pending and Historical statuses remain supported. Six legacy Pending teams already have fixtures, so pending status alone is not used to remove existing participants. Distinct teams are never merged just because their names match.

The rejected application remains in organizer records. No team rows, players, matches or historical records were deleted or reassigned. Organizer queries are unchanged. The public endpoints continue using their existing public scope; no access permissions were broadened.

Live HTTP checks confirmed that both endpoints return the one confirmed Oaklag registration (59ea7383-75f4-4825-81cb-55d3d0248b59) and team_count=1 for LAGPRO. The regression script verifies case/whitespace normalization, negative registration decisions and preserved pending participants, legacy participants and genuinely distinct same-name teams.

Deployed functions: tournament-public-api version 20, competition-directory-public-v33 version 10. The helper publicRegisteredTeams.mjs is included with each function. Deployment of tournament-public-api must explicitly use entrypoint_path=index.ts and import_map_path=deno.json.

This is a live backend correction. No new Hostinger interface build is required. Refresh the online competition page to load the corrected response; public responses use the existing short cache lifetime.
