# Release v74.6.182 (2026-11-01)

## WhatsApp / SMS notices (ready; switch on by adding a provider key)
- communications-engine v17 (deployed): new "phone" channel = WhatsApp when configured, otherwise SMS (Termii), otherwise not sent.
  - WhatsApp now uses an approved template (required for business-started messages; plain text was rejected outside a 24-hour reply window).
  - SMS via Termii, at most 3 parts (459 characters) per notice.
  - Only valid mobiles are used (Nigerian numbers: 234 + 10 digits).
- Migration `20261101150000_phone_channel_whatsapp_sms` (applied): "sms" allowed in the queue; "phone" added to: player suspended, team registration received, team registration approved, official assigned. Rescheduled fixtures stay email/Telegram/push only (cost).
- Nothing is sent by WhatsApp/SMS until keys are added (see WHATSAPP-SMS-SETUP.md).

## Phone numbers at registration
- New shared check `src/lib/phone.js` (same rule as the engine), with tests.
- Player self-registration: number required (as before) and now format-checked; saved in international form.
- Team registration (3 forms): WhatsApp number required (as before) and now format-checked.
- Manager/organiser adding a single player: WhatsApp number now required.
- Bulk squad upload: phone optional but checked. Fixed a bug where every upload failed: rows were sent with a `whatsapp` field that does not exist; numbers now save to `player_phone`.

Service worker release: v74.6.198.
