# SKOR Africa v237 (app 74.6.218, service worker v74.6.234)

Database: skor_player_page is already applied live.

## One premium player page
- /players/:slug, /athlete/:slug and /player?id=… all open the same page. Owners keep their editing tools at /player?id=…&manage=1 (Manage button), and /player with no id still opens your own profile.
- Cinematic hero: photo cut-out, big name, shirt number watermark, verified badge, position, number, age, team and competition.
- Buttons: Follow, Share card (the existing player share card), and Scout (or Manage for the owner).
- Stats grid: apps, goals, assists, average rating, minutes (or wins), MOTM.
- Form, last 5: rating chips, or the W/D/L result where a match has no rating.
- Scout snapshot:
  - goals per game, G+A per game, minutes per goal, win rate, clean sheets (keepers), discipline;
  - automatic tags (Clinical finisher, Goal machine, Creator, Safe hands, Winner, Big-game player, Reliable starter, Disciplined);
  - a note on which stats the competitions don't record;
  - open to trials / transfer.
- Tabs:
  - Overview: honours from match awards and top scorer by competition, the season-by-season table, recent matches, bio, Claim this profile;
  - Matches: last 10 with rating chips and goal, assist and card icons;
  - Career: competition awards and other-sport history;
  - Media.
- Contact details are never shown. Private profiles are visible to the owner and admins only.

## Live Centre (/match-centre)
- Date strip (2 days back to 4 ahead, today highlighted).
- Live now: big red cards with a running clock, minute bar and scores.
- Filters: All, ⭐ My teams (your picked team in Fan League plus followed competitions), and one chip per competition. Search.
- Matches grouped by competition (logo, Table link): live minute, kick-off time with Predict, or FT with dimmed loser and penalties. Your teams are starred and sorted first.
- Tapping a live match opens a quick sheet: big score, key events (goals, cards), live reactions, Open match.
