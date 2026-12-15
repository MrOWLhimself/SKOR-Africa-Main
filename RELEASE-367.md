# Release v367: Instagram news bite card

- New public/news-card.php: 1080×1350 JPEG for each published story (/news-card.php?slug=<slug>).
  Cover photo, SKOR logo pill, QR code to the story, lime (SKOR brand) card with date and a black section label
  (NEWS BITE, MATCH REPORT, FEATURE, ANALYSIS, CAMPUS SPORT …), headline (up to 3 lines) and the story's subdeck
  (subtitle, or excerpt; up to 4 lines), sized together to fit,
  footer with @skor.africa and skor.africa.
- Fonts for server-drawn cards in public/fonts/card (Inter ExtraBold/SemiBold, Bebas Neue; OFL).
- New edge function qr-matrix-v1 (deployed): returns the QR pattern for skor.africa links only.
- Database (apply after this release is uploaded): 20261216120000_instagram_news_card.sql makes queued Instagram
  posts use the news bite card. An Instagram image chosen in a story's share options still takes priority.
  Other platforms are unchanged.
