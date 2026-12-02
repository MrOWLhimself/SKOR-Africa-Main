# SKOR Africa v282: card automation and marketing (1-7)

1. Automatic cards at full time
   - Card Studio > Settings: "Send cards automatically at full time" (plus player match cards and milestone cards).
   - When a match is completed, a database trigger queues a card job (3-minute wait to confirm player of the match).
   - An organiser's device with SKOR open makes the cards and sends them in the background (AutoCardWorker in the
     app layout; checks every 2 minutes; loads the card code only when there is a job). If no organiser has SKOR open,
     the cards go out the next time one does. Admin devices only process competitions they created.
   - Audiences and channels for automatic cards are set in Settings.
2. Player match cards: one per scorer / assist maker (goals, assists, rating, minutes, season goals), sent to the player
   and their club manager. Also in Card Studio > Results.
3. Milestones and Team of the Week
   - Milestones: hat-tricks (and 4+ goals) and the 5th, 10th, 15th, 20th, 25th, 30th, 40th, 50th, 75th, 100th goal of the season.
   - Team of the Week tab: best XI in a 4-3-3 from match ratings (or goals, assists, clean sheets, MOTM), star player highlighted, 3/7/14-day window.
4. Season recap: Card Studio > Season recap for any club (or all clubs) and top players; players and club managers can
   make their own from My cards ("Make your season recap").
5. QR code on every card (player profile, match page or competition page) with "Scan to open".
6. Ambassadors and rewards
   - /ambassadors: monthly board of the most viewed and shared players, clubs and competitions; "Your card rewards" panel.
   - A visit to /card/:id is remembered for 30 days; a new account created afterwards is credited to that card, and a
     competition they create counts as a conversion. 1 free month per new competition for the card's creator.
   - Social desk > Organiser rewards: months due per organiser, "Record" button (ledger; apply the months in billing).
7. Card sponsor: Settings > Card sponsor (name, logo upload, website). "Presented by" with the logo on every card,
   the sponsor link on the public card page, and a card reach panel (cards, views, shares, downloads, messages).

## Database (run in the SQL editor)
- 20261118340000_social_cards_automation.sql
