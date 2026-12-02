# SKOR Africa v254: club player registration (email, phone and photo required)

## Problem
The club's "add player" form lived on the old club hub page. Since /my-club opens the Club Manager Dashboard, clubs had no
way to register a player themselves, only to approve players who joined through the link. Neither path required a photo
or email.

## Club dashboard → Squad → "Register a player" (new)
Full name, email, phone (WhatsApp) and photo are required; position and shirt number are optional.
- The photo is compressed and uploaded.
- Duplicate name or email in the squad is blocked.
- The overview quick action is now "Register / manage squad".

## Player join link (/clubs/<club>/join)
- WhatsApp number is now required.
- If the player's profile has no photo, they must add one; it's saved to their profile too.
- The email comes from their SKOR account; joining is blocked if the account has none.

## Database (applied live)
- skor_club_add_player now requires a valid email, a phone (10+ digits) and a photo uploaded through SKOR.
- Any club squad registration (manager-added or join request) is rejected without email, phone and photo.
- Tested: missing email, missing photo, bad phone and a join request without contact details are all refused; a complete
  registration is accepted.
