# SKOR Africa v74.6.386: Create competition works with local phone numbers

## Problem
On the last step, tapping **Create competition** seemed to do nothing. The organiser WhatsApp number was checked only at that moment, and it had to be in international format (+234…). A normal number like 0803 123 4567 was refused. The refusal showed as small grey text above the buttons, which looked like a hint. The number field itself is on step 1, two screens back.

## Fix
- Local Nigerian numbers are accepted and saved as +234… (0803 123 4567, 08031234567, +234 803 123 4567). Other countries still need their country code. This is the same rule SKOR uses for phone numbers elsewhere (`lib/phone.js`).
- The number is checked on step 1. **Continue** stays off until the name, sport and a valid number are filled in, and the page says what is missing. A bad number shows a red message under the field.
- If creating fails, the error shows in red. If the problem is on step 1, the form goes back there.
- The same fix applies to the create-event window and to the contact field on the completed tournament report.

## Checked
- Unit test `tests/unit/competition-whatsapp.test.mjs`.
- Browser test with mocked data: Continue is blocked without a number; "0803" shows the red message; "0803 123 4567" lets the organiser continue; Create competition starts the create step.
