# Release 375 · Admin control room

Includes everything from v374.

## New layout for /admin
- One navigation instead of three. A sidebar groups everything into six areas: Overview, Competitions,
  People & clubs, Content & growth, Money and Platform. Each area also lists its related admin pages
  ("more tools"), with a count where something is waiting.
- Search box (press /) finds any section or admin page by name or keyword.
- On phones the sidebar becomes a menu button with the current section name and a "waiting" count.
- Each section loads only when it is opened. Before, all 25 panels were downloaded with the page.
- If one panel fails, the error stays inside that panel and the rest of the control room keeps working.
- Old links still work (?tab=command, ?tab=events, ?tab=blog and every other old tab name).

## New Overview (default page)
- Exact numbers from a new server function (`admin_overview_v1`, admin only, read-only). The old
  Command Centre counted rows from capped lists, so it showed 2,000 player profiles when there are 7,800+.
- Review inbox: team registrations, player ID checks, profile claims, transfers, club claims and records,
  results under review, data corrections, flagged stories, leads, applications and print orders. Each row
  opens the page where it is handled.
- Coming-up fixtures, views this week compared with the week before, new accounts, quick actions and the
  latest audit log entries.

## Fixes
- Subdomains: super admins were shown "Admin access required" (it only accepted the role "admin" or one
  hard-coded email). Club subdomain saves wrote to columns that do not exist and always failed; club
  subdomains now show as following the club page address. Competition subdomain saves no longer change the
  competition's page slug, so existing links keep working.
- Newsletter: campaign log rows were written with column names that do not exist, so nothing was logged and
  the email log showed blank types and previews. Failed sends are now marked as failed and counted.
- Tournaments: reassigning an organiser only searched the first 1,000 accounts; it now finds any account.
  Status changes, organiser changes and "add team" now show an error instead of failing silently or
  leaving the button stuck on saving.
- Teams status change, account invites, subscription activate/cancel/create and organiser payout saves now
  report errors.
- Matches: a match that has a result can no longer be deleted from the admin list (it feeds standings,
  player records and awards). Use Data repair, where every change is logged.
- Squad health and Rankings used a column that does not exist on registrations, so every registration was
  counted as "tournament-only" and rankings merged nothing.
- Website analytics "Platform stats" no longer downloads about 40,000 rows on open; it uses the exact counts.
- Newsroom summary no longer downloads 20,000 page-view rows; it uses each story's own view and share counts.
- Removed duplicate headings inside panels and the unused Blog redirect panel.

## Super admin access outside /admin
- Super admins are now treated like admins on: single-match edit, manage and event pages, athletics events,
  team dashboards, match fan-zone comment removal, scout notes, and tournament TV pages (comment moderation,
  overview organiser tools, completed-tournament report).
- Tournament TV pages compared the organiser's email with the tournament's owner id, which never matched,
  so real organisers did not get their moderation and report tools. They now use the same server check as
  the rest of the organiser screens (creator, competition managers, moderators, admins).

## Database
- `supabase/migrations/20261221120000_admin_overview_v1.sql`: adds `public.admin_overview_v1()` (security
  definer, refuses non-admins, read-only). Applied. Reverse with
  `drop function if exists public.admin_overview_v1();`
