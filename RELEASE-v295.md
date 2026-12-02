# v295: Match Desk analysts

- New role: Match Desk analyst. SKOR admins can let someone use the admin Match Desk (/admin/match-desk) for one competition or for all.
- Analysts see only their competition's matches. They can record every event, possession and assists, and undo their own entries. They can't start, period-change or end matches, change results or open other admin pages.
- Admins manage analysts at the bottom of the Match Desk picker: add by SKOR account email, choose the competition, remove.
- Analysts get a "Match Desk" item in their account menu and a notification when added.
- Database: match_desk_analysts table, private.skor_desk_analyst, analyst checks in station, analysis and possession functions, lineup-status read policy, skor_desk_access / skor_desk_analysts / skor_desk_analyst_grant / skor_desk_analyst_revoke.
- Added: kissizko@gmail.com for Inter Hostel Football League Season 6.
