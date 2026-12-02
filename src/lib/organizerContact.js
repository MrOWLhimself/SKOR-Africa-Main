export function organizerContact(data = {}) {
  let stored = {};
  if (typeof data.contacts_info === 'object' && data.contacts_info) stored = data.contacts_info;
  else { try { const parsed = JSON.parse(data.contacts_info || '{}'); if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) stored = parsed; else stored = {notes: data.contacts_info || ''}; } catch { stored = {notes: data.contacts_info || ''}; } }
  const clean = value => typeof value === 'string' ? value.trim() : '';
  const phone = clean(stored.phone);
  const email = clean(stored.email);
  const whatsapp = clean(data.organizer_whatsapp) || clean(stored.whatsapp);
  const digits = whatsapp.replace(/[^\d]/g, '');
  const dial = phone.replace(/[\s().-]/g, '');
  return {stored, phone, email, whatsapp, notes: clean(stored.notes), phoneHref: /^\+?\d{7,15}$/.test(dial) ? `tel:${dial}` : '', emailHref: /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? `mailto:${email}` : '', whatsappHref: /^[1-9]\d{6,14}$/.test(digits) ? `https://wa.me/${digits}` : ''};
}
