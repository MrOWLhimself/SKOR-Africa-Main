export function normalizeCompetitionWhatsApp(value) {
  const phone = String(value || '').trim().replace(/[\s().-]/g, '');
  if (!/^\+[1-9]\d{7,14}$/.test(phone)) throw new Error('Enter a WhatsApp number with country code, for example +2348012345678.');
  return phone;
}
