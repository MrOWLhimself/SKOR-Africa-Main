# v296: Assign Match Desk analysts from the admin dashboard

- New admin page /admin/match-analysts (Admin dashboard > Match Desk Analysts).
- Assign analysts to a whole competition, to chosen fixtures (tick one or many), or to all competitions.
- Add several people at once (emails separated by commas or new lines); several analysts can cover the same fixture. Optional note, e.g. "home team events".
- Fixture list shows who already covers each match; current analysts are grouped by competition, with filter and remove.
- Analysts only see the fixtures/competitions they're given on the Match Desk.
- Database: match_desk_analysts.match_id and note; skor_desk_analyst checks fixture assignments; skor_desk_access returns matches; skor_desk_analyst_grant(p_email, p_tournament, p_matches, p_note).
