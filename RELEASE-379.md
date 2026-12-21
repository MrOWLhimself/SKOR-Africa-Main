# SKOR Africa v74.6.379: Free and Premium plans

Includes v378 (app icon badge, premium phone alerts, verified player look).

## Already live (applied to production in this session)
- Migration `20261222120000_individual_plans.sql`:
  - `subscription_plans.audience` (organizer / athlete / fan).
  - New plans: **Athlete Pro** ₦2,000/month or ₦20,000/year; **SKOR+** ₦1,000/month or ₦10,000/year. Prices can be changed in Admin → Revenue control.
  - New gated perks (product "Player and fan plans"): `ad_free` (Athlete Pro, SKOR+ and all organiser plans), `athlete_pro_badge`, `athlete_verification_priority`, `fan_supporter_badge`.
  - `skor_profile_is_pro(profile_id)`: public yes/no for the PRO badge.
  - ID verification queue lists Athlete Pro requests first and marks them "priority" (audit row VERIFICATION_QUEUE_PRIORITY holds the old definition).
- Edge function `revenue-control-v1` v14:
  - One subscription per plan type per person: buying SKOR+ or Athlete Pro no longer overwrites an organiser plan (and the reverse).
  - Fixed: an already-confirmed payment reference could be verified again to add another 30 days. Each payment now applies once.
  - Fixed: renewing the same plan early now adds the new period on top of the days left instead of restarting from today.
  - New `my_plans` action (plans + perks for the signed-in person).
  - `config` returns organiser plans only unless `include_all` is sent, so the current /pricing page is unchanged.

## This upload (frontend)
- New page **/plans** (also /premium): Fans, Players, Clubs, Organisers, Scouts tabs; free vs premium side by side; Paystack checkout for SKOR+ and Athlete Pro; payment confirmed on return.
- No adverts for paying members: SKOR advert slots (AdSlot, news advert slots) hide for anyone with the `ad_free` perk. Competition sponsor slots stay.
- Player page: purple **PRO** badge for Athlete Pro members; owners without Pro see a "Go Athlete Pro" link.
- My SKOR (/fan): gold "SKOR+ supporter" badge, or a "Go SKOR+" link.
- Admin → Player verification: "Priority · Athlete Pro" tag on priority requests.
- Footer: "Free and Premium" and "Organiser pricing"; /pricing links to player and fan plans.
- Admin revenue control lists the new plans and the "Player and fan plans" product.

## Checks
- Rolled-back SQL test: Pro request sorted first, badge yes/no correct, existing organiser Pro still resolved.
- Anonymous calls to the deployed function: organiser plans only by default, all 5 with include_all, ad_free asks for sign-in.
- Build PASS, 287 tests pass, /plans screenshots on phone and desktop with no page errors.
