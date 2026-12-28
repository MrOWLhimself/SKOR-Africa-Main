# SKOR Africa v74.6.387: Premium alerts and a livelier app

## Checked first (live data, read-only)
- Phone alerts work: 503 delivered in the last 30 days. The only failures were 56 sent to phones that had turned alerts off.
- 94 people (103 devices, mostly Android Chrome) have phone alerts on.
- Goals, kick-off and half time were only sent to phones if the person found and ticked a separate box. Only 19 people had.
- A typical account had about 40 old unread alerts, so the red count never cleared.

## Changes
- **Alert settings redesigned:** switches instead of plain checkboxes, grouped into "On your phone", "Also send to" and "Alert me about", each with a short explanation.
- **Goals on the phone by default:** turning on phone alerts on a new device also turns on goals, kick-off and half time. There is still a switch to turn them off. The server keeps its limit of 8 live alerts a day per person.
- **Offer after following:** after following a competition, people without phone alerts get a one-tap "Turn on".
- **Red count that means something:** the bell and the app icon count only unread alerts from the last 14 days. Older ones stay in the inbox.
- **Android red dot clears:** opening the inbox clears SKOR alerts from the phone's notification tray, so the dot on the app icon goes away.
- **Live tab:** a pulsing red dot shows on the bottom bar's Live tab while any match is being played (one small check a minute, paused when the app is in the background).
- **Streak pop-up:** on phones it now sits above the bottom menu bar instead of covering it.

No database changes.
