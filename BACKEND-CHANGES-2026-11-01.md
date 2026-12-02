# Backend changes and findings: 2026-11-01

Changes were made to the live Supabase project `cqnvtzzenifzeojeotcx` (Skor Africa) through the Supabase connector. Each database change is also saved under `supabase/migrations/`.

## Applied to production
| What | How | Verified |
|---|---|---|
| Paused 3 WAUG cron jobs (`waug-scrabble-source-sync-5m`, `waug-allisports-feed-5m`, `waug-recordbook-refresh`). WAUG ended on 12 Oct and these were failing about 300 times a day. | Migration `pause_waug_2026_cron_jobs_after_event` (`20261101100000_...sql`). To resume: `select cron.alter_job(<jobid>, active := true);` | All 3 show `active = false` |
| Created the `contact_submissions` table. It existed in the project but was never applied, so the Contact page could not work. | Migration `v44_contact_submissions` (same SQL as `202608191100_v44_contact_submissions.sql`) | Table exists; RLS on; only `service_role` has access |
| Deployed Edge Function `contact-form-v44`, version 1, with `verify_jwt = false`. The app sends a publishable key, not a JWT; the function validates input, uses a honeypot field and rate-limits. | Source: `supabase/functions/contact-form-v44/` | An invalid message returned 400. A real test message was saved and returned 200; the test row was then deleted. |
| Removed `support@gmail.com` from the contact email recipients. It is not a SKOR address. Recipients now come from the `CONTACT_TO` secret, defaulting to `skorafrica.app@gmail.com`. | Same function | Deployed |
| Paused 2 failing NPFL scraper jobs: `npfl-sofascore-full-sync-10m` (job 31; blocked by SofaScore's 403 bot check, never succeeded) and `skor-npfl-source-sync-v2-10m` (job 14; npfl.com.ng source in ERROR since 28 Aug). | Migration `pause_failing_npfl_scraper_cron_jobs` (`20261101102000_...sql`). To resume: `select cron.alter_job(<jobid>, active := true);` | Both show `active = false`; `skor-npfl-sync-10m` (job 13) is still active |
| Fixed public pages failing for logged-out visitors (about 275 errors a day). Public read policies on 15 tables call `private.current_user_is_admin()` and the `can_manage_*` helpers, and `anon` had no `EXECUTE` on them. Granted `EXECUTE` to `anon` on `current_user_is_admin`, `can_manage_competition`, `can_manage_match` and `can_manage_club`. Also hardened `can_manage_club`, `can_manage_competition` and `can_manage_tournament` so a missing email can never match a stored empty-string email. | Migration `fix_anon_public_read_policy_helpers` (`20261101103000_...sql`) | Read as `anon`: all 15 tables return rows with no errors, and admin-only audit tables return 0. Write as `anon`: 0 rows changed on every table tested. |
| Stopped all remaining NPFL SofaScore jobs: `skor-npfl-sofascore-secondary-30m` (job 16) and `skor-npfl-sync-10m` (job 13). Job 13 also called SofaScore; it reported success but had written no SofaScore data since 28 Aug. No NPFL or SofaScore cron jobs remain active. | Migrations `pause_npfl_sofascore_secondary_job` and `pause_npfl_sofascore_detail_job` (`20261101104000_...sql`, `20261101104500_...sql`) | Query for active NPFL/SofaScore jobs returns none |
| Removed Resend; all email now goes through Mailtrap (`MAILTRAP_API_TOKEN`, `MAILTRAP_FROM_EMAIL`). `contact-form-v44` is now v2. `skor-communications-worker` (v8) no longer falls back to Resend. `nfac-live-sync-v1` (v17) sends follower alerts through Mailtrap; its cron job stays paused. Live `backend_gateway` already used Mailtrap, and the project copy was replaced with the live v36 source. | Edge Function deploys; sources under `supabase/functions/` | Contact form end-to-end: HTTP 200, `delivered: true` via Mailtrap; test row deleted. Worker email tests pass. |
| Blocked anonymous `EXECUTE` on 6 SECURITY DEFINER functions that write data with no login check: `generate_season_report_snapshot`, `rebuild_skor_football_rankings_v2`, `rebuild_sport_rankings`, `recalculate_referee_stats`, `recalculate_tournament_player_advanced_stats`, `sync_gatig_match_to_game_event`. Logged-in users, `service_role` and internal triggers keep access. | Migration `restrict_anon_rebuild_and_report_functions` (`20261101101000_...sql`) | anon=false, authenticated=true, service_role=true; no new permission errors in the Postgres logs |

## Action needed from you
1. **Contact emails:** sent through Mailtrap to `skorafrica.app@gmail.com`. To change or add recipients, set the `CONTACT_TO` secret (comma-separated) under Dashboard → Edge Functions → Secrets. You can delete any old `RESEND_API_KEY` / `EMAIL_FROM` secrets.
2. **Complete function backup:** production runs 144 Edge Functions, and 80 of them have no source in this project. On a machine with the Supabase CLI, run:

       supabase login
       supabase functions download --project-ref cqnvtzzenifzeojeotcx --use-api

   This writes the live source into `supabase/functions/`.
3. **Leaked password protection** is off: Dashboard → Authentication → Passwords.

## Verified safe
- The live `update_match_result`, `record_match_event`, `delete_match_event` and `recalculate_standings` check admin rights against `app_users`. The vulnerable `user_metadata.role` versions are NOT deployed.
- `*_internal` database functions cannot be called by `anon`.

## Findings not yet fixed (need a decision)
- **NPFL syncs:**
  - `npfl-sofascore-full-sync-10m` (job 31) runs every 10 minutes, 24/7. It has failed on every run since it was deployed on 19 Sep (`next_data_missing`) and has never recorded a sync run. SofaScore returns a 403 "challenge" to Supabase servers; your own `competition_sync_sources` row says so.
  - `skor-npfl-source-sync-v2-10m` (job 14) scrapes npfl.com.ng. Its source has been in `ERROR` status since 28 Aug.
  - `skor-npfl-sofascore-secondary-30m` (job 16) also fails.
  - NPFL data is still being updated by other means; the last match update was 31 Oct.
- **Not deployed:** `security-control-v45`, `production-readiness-control-v48`, `accreditation-control-v45` and 5 `manager-*` functions exist in the project but not in production. The Security Center and Production Readiness admin pages call two of them.
- **Migration drift:** production has 981 applied migrations, while this project has 340 files. Changes are being applied directly in production without being saved back to the project.

## Local project changes
- `src/supabase/` was moved to `supabase/archive/legacy-src-supabase/` and should never be deployed. See `supabase/archive/README.md`.
- `supabase/config.toml` now has an entry for `contact-form-v44`.

## 1xCup 2026: final crawl, data repair and pause
- **Sync fixes:** `skor-1xcup-lineup-sync-v1` is now v5 and `skor-1xcup-event-sync-v1` is now v9.
  - **Root cause:** both read only the first 1,000 of ~2,500 players because of the API page limit, so about 60% of players looked "unidentified". They now read every page.
  - An unidentified player or rejected row no longer abandons the whole match.
  - Events are processed in match-time order.
  - Problems are logged to `competition_sync_issues`.
- **Final crawl:** all 130 matches were crawled, lineups first and then events. 1xcup.ng has no timeline for matches 33, 82 and 135.
- **What the crawl damaged, and how each was repaired.** Re-saving recorded events is not safe under `football_event_rules_v161`, which runs on INSERT, and an upsert is an INSERT:
  - 475 previously confirmed events were downgraded to pending. All are restored to confirmed with a plain UPDATE, which does not re-run the rules.
  - 148 yellow cards were converted to `second_yellow_red`, each being the player's first card in that match. All are restored to `yellow_card`, tagged `metadata.repaired_from`.
  - 623 duplicate events were inserted because events saved in August by the older parser use a different `source_event_id` format: 137 goals, 13 penalty goals, 105 cards and 359 substitutions with the incoming and outgoing players reversed. All are deleted.
  - 165 + 121 + 3 suspensions created today had no genuine card behind them. All are deleted.
  - No follower or suspension messages were sent: the suspension notices had "no reachable recipients", and goal alerts are cancelled for finished matches.
- **Paused:** all five 1xCup cron jobs (migration `pause_1xcup_2026_sync_jobs_after_final_crawl`).
- **Result:**
  - 129/130 matches have full lineups (was 103) and 123 have substitutions.
  - 117/130 have goal events matching the final score. 2 have no source timeline. 11 have extra goal events from older duplicates that predate today; none of the extras were added today.
  - 31 substitutions remain pending, all genuinely new, and are listed under `EVENT_NEEDS_REVIEW`.

## Match rules and suspensions fixed (2026-11-01, later)
- **`private.football_event_rules_v161` is now safe to re-save** (migration `football_event_rules_idempotent_resave`).
  - A re-saved, already-verified event with the same type, minute, team and players is not validated again and keeps its values.
  - A yellow card no longer counts itself when deciding whether it is a second yellow.
  - Tested in a rolled-back transaction: a re-saved yellow stays yellow, a re-saved substitution is accepted, a genuine new second yellow still becomes a red, and an invalid new substitution is still rejected.
- **Late-recorded suspensions are now served** (migration `serve_late_recorded_suspensions`).
  - New `private.serve_suspension_from_completed_matches()` applies the existing serving rule to team matches completed after the card's match.
  - A new AFTER INSERT trigger on `season_player_discipline` runs it for every new suspension, platform-wide.
  - 1xCup backfill: 42 suspensions served. 47 remain active because the team had no later match.
- **Eligibility ignores later cards** (migration `eligibility_ignores_later_suspensions`). When a match is given, `season_player_eligibility_check` counts only suspensions from matches played before it. Tested: a later card does not block, an earlier card still blocks, and a check with no match is unchanged.
- **Result for 1xCup lineups:** blocked lineup rows went from 378 to 0 after re-running the lineup sync.

## 1xCup data finished (2026-11-01, final)
- **Red-card timing rule** (migration `20261101113000_football_event_rules_sent_off_chronology`): the two "sent-off player" checks in `football_event_rules_v161` now count only cards shown at or before the event's minute. Matches recorded live, in order, behave as before; events with no minute keep the old strict check.
- **Substitutions:** the 4 matches whose source lists had no starter information (132, 134, 136, 137) now have starters set to the players not brought on as substitutes. 30 of 31 substitutions are confirmed (match 132's 64' change was re-recorded in time order, migration `...113100`).
  - **1 left for operator review:** match 134, 59' YUSUF TAIWO AKANBI on for Samuel timothy oluwafemi. The source shows Samuel coming on only at 75', so the source contradicts itself.
- **`skor-1xcup-lineup-sync-v1` v6** (deployed):
  - infers starters from the page's timeline when the source gives none (only if that leaves 7-11 players; otherwise logs `LINEUP_STARTERS_UNKNOWN`);
  - no longer clears substitution minutes on re-runs;
  - now requires the `x-skor-cron-key` header; the paused cron job `skor-1xcup-lineup-sync` sends it (migration `...113200`).
  - Verified on matches 132/134: the result is identical to the manual fix; a call without the key gets 403.
- **Duplicate goals removed** (migration `...114000`, run by the owner in the SQL Editor): 21 old v3/v32 copies plus 4 goals 1xCup has deleted from its own pages (113 #1499, 129 #1738, 86 #1112, 87 #1122). 4 assists re-linked to the current goal; 2 assist links already broken by an earlier v3->v32 re-import repaired.
- **Duplicate fixture `1xcup-2026-sync-135` removed** (migration `...114100`): same teams/kick-off as 137 (Completed 2-2); 1xCup's page for 135 now returns 404. Only auto-generated rows referenced it.
- **Final state:** 130 matches, all completed. Every match with a timeline has goals equal to its final score (127). 3 have no timeline at source (ikeja-r2-033 0-0, ikorodu-r1-041 3-0, sync-82 3-0; the 3-0s may be walkovers). No broken assist links. 1 pending event (above). All 1xCup jobs remain paused.
- **Note:** the Supabase connector asks for confirmation on deletes; when that prompt cannot be answered, run the migration file in the SQL Editor instead.

## 1xCup closed (2026-11-01, evening)
- The public page stayed in its "live" layout because the tournament and season were still "Live": the close-out routine `reconcile_tournament_completion` skipped 1xCup (format `multi_stage`, final unnamed, knockout matches LIVE not PUBLISHED).
- Closed by migration `20261101120000_1xcup_close_competition`: knockout rounds named (Round of 16, Quarter-finals, Semi-finals, Third place, Final); tournament and season "Ended", end date 31 Oct, registration closed; competition auto-set to "Completed"; season archived to history (`auto-1xcup-2026-tournament`). Match publication status unchanged (no notifications).
  - **Champion: Tonic FC** (final 136: Young Strikers 0-0 Tonic, 4-2 pens). **Runner-up: Young Strikers FC.** **Third: JP Young Stars FC** (137: Collins Edwin 2-2 JP Young Stars, 2-4 pens).
- `reconcile_tournament_completion` now handles multi-stage tournaments and records the third-place team (migration `...120100`); verified in a rolled-back test that it reaches the same result once the final is published.
