# SKOR Africa v329 — parent / guardian consent for under-18s

## What changes
- **Player self-registration (Join team link)** now asks for the date of birth. If the player is under 18, a parent or guardian section appears: name, phone, relationship, and three separate agreements: taking part (required), filming/photos (optional), public profile (optional).
- **Team manager "Add player"** has the same section. Date of birth is optional there, but if it is given and the player is under 18, the guardian details and agreement to take part are required. Saved as "phone call with the parent".
- **Organiser Today** shows "Under-18s without parent consent", with a "Record consent" form for each player (signed paper form, phone call, or filled by the parent).
- **Public player list**: under-18s whose parent has not agreed to a public profile have their photo and profile link hidden. Name and stats stay.
- Guardian details are private: no public read access; only the player, their team manager, the organiser or an admin can see or change them.

## Database (already applied to the live project)
- `supabase/migrations/20261130110000_guardian_consent.sql`: table `guardian_consents`, functions `skor_save_player_age_consent`, `skor_player_age_consent`, `skor_consent_overview`, `private.minor_profile_hidden`, and a patch to `skor_players_directory`.

## Upload
Extract `SKOR-Africa-dist-v329.zip` into `public_html` (replace files). The service worker version is v74.6.322.
