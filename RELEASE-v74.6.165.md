# SKOR Africa v74.6.165

The match-event timeline now refreshes immediately after recording, undoing or syncing an event. Writers previously invalidated `events` while the timeline read `match-events`; realtime delivery could hide the mistake intermittently.

Substitutions show incoming and outgoing labels in the organizer, public and operator timelines. Both players must belong to this match lineup before saving. Missing lineup selections now direct the organizer to Match setup. Switching team or event clears stale player selections. The operator sends the paired substitution metadata and shares an opportunity only at the same match, team, period and minute.

Offline saves are explicitly described as pending sync, rather than falsely announcing a recorded event when connectivity has returned before the success message.

Validation: cache tests use the actual React Query cache and check that unrelated matches remain untouched. Selection tests cover missing, identical and opposing-team players. The shortened-half rendered timeline regression is retained. The actual save panel and event service were also exercised through the canonical timeline at 390px and 1280px, with realtime deliberately absent. Component lint and the full production build passed.

## Production data captured on 23 October 2026

Mathematics' existing 36/39/39 substitutions were verified and not duplicated. Physics: Nobil Abefe #99 replaces Divine Gift #2 at the organizer-reported 67', second half. The time is explicitly flagged for review because the match used 25-minute halves and the saved full-time clock is 47:03. The match was not reopened and its 5–0 result was preserved.

Physics half-time numbers 20 and 23 have no confirmed identities or shirt mappings in the supplied squad. Their report is saved as a pending official incident; no fictional players or appearances were created.

The Physics coach caution and History's two player cautions and coach caution are saved in existing official incident reports. They are NOT yet match-event cards or included in card totals. The History walkover remains 3–0 and has no playing appearances or performance records.

## Database proposal not applied

`proposals/NOT-APPLIED-match-events-and-walkover-discipline-v165.sql` is a review proposal only. Automatic approval review rejected this production multi-function migration because it would change event recording, player binding and walkover/statistics rules. Do not execute it as part of uploading the Hostinger frontend. It needs explicit approval and further database regression tests before deployment.

## Deployment

Backend data capture is live. The frontend fix takes effect after the Hostinger dist is uploaded. No production database function, policy or grant was changed by this release.
