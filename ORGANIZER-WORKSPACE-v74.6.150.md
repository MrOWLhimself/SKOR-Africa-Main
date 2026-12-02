# Organizer workspace, v74.6.150

## Organizer navigation

Home, Competitions, Matches, People and Settings now form the organizer workspace. Organizer mode in the existing dashboard opens Home. Existing dashboard tools remain accessible under More.

Home brings today's fixtures, registrations awaiting review and next actions onto the main screen. Matches collects live, current-day, upcoming and earlier unfinished fixtures. People finds teams by team or player name and opens their season squad. Settings links to account profile, security and competition permissions.

## Competition workflow

Competitions open their configured current season, with fallback selection favoring an ongoing or open edition over older completed editions and future drafts. The season switcher remains available on every competition section, and the URL retains season and section selection across reloads.

The six competition sections are Overview, Tournaments & seasons, Teams & players, Matches, Standings & awards, and Settings. Payments, analytics, media, history and registration reports remain under More.

Overview changes before kickoff, during play and after a completed final or ended season. It shows today's fixtures and outstanding work for the selected edition. Completing a group round does not falsely mark the whole tournament finished. Completed 0-0 matches do not enter the missing-result queue. Today uses Africa/Lagos dates.

Opening a team combines registration review, squad entries, player invitation links and list upload. Organizers can correct a squad entry's name and position without changing its shirt number. Upload and invitation panels open above the team panel. Existing approval, import, invitation, fixture, match centre, qualification, award and completion tools are reused.

Team, player, match and registration lists are scoped to the selected season. Historic competition records remain available through the season switcher and More. Match links open the existing match centre with organizer navigation retained. Competition permissions and database enforcement are unchanged.

## Verification and deployment

Production build and bundled audits passed. The focused workspace tests cover current-season selection, season isolation, Lagos midnight, goalless results, competition phases and team membership. Chromium checks cover 320x568, 390x844, 844x390 and 1280x900, including navigation, team approval, squad editing, nested panels, season reloads and operation links. Browser checks use fixture data and do not change the live database.

The preceding mobile popup and competition ad fixes remain included. Service-worker release is v74.6.150 so existing installations can receive the updated build.

Upload and extract the Hostinger dist ZIP into the website document root, normally public_html. Its index.html, assets, sw.js and .htaccess must be uploaded together. Keep a backup of the current deployment. The source ZIP is for development and must not be extracted into the public web root. No database migration is needed for this update.

This release is packaged, not deployed. Authenticated checks against the live site should follow upload.

Run `npm run verify:organizer` after installing Playwright Chromium to repeat the focused tests. CHROMIUM_EXECUTABLE supports a preinstalled Chromium binary. Run `npm run verify:mobile-commercial` to repeat the popup and advertising checks.
