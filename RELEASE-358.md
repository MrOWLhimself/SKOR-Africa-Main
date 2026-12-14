# Release 358 (74.6.358): match-day reliability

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
- WAUG Games countdown counted "Games Day 1" from the arrival date, a day before competition started. It now counts from the first competition day (arrival dates are still kept).
- A match-news test expected "Home scorer" in lower case; names are now shown capitalised ("Home Scorer"), which is correct, so the test was updated.
- Result: 233 tests pass, 0 fail.

## Checked, already done in v346
- Group standings share cards, coach signup role (migration confirmed live), camera/location permissions, friendlier network errors and retries.

Includes everything from v353 to v357.
