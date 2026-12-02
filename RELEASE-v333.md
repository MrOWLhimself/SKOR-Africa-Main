# SKOR Africa v333 — Verified badge for players

## Player side (on their own CV)
- A player who has claimed their profile sees "Get the Verified badge on your CV" above their CV.
- They enter their full name as on the document, date of birth, document type (national ID / NIN, passport, driver's licence,
  voter's card, school ID, birth certificate) and upload a photo or scan (JPG, PNG, WEBP or PDF, up to 5 MB).
- While waiting they see "Verification requested"; if rejected they see the reason and can try again.

## Admin side
- New page `/admin/player-verification` (also listed in the admin tools): Waiting / Approved / Rejected tabs.
- Each request shows the player, their teams and match count, the name and date of birth entered (with a warning if they differ from
  the profile or the date already on record), and an "Open document" button (a 5-minute private link).
- Approve: the profile becomes verified, the date of birth is recorded, the CV shows the badge and the player's age.
- Reject: a reason is required; the player sees it.
- The document is deleted from storage as soon as the request is decided.

## Privacy
- Documents are in a new PRIVATE storage bucket: only the player who uploaded and admins can open them.
- The request table has no public access; everything goes through checked functions.

## Database (already applied to the live project)
- `20261130150000_player_verification.sql`

## Upload
Extract `SKOR-Africa-dist-v333.zip` into `public_html` (includes v329–v332). Service worker version v74.6.325.
