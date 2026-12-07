# Release 74.6.340: match event timing

The database now normalises football event periods when an event is inserted or its minute is corrected. A 20-minute event entered while the match is at 70 minutes saves in the first half. Moving the event to 70 minutes moves it to the second half. The match clock is not changed.

The rule uses the configured match/tournament half duration, retains first-half added time and half-time boundaries, and excludes clock transition markers and other sports. No historic events were bulk rewritten. The updated frontend places legacy early-minute events in the first half and no longer resets a manually entered minute when the operator changes the event type.

## Deployment

Database migration applied to the connected SKOR Africa project. Upload the contents of the matching dist ZIP to the web host, including .htaccess, to activate the frontend changes. This package includes the prior v339 fixes. Source ZIP contains the migration and regression tests.

## Verification

- Nine timeline regression cases passed.
- Database transaction tests passed: live RPC card entry at 20 during minute 70; corrections in both directions; 25-minute halves; added time; half-time boundaries; extra time; no clock movement.
- Additional database tests passed: live first-half stoppage event, re-save after half time, correction to second half, basketball period untouched.
- Database tests rolled back all fixture/event changes.
- npm run verify:release passed with the four previously documented production-audit warnings.
- npm run build passed, including generated-page and asset checks.

No change to who can record or correct an event. No full historical data repair or full match discipline recalculation audit is included in this release.
