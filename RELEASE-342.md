# Release 74.6.342: award nomination card

Upload the contents of the dist ZIP to the web host, including .htaccess. **No SQL to run.**

This release contains everything in 74.6.341 (player awards on the CV) and 74.6.340 (event timing).

## Award nomination card (Share cards → Awards)
- New gold design, matching the approved IHFL mockup: thin given names over a bold gold surname, the competition's colour behind a gold frame, and an award badge with the competition logo and NOMINEE.
- **Cut-out photos**: a player photo with the background removed stands in front of the frame. Organisers can pick one with the new "Cut-out photo" field. The photo is only used on the organiser's device and is not uploaded.
- Ordinary photos are colour-graded into the frame. Players without a photo get large gold initials.
- **Stats fill in automatically**: position and matches played, team, and Man of the Match awards (or goals). The optional highlight replaces the Man of the Match column.
- Long names shrink to fit.

## Phones pick up the new version
The offline cache version is now v74.6.342 (it had stayed at v74.6.328 since v338), so installed apps and returning visitors are prompted to update.

## After uploading
- https://skor.africa/release.json shows 74.6.342.
- IHFL → Share cards → Awards → Award nomination card: pick a player, enter the award, Generate card.
