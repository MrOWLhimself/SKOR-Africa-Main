# v309: Card discipline for teams and organisers

- Every card recorded in a match notifies the team's manager, owner and coaches straight away: player, match, minute, what it means (e.g. "2 of 3 yellow cards: one more means a suspension") and the fine if one is set.
- Club dashboard > Discipline: per team, yellow/red totals, players suspended now (do not select), players one yellow from a ban, each player's cards and unpaid fines, all cards with their status, and how to pay the organiser.
- Competition dashboard > Discipline & fines (organisers): set yellow and red fines, currency and payment instructions; see unpaid / paid / waived totals; filter by status, team or name; Mark paid (with amount), Waive or Undo. Teams are told when a card is cleared.
- A card removed or corrected on the Match Desk updates or voids its record automatically; recording a card is never blocked.
- Cards from the last 60 days are brought in (no notifications for those).
- Database: card_fine_settings, card_fines, trigger on match_events, skor_team_discipline, skor_org_card_fines, skor_card_fine_update, skor_card_fine_settings_save.
