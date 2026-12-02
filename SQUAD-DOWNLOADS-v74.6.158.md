# Squad and match lineup downloads v74.6.158

Organizers can download a team's registered player list from Teams & players by opening a team and selecting Download player list. The same control is available in season team lists and a team manager's registered squad view.

The PDF contains competition and team names, registered player names, supplied shirt numbers and positions. It excludes released, transferred, rejected, withdrawn and inactive entries. Queries are scoped to the selected tournament and team and paginate beyond the API's default row limit. Contact and identity fields are not included.

Match Centre > Lineups now provides Download match lineup. Fixture documents > Match Start List also provides Download PDF. The A4 document follows the supplied start-list example: both teams side by side, starting lineups, substitutes, captain and goalkeeper markers where supplied, team officials, match officials, fixture details and each team's recorded lineup status.

Approved/locked canonical selections are preferred per team. For authorized organizers, submitted/draft or legacy selections are used when there is no approved selection, with their actual or unverified status shown. Registered tournament squads are never substituted for missing match selections. Missing shirt numbers stay blank. Long names wrap and long lists paginate. These are printable download snapshots; generating one does not publish draft data or alter match records.

Match lineup downloads use the existing document-generation authorization check and existing data permissions. No database migration is required for this feature. Embedded fonts preserve readable text and accented names. Font license is included under public/fonts.

Validation: full project build/audits; scoped roster and lineup queries, actual PDF downloads and denied-access behavior at 320, 390 and 1280 pixels with database and storage writes mocked; PDF layout inspection; unknown-shirt handling, duplicate-shirt preservation, identity deduplication and multi-page roster tests.

Deployment: extract the Hostinger dist ZIP contents directly into the site's web root. This is a frontend update and is not deployed automatically by preparing these files.
