import { normalizeMobile } from './phone.js';
export function parseTeamList(text) {
  const rows = []; let row = [], cell = '', quoted = false;
  const input = String(text || '').replace(/^\uFEFF/, '');
  for (let i = 0; i < input.length; i++) {
    const c = input[i];
    if (c === '"') { if (quoted && input[i + 1] === '"') { cell += '"'; i++; } else quoted = !quoted; }
    else if (!quoted && (c === ',' || c === '\t')) { row.push(cell.trim()); cell = ''; }
    else if (!quoted && (c === '\n' || c === '\r')) {
      row.push(cell.trim()); if (row.some(Boolean)) rows.push(row); row = []; cell = '';
      if (c === '\r' && input[i + 1] === '\n') i++;
    } else cell += c;
  }
  if (quoted) throw new Error('A quoted field is missing its closing quote.');
  row.push(cell.trim()); if (row.some(Boolean)) rows.push(row);
  if (/^(name|full name|player name|display_name)$/i.test(rows[0]?.[0] || '')) rows.shift();
  if (!rows.length) throw new Error('Add at least one player.');
  if (rows.length > 100) throw new Error('Import up to 100 players at a time.');
  const names = new Set(), numbers = new Set();
  return rows.map((r, i) => {
    const [display_name = '', position = '', jersey = '', whatsapp = '', movedFrom = ''] = r;
    const errors = [];
    const key = display_name.toLowerCase().replace(/\s+/g, ' ').trim();
    if (!key || display_name.length > 150) errors.push('A name of 1 to 150 characters is required');
    if (r.length > 5) errors.push('Use up to five columns: name, position, shirt number, phone, moved from');
    const moved_from = movedFrom.trim();
    if (moved_from && (moved_from.length < 2 || moved_from.length > 120)) errors.push('Moved from must be 2 to 120 characters');
    if (names.has(key)) errors.push('Repeated name in this list'); names.add(key);
    if (jersey && !/^\d{1,3}$/.test(jersey)) errors.push('Shirt number must be 0 to 999');
    const number = jersey && /^\d{1,3}$/.test(jersey) ? Number(jersey) : null;
    if (number !== null) { if (numbers.has(number)) errors.push('Repeated shirt number'); numbers.add(number); }
    const phone = whatsapp.trim() ? normalizeMobile(whatsapp) : '';
    if (whatsapp.trim() && !phone) errors.push('Phone must be a mobile number, e.g. 0803 123 4567');
    return { row: i + 1, display_name, position, jersey_number: number, whatsapp: phone, moved_from, errors };
  });
}
export const normalizedRosterName = value => String(value || '').toLowerCase().replace(/\s+/g, ' ').trim();
