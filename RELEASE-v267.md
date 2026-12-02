# v267: media on the main site, smaller uploads (includes v264–v266)

Media (replaces the media.skor.africa WordPress Media Room):
- Match, edition, competition, player and athlete pages show a SKOR gallery (photos + video links) with a full-screen viewer.
- Organisers, competition moderators, club managers and SKOR admins see "Add media": photos are shrunk in the browser
  (max 1600 px WebP, ~200–450 KB, plus a 480 px thumbnail) and tagged to the page automatically. Video = YouTube, TikTok,
  Instagram or Facebook link. Hide / delete per item.
- Storage bucket skor-media refuses files over 1 MB. Database: 20261118140000_main_site_media.sql (applied live).
- The 28 WordPress photos were copied in (17 GATIG 2026 Football – Male, 11 Ijebu Premier League 26th Edition).

Upload size everywhere:
- Every photo over 350 KB sent to the uploads, athlete-photo or institution buckets is shrunk first (max 2000 px WebP).
  Example: 7.4 MB phone photo → 857 KB. Documents and result sheets are not touched.

Data fixes (live): WAUG women's volleyball 9 Oct medal match set to ABUAD 2–3 OAU (was Cancelled), stages corrected.
