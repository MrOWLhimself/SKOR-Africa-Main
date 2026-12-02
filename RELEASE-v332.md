# SKOR Africa v332 — Player CV (also includes v331 discipline reset)

## Player CV
- New page `/player/cv?id=<player>`, opened from a "Player CV · download or share" button on every player page.
- One printable record for trials, academies and scouts, built from SKOR match records: identity and position, career at a glance
  (matches, minutes, goals/assists or clean sheets/saves, Man of the Match, average rating), a career table per competition and team,
  honours, detailed analyst stats where tagged, recent matches, transfers.
- Trust checks on the CV: claimed by the player, profile verified, date of birth on record, parent consent (under-18s), and how many
  matches come from officially verified results. A QR code links back to the live SKOR record.
- **Download PDF** (A4, via the browser's print/save) and **Share** (phone share sheet or copied link).
- Safeguarding: no phone or email ever appears. Under-18s show age only; their photo is hidden unless a parent agreed to a public
  profile (except for the player, their team manager, the organiser or an admin).

## Database (already applied to the live project)
- `20261130130000_discipline_reset.sql` (v331): organiser discipline reset; IHFL Season 6 cleared for the knockouts.
- `20261130140000_player_cv.sql` (v332): `skor_player_cv(p_ref)`.

## Upload
Extract `SKOR-Africa-dist-v332.zip` into `public_html`. It includes the v330 and v329 changes, so this one upload brings the site fully up to date. Service worker version v74.6.324.
