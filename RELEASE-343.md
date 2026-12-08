# Release 74.6.343: organiser workspace

## Organiser workspace (competition dashboard)
- The 26 tabs are grouped into six areas: Today, Teams, Matches, Publicity, Awards and Settings. On phones these become a bottom bar, and "All sections" opens the full grouped list.
- Fan features (Fan League, predictions, fantasy, banter, fan sponsors) are hidden until the organiser switches them on under All sections. Nothing is deleted. The switch is saved on that device.
- Old links such as `?section=certificates` still work.

## Tournament control card
New on Today, at the top of Tournament Settings, and on the standalone tournament dashboard:
- the stage (Draft, Open, Live, Completed) with one "Move to …" button and a plain explanation of what each move does. Completing still runs the closure check first;
- a team registration on/off switch;
- player registration: open for all teams or lock all teams in one tap;
- groups, stages and the knockout bracket one tap away;
- shortcuts to fixtures and full settings.

The old lifecycle block in Settings → "Close & Archive" was removed. That section is now "Awards & close".

## Slow networks
- The competition dashboard loads panels only when opened: 247 KB down to 67 KB.
- Tournament Settings loads each section on demand: 165 KB down to 33 KB.
- The control card and to-do list show without waiting for every player and registration row.
- Fixture, season and match dialogs load only when opened.

## Fixes
- Notification pop-ups appeared twice because the bell is mounted for desktop and for mobile. Pop-ups now carry the notification id, so each one shows once.
