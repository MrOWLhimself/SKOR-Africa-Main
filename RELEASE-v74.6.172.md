# v74.6.172

Club manager fixtures load through the club's team IDs and direct club links. They no longer depend on team manager_email or the presence of a team registration row. Fixture queries page through results and deduplicate overlapping links.

Lineup links select the team playing in the fixture. Matchday preparation links no longer disappear solely because squad_submission_status is absent. Server eligibility and submission checks remain in force.

Fixture query errors are displayed instead of reporting no upcoming matches. Backend lineup preparation already checks club permissions, team management and organizer access.

Requires frontend upload. No access grants or match records changed.
