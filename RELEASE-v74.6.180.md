# Release v74.6.180 (2026-11-01)

## Sponsor data no longer public (audit fix 1)
- Database migration `20261101130000_close_public_sponsor_data_leak` (apply in Supabase):
  - removes "anyone can read" from `tournament_sponsors` (contact email, WhatsApp, amounts paid, Paystack references), `sponsor_metrics` (campaign values) and `single_match_sponsors` (WhatsApp); organisers and admins keep access through their existing rules;
  - adds `get_public_legacy_sponsor_report(sponsor_id)` so legacy `/sponsor-report?id=` links keep working with safe fields, by id only;
  - adds an index for the notification bell's unread count.
- Website: the official match sheet reads sponsors through `get_public_tournament_sponsors`; the legacy sponsor report uses the new function (name-based lookups removed, they allowed browsing every sponsor).
- Public pages were already using safe functions, so sponsor logos keep showing.

## Notification bell (audit fix 5)
- Bell with unread count in the header (desktop and phone), linking to the notification centre. Previously nothing linked to `/notifications` and 0 of 27,066 alerts had ever been read.
- "Mark all as read" in the notification centre; opening an alert updates the count.

Service worker release: v74.6.196.
