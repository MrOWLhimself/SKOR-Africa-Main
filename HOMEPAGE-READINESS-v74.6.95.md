# Homepage readiness, v74.6.95

## Changes

The homepage's Games cards now link to the appropriate published edition. GATIG retains `/gatig`; other editions use `/games/:slug`. A general edition page reads its actual public Games record, sports programme, fixtures and confirmed results. Unpublished EKO and NUGA remain hidden. Historical Games UUID links also resolve. All programme rows are paginated rather than sampled.

The athlete spotlight reads confirmed public events from a completed match, joined to the canonical public player profile. It excludes private competitions, unpublished matches, results under review and rejected events. It displays the match date, competition, performance and source, with athlete and match links. It uses no career counters. The current source contains Adedayo Ibrahim's two goals for Collins Edwin SC in its 3-0 result against Elite Stars FC on 30 September 2026. This is confirmation in SKOR's match ledger, not an additional independent verification by this release. The first spotlight is football/futsal because this query's goals and assists have those meanings; other sports need their own performance selection rules.

The mobile menu now scrolls within the available screen height, closes on navigation or Escape and locks background scrolling. The navigation toggle is a labelled 44px target. Tablet-sized screens use the menu rather than crowded desktop navigation. Homepage buttons wrap, image panels preserve proportions, and mobile actions fill their container. Floating Telegram and install sheets account for device safe areas. Reduced-motion preferences disable homepage animation.

The install hook handles blocked storage, identifies iPads using desktop-mode Safari, consumes the shared install prompt once and handles prompt failures. Acceptance of the prompt no longer prematurely claims installation before the browser's `appinstalled` event. Installation help uses an accessible focus-managed dialog. The iPhone instructions include Safari, Add to Home Screen, Open as Web App if shown, and Edit Actions if needed. Live scores require a connection; offline claims were narrowed to previously visited pages.

The newsletter now says "African sports news". Submission errors no longer show a false success message, and mobile fields use readable 16px text with accessible labels.

Telegram fixes add competition and Games subscription scopes alongside existing tournament, team, club and player scopes. Competition follows survive edition changes. Canonical match alert delivery resolves competition and Games through tournament links and deduplicates chats after applying alert preferences. Games follows also join the existing native Games announcement audience. My follows shows names and allows scoped unfollowing. The webhook rejects requests without its configured secret. The linked-admin lookup uses the actual `user_id` column. Games announcement links now point to the edition slug or GATIG archive.

## Verification and limitations

25 automated tests pass, including source/publication filtering, follow persistence, duplicate follows, write failures, match-to-competition/Games alert resolution and recipient preferences. All 28 existing PWA configuration checks pass. Frontend lint has no errors. Production build and hashed-asset integrity verification pass.

A live anonymous REST call returns the confirmed athlete spotlight. `telegram-public-info` returns the active `skorafrica_bot` identity. Unsigned webhook requests return 403. Existing notification logs include successful historical goals, reminders, standings and full-time messages. These are historical delivery evidence, not a fresh delivery test for this release.

Actual iPhone, Android and desktop installation has not been tested. The local Chromium runtime cannot start because sockets are unavailable, and the local preview server fails on network-interface enumeration in this environment. The cloud browser can inspect the deployed desktop homepage but does not provide device emulation here. Responsive source changes therefore still need a device check after Hostinger upload.

A fresh Telegram follow-and-receive test requires a real test account/chat. No live subscribers were messaged or their preferences changed during this work. Native Games alert preference handling and the full notification-trigger matrix across all sports still need broader verification. The improvements here fix source mapping and delivery audience resolution, not every producer of notifications in SKOR.

Database changes were applied. Edge deployment status is recorded in the release handoff below. The frontend becomes live only after uploading the dist contents to Hostinger.

## Deployment handoff

The database spotlight function and subscription indexes are live. The updated Telegram webhook (v4), match notification delivery (v14) and Games notification function (v16) deployed successfully on 30 September 2026. Both unsigned webhook and notification requests were rejected with 403 after deployment. No subscriber messages were sent as a test.

Upload the contents of the Hostinger dist ZIP, including its `.htaccess`, to the site's web root. Keep the assets from this release together with its index. This package uses service-worker release v74.6.95. After upload, verify at phone widths 320, 375, 390 and 430 pixels: open and scroll both navigation menus, use the install help, inspect the spotlight photo and buttons, open Telegram and follow a published competition from a real account. Confirm a test notification reaches only that account. On Android/desktop, complete a real browser installation; on iPhone, use Safari and Add to Home Screen.
