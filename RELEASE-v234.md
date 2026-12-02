# SKOR Africa v234 (app 74.6.215, service worker v74.6.231)

Needs the database update: run SKOR-v234-database.sql once in the Supabase SQL Editor.

## Fans
- **My SKOR (/fan) "Today" tab:**
  - level and points, overall rank;
  - daily check-in with a streak flame and a 7-day strip; streak bonuses on day 3, 7, 14 and every 30 days;
  - today's 3 tasks;
  - live and upcoming matches with "Predict +5" or your pick;
  - pick your team (department);
  - 8 badges and your recent points.
- **Daily streak pill:** a small "Keep your streak alive" prompt once a day for signed-in fans. Hidden on organiser and admin screens.
- **Fan League (/fan-league):**
  - team (department) table and fan table, all-time or this week;
  - your position;
  - shareable image;
  - how points are earned.
- **Fan match journey on the match page:**
  - progress steps: Predict, Live, Vote MOTM, Share;
  - the prediction slip before kickoff;
  - "your pick is on track" during the match;
  - live emoji reactions with counts (+2 points, spam-limited);
  - the full-time vote prompt.
- **Points (server-side, never counted twice):**
  - daily check-in +10; prediction +5; exact score +50; correct result +20;
  - Fan MOTM +10; poll +5; match check-in +30; reaction +2; team pick +20.
  - Existing predictions, votes and polls are backfilled.
- **Security:** the leaderboard no longer uses the user-editable fan_profiles points.

## Players
- **"Share player card"** on every player profile: a 1080×1350 image with the rating marked "BASIC RATING", verified stats, photo or initials, and team and competition. The paid in-app player card is unchanged.

## Phone app (PWA) and alerts
- **One setup sheet on phones:**
  - step 1: add to Home Screen (Android install button, iPhone instructions);
  - step 2: turn on alerts.
  - Replaces the old install banner. Shown again at most once a week.
- **Manifest:** dark status bar, shortcuts (Live, Predict, My SKOR, Fan League), and separate regular and maskable icons.
- **Speed:** the first load stays about 260 KB compressed, with static files cached for a year.
- **Mobile check:** 25 main pages at 390 px with no horizontal scrolling.

## Organisers
- **Match Day screen (/organizer/match-day, button on the competition dashboard):**
  - the day's fixtures with each team's lineup status: Review, or Remind (sends the team a bell and phone alert);
  - banned players for each match;
  - Kick-off button;
  - live matches;
  - earlier matches still to finish;
  - previous/next day, and a jump to the next match day.
- **Guided recording:**
  - after a goal, a "Who assisted?" pop-up (saved as an assist event, so it counts in stats);
  - Full Time now opens a checklist first: goals match the score, goals without assists, Man of the Match, half-time pressed early, goal or card events with no player. Organisers can go back and fix, or end the match anyway.
- **Competition wizard templates:** University games (2×30), Community league, Knockout cup, Schools tournament (2×20).
- **Match rules card:** minutes per half, full-time minute, points, yellow-card ban threshold, and reset yellows before the knockouts. Applied to the new tournament.
