// Mobile numbers for notifications (WhatsApp/SMS). Same rule as the communications engine:
// Nigerian numbers become +234 followed by 10 digits; other countries need 10-15 digits with their country code.
export function normalizeMobile(value) {
  const digits = String(value ?? '').replace(/\D/g, '');
  if (!digits) return '';
  const intl = digits.startsWith('0') ? `234${digits.slice(1)}` : digits;
  if (intl.startsWith('234')) return /^234[789]\d{9}$/.test(intl) ? `+${intl}` : '';
  return intl.length >= 10 && intl.length <= 15 ? `+${intl}` : '';
}
export const isValidMobile = (value) => normalizeMobile(value) !== '';
export const MOBILE_HINT = 'Use a mobile number, for example 0803 123 4567 or +234 803 123 4567.';
export function requireMobile(value, label = 'WhatsApp number') {
  const normalized = normalizeMobile(value);
  if (!normalized) throw new Error(`${label} is not valid. ${MOBILE_HINT}`);
  return normalized;
}
