# Switching on WhatsApp and SMS notices

The code is deployed. Add the keys below in Supabase: Project Settings > Edge Functions > Secrets (or Edge Functions > Secrets).
The engine picks WhatsApp if all WhatsApp keys exist, otherwise SMS if the Termii keys exist.

## SMS (Termii), fastest to set up
1. Create an account at termii.com, fund the wallet, and register a Sender ID (e.g. SKORAFRICA); approval for Nigerian networks usually takes a few working days.
2. Ask Termii to enable the DND (transactional) route so messages reach numbers on Do-Not-Disturb.
3. Add secrets:
   - `TERMII_API_KEY` = your API key
   - `TERMII_SENDER_ID` = the approved Sender ID
   - optional `TERMII_BASE_URL` = the base URL shown in your Termii dashboard (default https://api.ng.termii.com)
   - optional `TERMII_CHANNEL` = `dnd` (default) or `generic`

## WhatsApp (Meta WhatsApp Cloud API, no middleman fee)
1. Meta Business account, business verification, and a phone number not already used on the WhatsApp app.
2. Create a message template: category Utility, name `skor_update`, language English, body exactly:
   `{{1}}` (new line) (new line) `{{2}}`
   Example values: "Player suspended" / "Ade Bola is suspended for 1 match after a red card. https://skor.africa/..."
3. Add secrets:
   - `WHATSAPP_ACCESS_TOKEN` = permanent system-user token
   - `WHATSAPP_PHONE_NUMBER_ID` = the phone number ID (not the number itself)
   - `WHATSAPP_TEMPLATE_NAME` = `skor_update`
   - optional `WHATSAPP_TEMPLATE_LANGUAGE` = `en` (default)

## Which notices go to phones
Player suspended (player and team manager), team registration received and approved (team manager), official assigned to a match (official).
Players can opt out of phone messages through their email preferences (WhatsApp setting).
