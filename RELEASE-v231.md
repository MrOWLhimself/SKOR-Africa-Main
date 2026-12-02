# SKOR Africa v231 (app 74.6.212, service worker v74.6.228)

## Lineups
- The lineup preview now shows the bench right away. Every selected player who is not starting is a substitute, numbered 1, 2, 3… in order. Before, the box showed the player's place in the whole squad list (so the first sub showed 12), and the bench was empty until someone edited a box.
- Bench numbers can still be changed; the preview and saved lineup follow the box.

## Tournament Settings access
- Links from Competition Settings (registration structure and others) open Tournament Settings for co-organisers and competition owners instead of redirecting to the overview. The page now waits for sign-in to load before checking access. (DB: `skor_can_manage_tournament`.)

## Predictions
- A congratulations pop-up for fans when a prediction they made earns points: exact score or correct result, final score, their pick, points, a "Share my win" image and a link to the leaderboard. Each result is shown once per device. The in-app notification on scoring already existed.
- Organisers: a "Winners" button on each finished match in Fan predictions. It lists exact-score and correct-result winners with their pick and points, with "Copy list" (text for WhatsApp) and "Share winners" (image).
- Fan names show as "First L." and no longer as the default "SKOR Fan".
- DB: `skor_my_prediction_results`, `skor_prediction_winners`, `private.predictor_name` update (already live).
