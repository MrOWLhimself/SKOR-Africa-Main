# Release v363: premium share cards and brand palettes

## Premium cards (admin only)
- New "Premium ★" tab in Card Studio, shown only to admin and super admin accounts.
- 12 designs on the SKOR brand system: Starting XI tiles, Team XI grid, Starting night, Line-up pitch,
  Fixtures hero, Fixtures cards, Fixtures run-in, Fixtures backdrop, Match stage, Next match, Full time bars, Qualified.
- Lineups use player photos from registration. Players come from a submitted lineup or are picked from the squad
  (start / bench / not in, captain).
- Admins can add a hero or background photo, and a photo per player, from their device. These photos stay on the
  device (object URLs). They are not uploaded or saved. Each player photo has zoom and position sliders.
- Download or share (native share sheet). Downloads and shares are counted as premium_<type>.
- Code: src/lib/premiumCards.js, src/components/cards/PremiumCardsTab.jsx. Playfair Display (OFL) added to public/fonts.

## Palettes
- Five new palettes that blend with SKOR lime: Pitch green + lime, Midnight + lime, Lime & aqua glow,
  Paper + olive & lime, Light + forest green. They work for every existing card design and the premium designs.
- Migration 20261214260000_card_palettes_brand.sql lets skor_card_templates_save store the new keys (applied).
