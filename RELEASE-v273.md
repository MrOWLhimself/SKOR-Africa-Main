# SKOR Africa v273

## Football: organisers can delete saved match events again
Cause (confirmed on the live database):
- The delete service only accepted the tournament creator or a listed moderator. Organisers who manage the competition (the same people allowed to record events) were refused with "Forbidden".
- The event list swallowed the error, so nothing happened and no message showed.
- After full time the match locks, the delete button was hidden and the undo route refused, so a wrong goal/card could not be corrected.

Fix:
- New database function `skor_delete_match_event`: same permission as recording; works after full time; removes the linked assist with a goal; rebuilds score, player records and the table; logs who deleted what.
- App calls it first, then falls back to the older routes (so deletes also work for competition managers before the SQL is run, on matches that are not yet locked).
- Delete now asks for confirmation, shows errors, and the button is clearly visible on phones (it was 30% transparent with hover-only highlight).

SQL to run: `SKOR-run-in-supabase-sql-editor.sql` (now includes v269, v270 and v273 parts).
