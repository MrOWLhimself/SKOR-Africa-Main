# v297: Possession on the public match page

- Fans now see possession (%) at the top of Match Stats on the match page (result view and Statistics tab), from what the Match Desk records.
- Statistics tab: total, 1st half and 2nd half possession; during a live match it refreshes every 15 seconds and shows which team is on the ball.
- Shown only after both teams have had the ball, so a single tap never shows 100%.
- Database: public.skor_match_possession_public(match) returns percentages only; the raw possession log stays private to admins and analysts.
