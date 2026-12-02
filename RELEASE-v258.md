# SKOR Africa v258: Analytics coverage

## Already live (no upload needed)
- public_analytics function:
  - accepts every action event the site sends: video plays, match shares, competition follows/unfollows, follow settings, content selection, plus signup and login (6 of 7 were being rejected before);
  - new cookie-free `anon_view` action.
- Migration `20261117100000_cookie_free_counts.sql`:
  - `analytics_anonymous_daily`: one daily counter per page (page type, source, device, country) for visitors without analytics consent. No visitor ID, session, IP or user is stored.
  - `admin_traffic_daily(days)`: server-side daily totals for the admin dashboard.

## In this upload
- Visitors who have not accepted analytics are counted cookie-free; nothing is saved on their device. Bots and headless browsers are skipped.
- New action events: search (search page), prediction submits (Predict and Fan League), every file download (cards, ZIPs, PDFs, sheets) with its file type.
- Admin Command Centre traffic chart now uses server totals (it was limited to the latest 10,000 rows) and shows consented and cookie-free views stacked.
