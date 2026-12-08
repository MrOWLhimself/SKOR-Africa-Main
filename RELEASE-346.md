# Release 74.6.346: weak-network fixes, awarded results, group share cards, coach signup

## Setup
1. Database: run `supabase/migrations/20261208170000_signup_roles_fix.sql` in the Supabase SQL editor. It is safe to run more than once.
2. Upload the web build. `vercel.json` changed, so redeploy on Vercel rather than only copying files.

## Weak network
- Error toasts now use plain words. Examples: "Connection problem. Check your network and try again.", "The network is slow and this took too long", "SKOR is busy right now", "Your session expired". Raw text such as "TypeError: Failed to fetch" is no longer shown. This applies to every screen through one wrapper.
- Data that fails to load because the request never got through is retried up to 3 times with growing gaps (about 1.5 s, 4 s, 9 s), with jitter. Server errors (5xx) are still not retried, so an outage is not made worse.
- After coming back online, screens with stale data refresh automatically. Before, the "Connection restored" banner appeared but nothing refreshed.
- Reads that hang on a weak signal stop after 45 seconds, so the page can offer "try again" instead of spinning forever. Saves are never cut short, because a save that timed out on the phone may still have reached SKOR.
- On 2G or data-saver, a short "Slow connection" notice appears.

## Event minute decides the half
The database already stores the period from the minute. A card entered as 20' while the match is at 70' is saved as first half (`a_01_event_time_period` trigger, release 74.6.33x). The match timeline and public match page now also sort by half first, then minute. An event still labelled first half but far past the half (for example 36' in a 25-minute half with no stoppage recorded) is shown in the second half. A late 20' correction sits in the first half, and 45+3 stays before 46'.

## Awarded / forfeit results (checked)
Award a played match (for example for an ineligible player):
- the result becomes 3–0, or the actual score is kept if the margin was already 3 or more;
- the table is recalculated;
- the original score and reason are kept;
- the award can be withdrawn, which restores the original;
- player goals, assists and clean sheets keep describing the game that was played.

Added in this release:
- Public match page: "Awarded 3–0 following a ruling: Ineligible player. Original result: A 2–1 B."
- The match header, scoreboard, competition site and portal fixture cards show "Awarded result · Played 2–1" instead of "Full time".
- Analytics label changed from "Walkover awards" to "Awarded results".

Forfeiting one match and withdrawing or expelling a team remain separate actions.

## Group standings share cards
Card Studio "Tables" and the fan-zone "Share table" buttons now give one card per group for group-stage competitions, the same tables as the public Standings tab. Before, they only had the stage-less league table. No database change is needed.

## Audit items checked
- Coach signup saved as "fan": **confirmed and fixed.**
  - Cause: the signup trigger only accepted fan, player, organizer, referee and club_manager. Coach and scout became fan and were marked onboarded, so the follow-up "set role" was refused.
  - The SQL above adds coach and scout. It also repairs accounts that asked for coach or scout and are still on fan. Other roles are never changed, and an "admin" request still becomes fan.
- Camera and location blocked by hosting: **confirmed and fixed.**
  - `vercel.json` sent `camera=(), geolocation=()`, which blocks the QR scanner and check-in location on Vercel.
  - It now sends `camera=(self), geolocation=(self)`, matching `.htaccess`. Microphone stays off.
- WhatsApp send without an organiser or admin check: **not found.**
  - `backend_gateway` sendWhatsAppNotification calls `requireAdmin`.
  - communications-engine accepts only admins or the internal secret.
  - If the deployed functions are older than the repo, redeploy them.
- Public views: `competition_player_rating_summary` and `public_referee_assignments` were switched to security_invoker in release 74.6.33x.
- Still open, not in this release: merging staff, coach and club workflows into one place; a database index and performance pass, which needs database access; and the SEO audit.
