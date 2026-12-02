# Matchday update v74.6.156

## Included
- Competition follow settings use a portalled, scrollable dialog bounded by the mobile viewport. Accessible channel and moment switches include in-app alerts.
- Follow and notification settings offer Telegram account connection and show actual link status. WhatsApp tournament notification controls are removed.
- Future approved goals, kickoff, half-time and full-time events fan out to opted-in followers. In-app messages are inserted directly; email and linked Telegram deliveries use the existing five-minute worker, bounded retries and deduplication. Delivery rechecks subscriptions, account preferences, publication and goal approval.
- The email worker uses configured Resend credentials, or the existing Mailtrap configuration when Resend is absent. No historical failed jobs are replayed by this release. Provider configuration was checked without sending test messages; inbox delivery was not tested.
- Recorded paper observations appear beneath the timeline for authorized document staff, through a narrow read-only projection. Source references, partial coverage and unknown times are retained. Existing public record permissions remain unchanged. Provisional analysis has not been made public or promoted into verified statistics or appearances.
- Document Centre adds a recorded analysis report alongside the original blank capture sheet. Generate a new report to include saved observations and approved official events; earlier document versions remain unchanged.
- Document Centre adds three fixture-specific substitution request slips per A4 page, with player out/in, shirt numbers, minute/period, coach signature and official approval. Team managers/coaches and organizers can download these; coach access does not grant access to private official reports. Open Fixture documents from the match page.

## Backend applied
- follower_notifications_v156
- coach_documents_v156
- organizer_recorded_analysis_v156
- skor-communications-worker version 5

The frontend requires uploading the contents of the Hostinger dist archive to the site web root. Retain hosting configuration and backend credentials separately. Source archive is for development, not public hosting.

## Validation
- Full project build and existing audits passed; final asset integrity: 603 files.
- Follow dialog tested at 320x568, 390x844 and 1280x800 with external writes mocked.
- Isolated SQL fixtures verified follower deduplication, opt-outs, draft guards, manager/organizer document access and restricted provisional analysis reads. No production match records were changed by tests.
- A4 substitution slips and multipage analysis PDFs rendered and visually checked.
- Notification worker health check: email and Telegram credentials present. No external test messages sent.

## Review restriction
Automatic approval review rejected an earlier proposal to publish provisional player analysis. The applied alternative restricts that projection to authorized document staff. Public access to those provisional observations remains unavailable pending explicit authorization and review.
