# Player registration and newsletter contacts, v74.6.151

## Registration

The player team link opens the form immediately. Email, name, position and WhatsApp number are required. Players can choose their photo before signing in. The form and photo are saved locally for one hour while the player verifies their email.

Email access uses the existing Supabase passwordless sign-in flow with automatic account creation enabled. New users do not visit a separate registration page. Existing users sign in to their account through the same email step. Existing profiles are reused by verified user ID. An existing account without a profile is prompted to create one from the saved form. After a new account verifies its email, its profile and team entry are created together. The uploaded image URL is shared by both records.

The form resumes in the same browser after the email link or code is verified. If the link opens on another device or browser, the player can sign in and refill the form there; a locally selected photo does not transfer between browsers. The existing email template determines whether a sign-in link, verification code or both are sent. No template changes are required.

The backend derives ownership and email from the verified account. It never links people by name alone. Profile creation and roster creation are atomic. Retries reuse the same registration. The API checks tournament scope, squad limits, shirt conflicts, other-team registrations, closed seasons, global locks and temporary reopening expiry. Existing imported entries can be linked only by matching verified contact or account ownership. Duplicate names without contact proof require manager review.

The account email is retained on the protected account record and is not copied into a new public roster row. The roster links to the account through its user ID. Existing verified contact entries can still be claimed. No emails were sent as part of testing.

## Newsletter

The unclaimed-player segment now loads every page of tournament-player and profile data, normalizes email addresses, removes duplicate recipients and resolves an email from a linked account when available. It shows unlinked records, unique email recipients and records missing an email separately. Query failures show an error instead of an apparently empty successful audience. Claim-invite previews also show missing contacts.

The live inspection found 549 unlinked player records with no email, linked account or phone contact. Those records cannot receive an email invitation until contact details are collected. The interface explains this and suggests collecting emails through team managers or sharing player registration links. Player names are never used to invent contacts or infer ownership.

## Validation and deployment

The authenticated registration API and temporary-reopening timestamp column have already been applied to the connected SKOR Africa database. The private implementation has a public SECURITY INVOKER wrapper, with anonymous execution revoked. Existing table policies remain in place.

Rollback-only database checks passed for account ownership, profile/roster linkage, shared photo, verified account email, repeated submissions, duplicate shirt rejection, cross-team rejection and locked registration. Verification accounts and teams were rolled back. Unit tests cover validation, payload ownership, locks, audience counting and safe callback return paths. Isolated Chromium checks cover new-account continuation, saved photo restoration after reload, existing-profile reuse, missing-profile creation and newsletter counts at 320x568, 390x844, 844x390 and 1280x900. These browser checks do not send email or write production data. Live email delivery and a real user's email-link round trip still require a check after the frontend upload.

Production build and bundled audits passed. The preceding organizer, advertising and popup fixes remain included. The service-worker release is v74.6.151.

Upload and extract the Hostinger dist ZIP into public_html, replacing its existing build files together, including .htaccess, index.html, assets and sw.js. Keep a backup first. This frontend has not been deployed by Codex. The source ZIP is for development and includes SQL reference and rollback-only verification scripts; it should not be extracted into the public web root. Do not rerun every SQL file as a deployment step.

Run `npm run verify:player-registration` after installing Playwright Chromium to repeat the focused checks. CHROMIUM_EXECUTABLE supports a preinstalled Chromium binary.
