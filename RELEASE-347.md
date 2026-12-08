# Release 74.6.347: simpler Settings and a minimised tournament card

No database changes. Upload the web build.

## Tournament card (Today and Settings)
- It now starts **open** while the tournament is in Draft or Open, and **minimised** once it is Live or Completed.
- When minimised it shows only:
  - the stage badge;
  - the Draft → Open → Live → Completed flow;
  - two chips: team registration state and players open.
- **Manage** opens the rest: the team registration switch, Open all / Lock all for players, Groups, Stages, Knockout and Settings.
- **Move to …** now sits inside the opened card, with a one-line note on what the move does, so the stage is not changed by a stray tap.
- Each organiser's open or closed choice is remembered per tournament on that phone.
- **Late entries:** moving to Live still closes team registration. The organiser can switch it back on at any time during the season for late teams. The card then shows "Late team entries open", and the switch reads "Open for late entries while matches are played".
- **Switch fixed:** the toggle was drawn as a large yellow blob on phones. A global "buttons are at least 44px tall" rule was stretching it. It now draws as a normal toggle and keeps a large tap area.

## Settings: 7 sections become 4, plus Advanced
| New section | Contains |
|---|---|
| Competition | Name, dates, venue, logo and colours; a fold for match format, points and discipline; a fold for groups, table and squads (number of groups, tiebreakers, highlighted places, player limit) |
| Entry & fees | Registration link and rules, entry fee, Paystack payout |
| Public page | What fans see, name and date format, Telegram, and "Notify followers" |
| Documents | PDF templates and print exports |
| Advanced | Repair standings, the "Ready to complete?" check (now a readable summary instead of raw data), embeds and API, delete tournament |

Moved out of Settings:
- **Award winners** → competition workspace, Awards → "Award winners & certificates".
- **Tournament sponsors** → Publicity → "Sponsors & campaigns", above campaigns.
- **Polls** were already in Publicity.

Other changes:
- The two-row bottom bar is gone:
  - **Share** is a button beside the title.
  - **Save** appears only when something has changed ("You have unsaved changes · Save").
  - **Fix Standings** and **Delete** moved to Advanced.
  - **Notify Followers** moved to Public page.
- The "Unsaved changes" label no longer appears when nothing was edited. Before, empty fields counted as changes.
- On phones, the sections are a sticky row of chips. On desktop they stay as a side list.
- Old links still work: #identity, #rules, #structure and #tournament-setup open Competition; #registration opens Entry & fees; #close opens Advanced.
