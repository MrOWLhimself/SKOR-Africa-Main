# Release 74.6.339 readiness
## Deployment
- Upload the complete dist directory, including .htaccess.
- Check /release.json returns 74.6.339.
- Check the page response permits camera=(self), geolocation=(self), microphone=().
- Verify signup and login with a designated coach test account.
- Test staff request approval through the selected club dashboard.
- Verify QR scanning on Android and iPhone with normal browser permission prompts.
- Keep the preceding frontend and database backup available. Run a backup restore drill in a separate environment.

## Result operations
Use a test competition to cover regulation results, penalty results, no-shows, post-match awards and award withdrawal. Confirm points, goal difference, player events, public notices and result images. A downstream match that has started must block a qualifier change; resolve the competition case before retrying. Reversal records are retained privately.

## Controlled rollout
Start with one competition and designated organiser, club manager, coach and referee accounts. Record completion of registration, approval, lineup, result publication and correction without developer help. Expand only after those journeys and mobile checks pass. Do not send unsolicited launch messages.

## Operational checks still required
Leaked-password protection is a Supabase Auth setting and has not been changed by this code release. Confirm availability and enable it in the project's Auth password security settings.
A full review of all privileged functions, payment provider flows, every sport format, load testing and backup restoration remains required. Anonymous grants were narrowed only for routines already explicitly requiring a signed-in user.
The performance check used a warm, privileged SQL query and is not a public API load benchmark.

## Verification completed
Production build, security source audit, SEO source audit and production-readiness static audit passed. Four pre-existing pagination/SELECT-star warnings remain.
Three goal-summary tests passed. Browser component tests passed for awarding, withdrawal with a required reason, and club approval/decline. These browser tests used mocked RPC responses.
Live SQL tests passed for anonymous public ratings/referee reads and award/withdrawal/re-award in a rolled-back transaction, including restoring standings.
The unread notification count used its existing partial index and completed in 0.236 ms in one warm privileged SQL test. No new index was needed.
Supabase no longer reports the two security-definer views or nine mutable search paths. Anonymous privileged-function findings reduced from 479 to 433; the remaining functions need individual assessment and include legitimate public readers.
Backend gateway is deployed as version 37; onboarding as version 6. No real result was changed by testing and no messages were sent.
After uploading dist, run: node scripts/verify-hosted-release.mjs https://skor.africa
GitHub release checks are supplied for repositories using this source; they are not installed into an external repository by this package.
