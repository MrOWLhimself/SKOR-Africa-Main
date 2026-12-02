# SKOR Africa v281: social cards for players, clubs, organisers and SKOR

## Card Studio (/organizer/cards?tournament=ID, from the competition dashboard: "Social cards")
- Results: all results of a matchday (8 per card), a scoreboard card per match with scorers, and a player-of-the-match card.
- Fixtures: matchday fixtures (8 per card) and a matchday card per fixture.
- Players: top scorers (leader in a large photo, 2nd to 5th in smaller photos, 6th to 10th as a list) and recent players of the match.
- Tables: league table, or one card per group.
- Awards: one card per individual award (tournament_awards).
- Post 4:5 (1080x1350) or Story 9:16 (1080x1920). Players without photos get a clean initials portrait.
- Per card: download, share sheet, copy caption + link, WhatsApp / Telegram / X / Facebook, and Send.
- Send: featured players, whole squads, club managers, organiser, Telegram followers; by email, Telegram, WhatsApp.
  The organiser can edit the ready-made caption (with hashtags) before saving.
- Sent cards tab: views, shares and messages sent per card.

## Delivery (communications-engine)
- Email shows the card image above the caption with an "Open, download and share" button.
- Telegram sends the card as a photo with the caption.
- WhatsApp sends the image when WHATSAPP_IMAGE_TEMPLATE_NAME (an approved template with an IMAGE header and body "{{1}}\n\n{{2}}") is set. Otherwise it sends the text template with the card link, and the link preview shows the card.
- New ?action=channels reports which channels are switched on (no secrets).
- Queue processed by the existing 5-minute cron. Marketing category "share_cards" respects unsubscribe preferences.

## Public card page (/card/:id)
- The card, its caption, share buttons, download, and links to the match and competition, plus a "Run your competition like this" call to action.
- Link previews for WhatsApp, Telegram, X and Facebook are the card image (seo-render.php). Cards are noindex.

## My cards (/my-cards) and Social desk (/admin/social-desk)
- My cards: every card featuring the signed-in player or a team they manage, with share buttons. Linked from the dashboard.
- Social desk: every card across SKOR for SKOR's own accounts, with image download and caption copy (admins).

## Database (run in the SQL editor)
- 20261118330000_social_share_cards.sql: share_cards table, skor_share_card_create, skor_share_card_event, skor_share_pack,
  skor_share_card_deliver, skor_my_share_cards, skor_social_desk, and the "share-card" message template.
