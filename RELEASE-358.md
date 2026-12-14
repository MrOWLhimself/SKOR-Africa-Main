# Release 358 (74.6.358): match-day reliability

## Database (already applied live)
- `20261214240000_result_editor_events.sql`: `core_record_result_event_v1`
- `20261214250000_return_match_to_schedule.sql`: `core_return_match_to_schedule_v1`

## Set Result now records events
- In the match centre, Set Result's "add goal / card / substitution" always failed with "Failed to add event". It used the live-scoring function, which refuses any match that is not live, and Set Result is used before kick-off and after full time.
- It now uses a new organiser-only function:
  - the minute decides the half;
  - player goals and cards reach player stats and the table;
  - a goal event can raise the score to match the record but never lowers a score the organiser typed;
  - on a live match it hands over to the normal live path.
- Errors now say what is wrong (for example "Withdraw the awarded result first") instead of "Failed to add event".
- Tested rolled back on a real completed 0-1 match: a 20' home goal saved as first half, the score became 1-1, the scorer was credited and the table updated.

## Return to schedule
- New organiser button on live and finished matches in the match centre, next to Set Result. It needs a reason (8+ characters).
- The match goes back to Scheduled, 0-0, unlocked. Its events, appearance confirmations, Man of the Match, ratings and possession are removed, so the table and player stats stop counting it.
- A full copy of everything removed is kept in `match_operator_action_log` (action `RETURNED_TO_SCHEDULE`).
- Knockout matches are unwound through the existing Reopen rules: refused if the next round has already kicked off.
- Awarded/walkover results must be withdrawn first; WAUG Games fixtures are excluded.
- Tested rolled back: 5 events removed, both teams' played count went down by one, the scorer lost the goal, and the archive was written.

## Social auto-sharing (needs one step in Supabase)
- Cause: the every-minute job that sends queued posts reads the vault secret `social_worker_secret`, which does not exist, so the worker was never called. Stories are queued correctly; one story (Teniola Samuel, 14 Dec 05:40) is waiting for Facebook and Instagram.
- Fix: in Supabase SQL editor run `select vault.create_secret('<the same value as the SOCIAL_WORKER_SECRET edge function secret>', 'social_worker_secret');`. Queued posts go out within a minute.

## Offline capture on the SKOR Match Desk
- When the signal drops, goals, cards, substitutions and other official events tapped on the Match Desk are kept on the device instead of failing.
- They show in the capture log as WAITING, with a "N events waiting for signal" pill at the bottom of the screen.
- They are sent in the order they were captured as soon as the connection returns (checked on reconnect and every 15 seconds).
- Each event keeps its own ID, so an event that was sent just before a timeout is never recorded twice.
- A waiting event can be undone before it is sent.
- If the server refuses a waiting event when it syncs (for example, the match was already ended from another device), it is removed and the scorer sees a clear message naming the event and minute.
- The organiser "Add event" panel uses the same outbox. Before, it only queued when the phone reported itself fully offline; it now also queues on timeouts and failed requests on a weak signal.
- Analysis-only taps (passes, shots for the analyst feed) are not queued; they still show a plain-language error.

## Event minute decides the half
- New events were already stored by minute (database trigger). Two remaining spots trusted the stored label:
  - the referee report's half-time score, which now decides by minute;
  - analysis events from the Match Desk, which now save as first half when the minute is before half time.
- 523 older events (Aug to early Dec) still carry a second-half label for a first-half minute. They were not rewritten: re-saving events on a verified match sends it back to "correction required". Every screen and report decides the half from the minute, so they display correctly.

## Awarded and walkover results
- Re-tested end to end (rolled back, nothing changed live):
  - awarding a played match gives 3-0 and moves the points;
  - withdrawing the award restores the original score and table exactly;
  - walkovers block event entry and update the table;
  - withdrawing a walkover restores the fixture.
- Match centre cards now say "Awarded" or "Walkover" instead of "Completed", so a 3-0 isn't read as a played score.

## Test suite fully green
- An old WAUG countdown test disagreed with the current rule (arrival day is Games Day 1). The test was updated; the countdown itself is unchanged.
- A match-news test expected "Home scorer" in lower case; names are now shown capitalised ("Home Scorer"), which is correct, so the test was updated.
- Result: 233 tests pass, 0 fail.

## Checked, already done in v346
- Group standings share cards, coach signup role (migration confirmed live), camera/location permissions, friendlier network errors and retries.

Includes everything from v353 to v357.
