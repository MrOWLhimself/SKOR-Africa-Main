# v74.6.200 — Fan Man of the Match and Match Day Check-in

## Run in the Supabase SQL Editor
`20261103160000_fan_motm_and_matchday_checkin.sql`

## Fan Man of the Match
- Opens automatically at full time for 2 hours. Organisers can open it for older matches, extend it or close it, and can turn it off per competition.
- Fans pick from the players who actually played (participation, then lineup, then match records). Signed-in or guest, one vote per device, changeable until it closes.
- Percentages appear after you vote. "Fans' choice" is shown next to the official MOTM.
- It sits on the match page (Timeline and Fan Zone tabs) and on the Banter tab. Share links open straight on the vote.

## Player passes (replaces the old QR)
- The old player QR was made by a third-party website and held plain, unsigned data that anyone could fake. Every registered player now has a unique pass code, and the QR is generated on the device.
- The QR opens `/pass/<code>`: a live verification page with photo, team, competition, next match and eligibility.
- **Players** see their own pass on the dashboard and on their own profile (only their own).
- **Clubs** get "Player passes" in the club hub: credit-card size, 8 per A4 page, printable.
- **Organisers** can print every pass in the competition from the new Match day tab.

## Match day gate
- `/gate?match=…`, linked from the Match Desk ("Gate check-in"), the match page and the Match day tab.
- Scan with the phone camera (works on iPhone and Android) or type the code. SKOR checks live:
  - the right competition and the right team;
  - registration approved;
  - no active suspension (96 players are suspended right now);
  - in the submitted lineup (shown as a warning if not).
- The result screen shows the photo for a face check. "Allow entry anyway" records an official override. Denials are recorded with the reason.
- Both squads are listed with eligibility, and can be marked entered or denied by hand.
- The old `/check-in` page now redirects to the gate.

## Fan check-in
- The gate has a "Fan QR" to show or print as an A4 poster. Fans scan it and pick their side to check in. It's open from 3 hours before kickoff until 4 hours after.
- Attendance badges: I was there (1), Loyal fan (5), Regular (10), Season ticket spirit (25), Legend of the stands (50).
- The check-in screen links to the banter, Predict and Fan MOTM.

## Organiser Match day tab
- Totals: fan check-ins, different fans, returning fans, players cleared, players turned away, Fan MOTM votes.
- Each match: fans, players in, players turned away, fan MOTM vs official MOTM, with an "Open gate" button.
- Print all passes; Fan MOTM on/off switch.
