# v74.6.171

Event feed and printable scoresheet use configured half duration. A minute 36 event belongs to the second half in a 25-minute format, including records with a stale first-half label. Explicit added-time fields preserve first-half stoppage events. Scoresheets no longer infer extra time solely from elapsed minutes.

Freshers Cup 7.0 strict_lineup was disabled live at organizer request. Kickoff tested successfully in a rolled-back transaction without starting an actual fixture.

Frontend requires Hostinger upload. Existing pending production period-transition function correction from v170 remains unapplied.
