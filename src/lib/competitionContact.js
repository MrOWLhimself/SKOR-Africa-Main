import { normalizeMobile } from './phone.js';

export const COMPETITION_WHATSAPP_ERROR = 'Enter a valid WhatsApp number, for example 0803 123 4567 or +234 803 123 4567.';

// Same rule as the rest of SKOR (lib/phone.js): local Nigerian numbers (0803…) become +234…,
// other countries need their country code. Returns +<digits> or throws.
export function normalizeCompetitionWhatsApp(value) {
  const phone = normalizeMobile(value);
  if (!phone) throw new Error(COMPETITION_WHATSAPP_ERROR);
  return phone;
}
