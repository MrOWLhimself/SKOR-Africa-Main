# v327: match video with clickable key moments, organiser fixture checks, lineups before kick-off

Database: 20261130090000_match_video_moments.sql (NOT yet applied: run it in the Supabase SQL editor, or approve it when asked).
Upload: SKOR-Africa-dist-v327.zip into public_html. Until the SQL runs, the site works as before (live stream links still play;
the new panels stay hidden).

- Match video (first step to SKOR Vision): organisers paste a YouTube link for the full match plus where kick-off and the
  second half start in the video (Match page > Edit > "Full match video"). Every goal, card and penalty becomes a moment
  fans tap to jump to (10 s before goals) and share (?t= link). Uses the existing match_video_sources tables; YouTube only
  (the table allows only YouTube). Tested on IHFL PO2 with a pretend video: times line up for both halves.
- Organiser Today: new "Fixture checks": kick-offs before 06:00 or after 22:00 (e.g. 03:00 typed for 3pm), fixtures with no
  date, players without shirt numbers in teams playing in the next 14 days.
- Kick-off needs both lineups (football competitions): the Match Desk, Match Day and SKOR Match Desk kick-off buttons stop
  and ask for a reason if a team has no submitted lineup; with a reason the match starts and the reason is recorded in the
  lineup history (KICKOFF_WITHOUT_LINEUP).
