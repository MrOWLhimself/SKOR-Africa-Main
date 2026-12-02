# v338 (includes v337): web release 74.6.328

Upload the dist zip. **No SQL to run.** Every database change and server function is already live.

## v337: Venues and search
- **/venues**: shared list of places (35 to start). Anyone signed in can add a place.
- **/venue/<name>**: details, directions, upcoming matches, results and competitions played there.
- **Venue suggestions in match forms** (manual match, match edit, fixture scheduling). Picking a place links the match to it automatically.
- **Player CV clean link**: /player/cv/<name>. Old ?id= links still work.
- **Search engines and AI readers**: structured data for venue, coach and CV pages, footer links, and updated llms.txt.

## v338: Certificates
- **Organiser workspace, new "Certificates" tab**:
  - **Players**: issue to everyone who played, give awards (Top Scorer is suggested), see who's held and why, send reminders.
  - **Coaches & referees**: service certificates for referees, recognition for coaches, plus Coach and Referee of the Tournament.
  - **Design & note**:
    - Classic and Modern designs, or upload your own design and logo.
    - Two signatures. A phone photo of a signature is cleaned to ink only.
    - Your own note, with a live preview.
    - SKOR-branding switch (Competition Pro only).
  - **Issued**: every certificate with view and cancel, plus framed-copy earnings.
- **/certificates/<id>**: the gift box (open, the certificate rises, then the personal letter, share, download, order a frame).
- **/certificate/<code>**: public check page behind the QR code. Save image, PDF to print, share, order a framed copy.
- **/certificates**: my certificates (player, coach, referee), what's held and why, and framed-copy orders.
- **/profile/complete**: one page for everything a certificate needs:
  - passport photo, date of birth, gender, position, nationality;
  - phone, school, department, level, matric;
  - state of origin, emergency contact.
- **Dashboard**: banner for "Your certificate has arrived" or "Complete your profile to unlock it", and a My Certificates shortcut.
- **Player pages**: verified certificates listed.
- **Framed copies**: Paystack checkout (new function `cert-print-checkout`). Paid orders are confirmed automatically from the existing Paystack webhook.
- **/admin/print-orders**: printing queue (printing, ready for pickup, shipped, delivered), with buyer notifications.

## v338: Joining and sign-up
- **/join/competition/<name>**: one straight process. Club name and email, then the 6-digit code from the email, and the club is joined. People who already manage a club can pick it instead.
- **Email links** now finish joins automatically (club or player).
- **/register**: Coach option. Coaches go straight to the Coach Hub after sign-up.

## Check in Supabase
Authentication → Email Templates → Magic Link should include `{{ .Token }}`, so the join email shows the 6-digit code.
