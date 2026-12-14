// SKOR share card designs (Part 1): full time, half time, match day and today's results.
// Drawn on the device with canvas, like socialCards.js. Every design comes in three colour options
// (SKOR lime & black, competition colour on dark, competition colour on light), three sizes
// (portrait 4:5, square, story 9:16), an editable tagline and the usual sponsor + skor.africa + QR footer.
// Team crests, names, scores and scorers are the real ones from SKOR; nothing is invented.

import QRCode from 'qrcode';

const W = 1080, FH = 1350; // every design is laid out on a 1080x1350 frame
const HEIGHTS = { post: 1350, square: 1080, story: 1920 };
const HEAD = '"Bebas Neue", Impact, "Arial Narrow", sans-serif';
const SANS = '"DM Sans", Inter, Arial, sans-serif';
const doc = () => globalThis.document;

export const TEMPLATE_FORMATS = [['post', 'Portrait 4:5'], ['square', 'Square 1:1'], ['story', 'Story 9:16']];
export const PALETTES = [['skor', 'SKOR lime & black'], ['pitch', 'Pitch green + lime'], ['midnight', 'Midnight + lime'], ['lime_aqua', 'Lime & aqua glow'], ['paper', 'Paper + olive & lime'], ['forest_light', 'Light + forest green'], ['grey_lime', 'Dark grey + SKOR lime'], ['mono', 'Grey, black & white'], ['comp_dark', 'Competition colour · dark'], ['comp_grey', 'Competition colour + grey'], ['comp_light', 'Competition colour · light']];
export const PALETTE_KEYS = PALETTES.map(([k]) => k);
/** Two swatch colours (background, accent) for a palette button. */
export function paletteSwatch(key, accent) { const p = palette(key, accent); return [p.dark ? p.bg2 : p.bg, p.accent]; }
export const DESIGNS = {
  full_time: [['score_bar', 'Score Bar'], ['glow_glass', 'Glow Glass'], ['clean', 'Clean'], ['bold', 'Bold'], ['light_beams', 'Light Beams'], ['editorial', 'Editorial']],
  half_time: [['glow_glass', 'Glass'], ['score_bar', 'Score Bar'], ['clean', 'Clean'], ['light_beams', 'Light Beams']],
  matchday: [['banner', 'Banner'], ['panels', 'Panels'], ['spotlight', 'Spotlight'], ['editorial', 'Editorial']],
  results: [['results_board', 'Results Board'], ['ribbon_rows', 'Ribbon Rows']],
  fixtures: [['fixture_list', 'Fixture List'], ['results_board', 'Results Board'], ['ribbon_rows', 'Ribbon Rows']],
  schedule: [['team_schedule', 'Team Schedule']],
  lineup: [['pitch', 'Pitch'], ['starting_xi', 'Starting XI'], ['paper_sheet', 'Paper Sheet']],
  squad: [['paper_sheet', 'Paper Sheet'], ['starting_xi', 'Squad List']],
  table: [['standings_pro', 'Standings Pro'], ['grid_table', 'Grid Table']],
  groups: [['group_tables', 'Group Tables']],
  potm: [['motm_poster', 'MOTM Poster'], ['framed_potm', 'Framed'], ['side_panel_potm', 'Side Panel']],
  goal: [['goal_wave', 'Goal Wave'], ['goal_vertical', 'Goal Vertical']],
  player_stats: [['stat_column', 'Stat Column'], ['stat_sheet', 'Stat Sheet']],
  milestone: [['big_number', 'Big Number'], ['record_ladder', 'Ladder']],
  leaders: [['stat_leader', 'Stat Leader'], ['record_ladder', 'Ladder']],
  match_stats: [['stat_bars', 'Stat Bars']],
  bracket: [['bracket_split', 'Split'], ['bracket_dates', 'Dates'], ['bracket_slots', 'Slots'], ['bracket_lines', 'Lines']],
  transfer: [['deal_poster', 'Poster'], ['deal_split', 'Split'], ['value_hero', 'Value Hero']],
  market_values: [['top_five', 'Top 5'], ['most_valuable', 'Most Valuable'], ['value_board', 'Value Board'], ['record_ladder', 'Ladder']],
};
export const KIND_LABELS = { full_time: 'Full time', half_time: 'Half time', matchday: 'Match day', results: "Today's results", fixtures: 'Fixtures', schedule: 'Team schedule', lineup: 'Lineup', squad: 'Match squad', table: 'League table', groups: 'Group tables', potm: 'Player of the match', goal: 'Goal alert', player_stats: 'Player stats', milestone: 'Milestone', leaders: 'Stat leader', match_stats: 'Match stats', bracket: 'Knockout bracket', transfer: 'Transfer', market_values: 'Market values' };
export const DEFAULT_TAGLINES = { full_time: 'Full-time result, live on SKOR', half_time: 'Second half coming up', matchday: 'Come out and support', results: 'All the scores, live on SKOR', fixtures: '', schedule: '', lineup: '', squad: '', table: '', groups: '', potm: '', goal: '', player_stats: '', milestone: '', leaders: '', match_stats: '', bracket: '', transfer: '', market_values: '' };
export const designsFor = (kind) => DESIGNS[kind] || [];
export const defaultDesign = (kind, templates) => { const d = templates?.defaults?.[kind]; return designsFor(kind).some(([k]) => k === d) ? d : designsFor(kind)[0]?.[0]; };

/* ---------- colour ---------- */
const hex = (c) => { const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(String(c || '').trim()); if (!m) return null; let h = m[1]; if (h.length === 3) h = h.split('').map((x) => x + x).join(''); return `#${h.toUpperCase()}`; };
const rgb = (h) => { const x = hex(h) || '#000000'; return [1, 3, 5].map((i) => parseInt(x.slice(i, i + 2), 16)); };
const toHex = (r) => `#${r.map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('')}`;
const mix = (a, b, t) => { const x = rgb(a), y = rgb(b); return toHex(x.map((v, i) => v + (y[i] - v) * t)); };
const alpha = (h, a) => { const [r, g, b] = rgb(h); return `rgba(${r},${g},${b},${a})`; };
const lum = (h) => { const [r, g, b] = rgb(h).map((v) => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const onColor = (h) => (lum(h) > 0.45 ? '#071008' : '#FFFFFF');

/** Colours for a palette key. accent = competition colour. */
export function palette(key, accent) {
  const comp = hex(accent) || '#BFFE00';
  if (key === 'comp_light') {
    const acc = lum(comp) > 0.6 ? mix(comp, '#0B1220', 0.35) : comp;
    return { key, dark: false, base: '#F7F8F4', box: mix(acc, '#0B1220', 0.55), boxInk: '#FFFFFF', title: mix(acc, '#0B1220', 0.55), bg: '#F7F8F4', bg2: mix(acc, '#FFFFFF', 0.86), ink: '#0B1220', sub: 'rgba(11,18,32,.62)', faint: 'rgba(11,18,32,.08)', line: 'rgba(11,18,32,.14)',
      accent: acc, accentInk: onColor(acc), deep: mix(acc, '#0B1220', 0.55), panel: '#FFFFFF', panelInk: '#0B1220', block: mix(acc, '#0B1220', 0.45) };
  }
  // Brand blends: SKOR lime paired with pitch green, midnight navy and aqua; two light ones on paper.
  const LIME = '#BFFE00', INK = '#0A0F0B';
  if (key === 'paper') return { key, dark: false, base: '#F4F6F1', bg: '#F4F6F1', bg2: '#E4EBD8', ink: INK, sub: 'rgba(10,15,11,.62)', faint: 'rgba(10,15,11,.06)', line: 'rgba(10,15,11,.14)',
    accent: '#4D7A00', accentInk: '#FFFFFF', deep: INK, panel: '#FFFFFF', panelInk: INK, block: INK, box: INK, boxInk: LIME, title: INK };
  if (key === 'forest_light') return { key, dark: false, base: '#F2F6F1', bg: '#F2F6F1', bg2: '#DCEBDD', ink: INK, sub: 'rgba(10,15,11,.62)', faint: 'rgba(10,15,11,.06)', line: 'rgba(10,15,11,.14)',
    accent: '#0F6B36', accentInk: '#FFFFFF', deep: '#0D1A10', panel: '#FFFFFF', panelInk: INK, block: '#0D1A10', box: '#0D1A10', boxInk: LIME, title: '#0D1A10' };
  const brand = { pitch: ['#03140A', '#06200F', '#0E3A1C', '#0B2D16', '#04160A', LIME, '#FFFFFF'], midnight: ['#04060D', '#070B16', '#131B30', '#111829', '#070B16', LIME, '#FFFFFF'], lime_aqua: ['#02110F', '#031614', '#0C3D36', '#0B312C', '#05221E', '#2EE6A6', LIME] }[key];
  if (brand) { const [b, bg, bg2, block, box, boxInk, title] = brand; return { key, dark: true, base: b, bg, bg2, block, box, boxInk, title, ink: '#FFFFFF', sub: 'rgba(255,255,255,.64)', faint: 'rgba(255,255,255,.06)', line: 'rgba(255,255,255,.14)', accent: LIME, accentInk: '#071008', deep: '#FFFFFF', panel: '#FFFFFF', panelInk: '#0B1220' }; }
  const lifted = lum(comp) < 0.08 ? mix(comp, '#FFFFFF', 0.35) : comp;
  const base = { dark: true, ink: '#FFFFFF', sub: 'rgba(255,255,255,.64)', faint: 'rgba(255,255,255,.06)', line: 'rgba(255,255,255,.14)', deep: '#FFFFFF', panel: '#FFFFFF', panelInk: '#0B1220', boxInk: null };
  // Grey families: same layouts on charcoal instead of near-black.
  if (key === 'mono') return { ...base, key, base: '#0D0D0D', bg: '#111111', bg2: '#262626', accent: '#D4D4D4', accentInk: '#111111', block: '#2E2E2E', box: '#111111', boxInk: '#FFFFFF', title: '#FFFFFF' };
  if (key === 'grey_lime') return { ...base, key, base: '#18191A', bg: '#1C1D1F', bg2: '#2E3032', accent: '#BFFE00', accentInk: '#071008', block: '#34373A', box: '#1C1D1F', boxInk: '#BFFE00', title: '#BFFE00' };
  if (key === 'comp_grey') return { ...base, key, base: '#1A1B1D', bg: '#1E2023', bg2: '#30333A', accent: lifted, accentInk: onColor(lifted), block: mix(lifted, '#1E2023', 0.5), box: lifted, boxInk: onColor(lifted), title: '#FFFFFF' };
  const acc = key === 'skor' ? '#BFFE00' : lifted;
  return { key, base: '#050608', box: key === 'skor' ? '#0A0F0B' : mix(acc, '#03061A', 0.45), boxInk: key === 'skor' ? '#BFFE00' : '#FFFFFF', title: key === 'skor' ? '#BFFE00' : '#FFFFFF', dark: true, bg: '#040605', bg2: key === 'skor' ? '#0D1A10' : mix(acc, '#040605', 0.8), ink: '#FFFFFF', sub: 'rgba(255,255,255,.64)', faint: 'rgba(255,255,255,.06)', line: 'rgba(255,255,255,.14)',
    accent: acc, accentInk: onColor(acc), deep: '#FFFFFF', panel: '#FFFFFF', panelInk: '#0B1220', block: key === 'skor' ? '#101A12' : mix(acc, '#040605', 0.55) };
}

/* ---------- drawing helpers ---------- */
function rr(ctx, x, y, w, h, r) { const q = Math.min(r, w / 2, h / 2); ctx.beginPath(); ctx.moveTo(x + q, y); ctx.arcTo(x + w, y, x + w, y + h, q); ctx.arcTo(x + w, y + h, x, y + h, q); ctx.arcTo(x, y + h, x, y, q); ctx.arcTo(x, y, x + w, y, q); ctx.closePath(); }
function fit(ctx, text, max) { let t = String(text ?? ''); while (t.length > 3 && ctx.measureText(t).width > max) t = `${t.slice(0, -2)}…`; return t; }
/** Sets the largest font size (from size down to min) at which text fits max, then returns the (maybe shortened) text. */
function sized(ctx, text, max, size, family, weight = '', min = Math.round(size * 0.5)) {
  const s = String(text ?? '');
  for (let sz = size; sz >= min; sz -= Math.max(2, Math.round(size * 0.04))) { ctx.font = `${weight} ${sz}px ${family}`.trim(); if (ctx.measureText(s).width <= max) return s; }
  ctx.font = `${weight} ${min}px ${family}`.trim(); return fit(ctx, s, max);
}
function spaced(ctx, px) { if ('letterSpacing' in ctx) ctx.letterSpacing = `${px}px`; }
const initials = (name) => { const w = String(name || '?').split(/\s+/).filter(Boolean); return ((w.length > 1 ? w.slice(0, 2).map((x) => x[0]).join('') : w[0] || '?').slice(0, 2)).toUpperCase(); };
function loadImage(src, ms = 4000) {
  return new Promise((resolve) => {
    if (!src) { resolve(null); return; }
    const img = new globalThis.Image(); img.crossOrigin = 'anonymous';
    const t = globalThis.setTimeout(() => resolve(null), ms);
    img.onload = () => { globalThis.clearTimeout(t); resolve(img); };
    img.onerror = () => { globalThis.clearTimeout(t); resolve(null); };
    img.src = src;
  });
}
function cover(ctx, img, x, y, w, h) { const s = Math.max(w / img.width, h / img.height); ctx.drawImage(img, x + (w - img.width * s) / 2, y + (h - img.height * s) / 2, img.width * s, img.height * s); }
function contain(ctx, img, x, y, w, h) { const s = Math.min(w / img.width, h / img.height); ctx.drawImage(img, x + (w - img.width * s) / 2, y + (h - img.height * s) / 2, img.width * s, img.height * s); }
/** Crest: logo inside a white disc (works for logos with or without a background), or initials. */
function crest(ctx, img, name, cx, cy, r, pal, { ring } = {}) {
  ctx.save();
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.closePath();
  if (img) { ctx.fillStyle = '#FFFFFF'; ctx.fill(); ctx.clip(); contain(ctx, img, cx - r * 0.8, cy - r * 0.8, r * 1.6, r * 1.6); }
  else {
    ctx.fillStyle = pal.dark ? 'rgba(255,255,255,.1)' : alpha(pal.accent, 0.12); ctx.fill();
    ctx.fillStyle = pal.dark ? '#FFFFFF' : pal.deep; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.font = `900 ${Math.round(r * 0.7)}px ${SANS}`; ctx.fillText(initials(name), cx, cy + r * 0.04); ctx.textBaseline = 'alphabetic';
  }
  ctx.restore();
  if (ring) { ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.lineWidth = ring.width || 8; ctx.strokeStyle = ring.color; ctx.stroke(); }
}
function poly(ctx, pts) { ctx.beginPath(); pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.closePath(); }
function text(ctx, s, x, y, { font, color, align = 'center', ls = 0 }) { ctx.font = font; ctx.fillStyle = color; ctx.textAlign = align; spaced(ctx, ls); ctx.fillText(s, x, y); spaced(ctx, 0); }
const fmtDate = (d, o = { weekday: 'short', day: 'numeric', month: 'short' }) => { if (!d) return ''; const x = new Date(`${String(d).slice(0, 10)}T12:00:00`); return Number.isNaN(x.getTime()) ? String(d) : x.toLocaleDateString('en-GB', o); };
const hhmm = (t) => { if (!t) return ''; const [h, m] = String(t).split(':').map(Number); if (Number.isNaN(h)) return String(t); const ap = h >= 12 ? 'PM' : 'AM'; const hh = h % 12 || 12; return m ? `${hh}:${String(m).padStart(2, '0')} ${ap}` : `${hh} ${ap}`; };
const ordinal = (n) => { const s = ['th', 'st', 'nd', 'rd'], v = n % 100; return `${n}${s[(v - 20) % 10] || s[v] || s[0]}`; };
const head = (kind) => (kind === 'half_time' ? ['HALF', 'TIME'] : kind === 'matchday' ? ['MATCH', 'DAY'] : ['FULL', 'TIME']);
const scoreOf = (m) => `${m.home_score ?? 0} - ${m.away_score ?? 0}`;

/** Scorers per side, one line per player: { minutes: "47' 69'", name }. */
function scorers(goals = [], side, max = 5) {
  const by = new Map();
  for (const g of goals) { if (g.side !== side) continue; const k = String(g.player || 'Goal'); const e = by.get(k) || { name: k, minutes: [] }; if (g.minute != null) e.minutes.push(`${g.minute}'`); by.set(k, e); }
  const rows = [...by.values()].map((e) => ({ name: e.name, minutes: e.minutes.join(' ') }));
  if (rows.length > max) { const rest = rows.length - max + 1; return [...rows.slice(0, max - 1), { name: `+${rest} more`, minutes: '' }]; }
  return rows;
}

/* ---------- page structure: header, centred content, footer ---------- */
// Every design shares the same frame: header (logo, card type, competition, date) at the top, footer at the bottom,
// and the design's content block centred vertically in between, on 64px side margins.
const M = 64;                    // side margin
const TOP = 196, BOTTOM = 1172;  // content area between the header rule and the footer rule
function drawQR(ctx, value, x, y, size) {
  let q; try { q = QRCode.create(String(value), { errorCorrectionLevel: 'M' }); } catch { return false; }
  const n = q.modules.size, pad = Math.round(size * 0.07), cell = (size - pad * 2) / n;
  rr(ctx, x, y, size, size, 12); ctx.fillStyle = '#FFFFFF'; ctx.fill(); ctx.fillStyle = '#000000';
  for (let r = 0; r < n; r += 1) for (let c = 0; c < n; c += 1) if (q.modules.get(r, c)) ctx.fillRect(x + pad + c * cell, y + pad + r * cell, Math.ceil(cell), Math.ceil(cell));
  return true;
}
async function header(ctx, pal, { kicker, competition, logo, right }) {
  let x = M;
  if (logo) { ctx.save(); rr(ctx, M, 56, 88, 88, 20); ctx.clip(); ctx.fillStyle = '#FFFFFF'; ctx.fillRect(M, 56, 88, 88); contain(ctx, logo, M + 8, 64, 72, 72); ctx.restore(); x = M + 112; }
  ctx.font = `800 24px ${SANS}`; text(ctx, fit(ctx, String(kicker || '').toUpperCase(), right ? 560 : 820), x, 90, { font: `800 24px ${SANS}`, color: pal.accent, align: 'left', ls: 3 });
  ctx.font = `900 38px ${SANS}`; text(ctx, fit(ctx, competition, W - x - M), x, 136, { font: `900 38px ${SANS}`, color: pal.ink, align: 'left' });
  if (right) { ctx.font = `700 24px ${SANS}`; text(ctx, fit(ctx, right, 300), W - M, 90, { font: `700 24px ${SANS}`, color: pal.sub, align: 'right' }); }
  ctx.strokeStyle = pal.line; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(M, 172); ctx.lineTo(W - M, 172); ctx.stroke();
}
/** Footer: sponsor (or skor.africa) on the left; "Follow the games on SKOR Africa" and the QR code on the right. */
async function footer(ctx, pal, { sponsor, qr, story }) {
  const y = FH - 70;
  ctx.strokeStyle = pal.line; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(M, y - 46); ctx.lineTo(W - M, y - 46); ctx.stroke();
  const logo = sponsor?.logo ? await loadImage(sponsor.logo, 3000) : null;
  let x = M;
  if (logo) { const h = 52, w = Math.min(160, (logo.width / logo.height) * h); rr(ctx, M, y - 34, w + 16, h + 8, 10); ctx.fillStyle = '#FFFFFF'; ctx.fill(); ctx.drawImage(logo, M + 8, y - 30, w, h); x = M + w + 32; }
  if (sponsor?.name) {
    text(ctx, 'PRESENTED BY', x, y - 12, { font: `800 18px ${SANS}`, color: pal.sub, align: 'left' });
    ctx.font = `900 26px ${SANS}`; text(ctx, fit(ctx, sponsor.name, 380 - (x - M)), x, y + 18, { font: `900 26px ${SANS}`, color: pal.ink, align: 'left' });
  } else if (!logo) text(ctx, 'skor.africa', M, y + 8, { font: `700 26px ${SANS}`, color: pal.sub, align: 'left' });
  let right = W - M;
  if (qr && drawQR(ctx, qr, W - M - 92, y - 38, 92)) right = W - M - 92 - 20;
  text(ctx, 'Follow the games on', right, y - 12, { font: `500 22px ${SANS}`, color: pal.sub, align: 'right' });
  text(ctx, 'SKOR Africa', right, y + 26, { font: `900 38px ${SANS}`, color: pal.ink, align: 'right' });
  if (story) {
    ctx.font = `500 34px ${SANS}`; const a = ctx.measureText('Follow the games on ').width; ctx.font = `900 34px ${SANS}`; const b = ctx.measureText('SKOR Africa').width; const sx = W / 2 - (a + b) / 2;
    text(ctx, 'Follow the games on ', sx, FH + 150, { font: `500 34px ${SANS}`, color: pal.ink, align: 'left' }); text(ctx, 'SKOR Africa', sx + a, FH + 150, { font: `900 34px ${SANS}`, color: pal.accent, align: 'left' });
    text(ctx, 'Live scores · player stats · tables', W / 2, FH + 196, { font: `600 26px ${SANS}`, color: pal.sub });
  }
}

/* ---------- backgrounds (full canvas, behind everything) ---------- */
function solid(ctx, w, h, pal) { const g = ctx.createLinearGradient(0, 0, 0, h); g.addColorStop(0, pal.dark ? pal.bg2 : pal.bg); g.addColorStop(1, pal.dark ? pal.bg : pal.bg2); ctx.fillStyle = g; ctx.fillRect(0, 0, w, h); }
function blob(ctx, x, y, r, color, a) { const g = ctx.createRadialGradient(x, y, 0, x, y, r); g.addColorStop(0, alpha(color, a)); g.addColorStop(1, alpha(color, 0)); ctx.fillStyle = g; ctx.fillRect(x - r, y - r, r * 2, r * 2); }
function vignette(ctx, w, h, pal) { const v = ctx.createRadialGradient(w / 2, h / 2, h * 0.3, w / 2, h / 2, h * 0.85); v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, pal.dark ? 'rgba(0,0,0,.5)' : 'rgba(0,0,0,.05)'); ctx.fillStyle = v; ctx.fillRect(0, 0, w, h); }
/** Competition cover photo darkened (or lightened), or a calm gradient when there is none. */
function cover_bg(ctx, w, h, pal, banner, strength = 0.8) {
  solid(ctx, w, h, pal);
  if (banner) {
    ctx.save(); if ('filter' in ctx) ctx.filter = 'blur(8px)'; cover(ctx, banner, -20, -20, w + 40, h + 40); ctx.restore();
    ctx.fillStyle = pal.dark ? alpha(mix(pal.accent, '#000000', 0.85), strength) : `rgba(255,255,255,${strength})`; ctx.fillRect(0, 0, w, h);
  } else blob(ctx, w / 2, h * 0.42, 760, pal.accent, pal.dark ? 0.14 : 0.1);
  vignette(ctx, w, h, pal);
}

/* ---------- shared pieces ---------- */
const SIDE = { home: 0, away: 1 };
function names(ctx, pal, m, y, xs, size = 26, max = 300) {
  [m.home, m.away].forEach((n, i) => { ctx.font = `800 ${size}px ${SANS}`; text(ctx, fit(ctx, String(n).toUpperCase(), max), xs[i], y, { font: `800 ${size}px ${SANS}`, color: pal.ink }); });
}
/** Scorers in two columns: home right-aligned left of centre, away left-aligned right of centre (or under each crest). */
function scorerColumns(ctx, pal, goals, y, { lh = 42, size = 26, max = 4, xs = [W / 2 - 30, W / 2 + 30], aligns = ['right', 'left'] } = {}) {
  let rows = 0;
  ['home', 'away'].forEach((side) => scorers(goals, side, max).forEach((r, i) => {
    const s = `${aligns[SIDE[side]] === 'right' ? `${r.name}  ${r.minutes}` : `${r.minutes}  ${r.name}`}`.trim();
    ctx.font = `600 ${size}px ${SANS}`; text(ctx, fit(ctx, s, 400), xs[SIDE[side]], y + i * lh, { font: `600 ${size}px ${SANS}`, color: pal.sub, align: aligns[SIDE[side]] }); rows = Math.max(rows, i + 1);
  }));
  return rows * lh;
}
const scorerRows = (m, max = 4) => Math.max(scorers(m.goals, 'home', max).length, scorers(m.goals, 'away', max).length);
function tag(ctx, pal, s, y, color) { if (!s) return; ctx.font = `700 22px ${SANS}`; text(ctx, fit(ctx, s.toUpperCase(), 820), W / 2, y, { font: `700 22px ${SANS}`, color: color || pal.sub, ls: 4 }); }
function pens(m) { return m.home_pens != null && m.away_pens != null && m.home_score === m.away_score ? `Penalties ${m.home_pens} - ${m.away_pens}` : ''; }

/*
 * Designs. Each has bg (full canvas, optional), h (content height) and draw (content, y = 0 at the top of the block).
 */
const D = {};

D.score_bar = {
  bg: (ctx, e) => solid(ctx, W, e.H, e.pal),
  h: (e) => 470 + (pens(e.m) ? 44 : 0) + scorerRows(e.m) * 42 + (e.tagline ? 70 : 0),
  draw: (ctx, e) => {
    const { pal, m, img } = e;
    const hs = sized(ctx, head(e.kind).join(' '), 900, 170, HEAD); text(ctx, hs, W / 2, 140, { font: ctx.font, color: pal.ink, ls: 3 });
    rr(ctx, M + 16, 196, W - 2 * M - 32, 168, 32); ctx.fillStyle = pal.accent; ctx.fill();
    crest(ctx, img.home, m.home, 190, 280, 62, pal); crest(ctx, img.away, m.away, W - 190, 280, 62, pal);
    rr(ctx, 340, 172, 400, 216, 22); ctx.fillStyle = pal.panel; ctx.fill();
    const sc = sized(ctx, scoreOf(m), 360, 190, HEAD); text(ctx, sc, W / 2, 348, { font: ctx.font, color: pal.panelInk });
    names(ctx, pal, m, 420, [190, W - 190], 24, 250);
    let y = 470; const p = pens(m); if (p) { text(ctx, p, W / 2, y, { font: `800 26px ${SANS}`, color: pal.accent }); y += 44; }
    y += scorerColumns(ctx, pal, m.goals, y, { xs: [190 - 110, W - 190 + 110], aligns: ['left', 'right'] });
    tag(ctx, pal, e.tagline, y + 40, pal.accent);
  },
};

D.glow_glass = {
  bg: (ctx, e) => { const { pal } = e; ctx.fillStyle = pal.dark ? pal.base : '#EEF0EA'; ctx.fillRect(0, 0, W, e.H);
    blob(ctx, 60, e.H * 0.3, 420, pal.accent, pal.dark ? 0.45 : 0.35); blob(ctx, W - 40, e.H * 0.18, 340, pal.accent, pal.dark ? 0.35 : 0.28); blob(ctx, W - 100, e.H * 0.82, 440, pal.accent, pal.dark ? 0.4 : 0.32); },
  h: (e) => 560 + scorerRows(e.m) * 42 + (e.tagline ? 60 : 0),
  draw: (ctx, e) => {
    const { pal, m, img } = e; const h = D.glow_glass.h(e);
    rr(ctx, M + 16, 0, W - 2 * M - 32, h, 40); ctx.fillStyle = pal.dark ? 'rgba(10,10,12,.55)' : 'rgba(255,255,255,.65)'; ctx.fill(); ctx.strokeStyle = pal.line; ctx.lineWidth = 2; ctx.stroke();
    text(ctx, String(m.home_score ?? 0), 260, 190, { font: `130px ${HEAD}`, color: pal.ink }); text(ctx, String(m.away_score ?? 0), W - 260, 190, { font: `130px ${HEAD}`, color: pal.ink });
    crest(ctx, img.home, m.home, 420, 142, 54, pal); crest(ctx, img.away, m.away, W - 420, 142, 54, pal);
    ctx.strokeStyle = pal.line; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(W / 2, 92); ctx.lineTo(W / 2, 192); ctx.stroke();
    names(ctx, pal, m, 250, [420, W - 420], 20, 220);
    const hs = sized(ctx, head(e.kind).join(' '), 820, 200, HEAD); text(ctx, hs, W / 2, 470, { font: ctx.font, color: pal.ink });
    const used = scorerColumns(ctx, pal, m.goals, 540);
    if (e.tagline) { ctx.font = `italic 500 26px ${SANS}`; text(ctx, fit(ctx, `“${e.tagline}”`, 760), W / 2, 540 + used + 40, { font: `italic 500 26px ${SANS}`, color: pal.sub }); }
  },
};

D.clean = {
  bg: (ctx, e) => { const { pal } = e; ctx.fillStyle = pal.dark ? pal.bg : '#FAFAF8'; ctx.fillRect(0, 0, W, e.H);
    const g = ctx.createLinearGradient(0, e.H * 0.6, 0, e.H); g.addColorStop(0, alpha(pal.accent, 0)); g.addColorStop(1, alpha(pal.accent, pal.dark ? 0.3 : 0.4)); ctx.fillStyle = g; ctx.fillRect(0, e.H * 0.6, W, e.H * 0.4); },
  h: (e) => 560 + scorerRows(e.m, 3) * 38 + (e.tagline ? 60 : 0),
  draw: (ctx, e) => {
    const { pal, m, img } = e; const strong = pal.dark ? pal.ink : pal.deep;
    ctx.font = `700 26px ${SANS}`; text(ctx, fit(ctx, `${m.home}  vs  ${m.away}`.toUpperCase(), 900), W / 2, 30, { font: `700 26px ${SANS}`, color: strong, ls: 6 });
    const [w1, w2] = head(e.kind); ctx.font = `180px ${HEAD}`; const a = ctx.measureText(`${w1} `).width, b = ctx.measureText(w2).width; const x0 = W / 2 - (a + b) / 2;
    text(ctx, `${w1} `, x0, 210, { font: `180px ${HEAD}`, color: strong, align: 'left' }); text(ctx, w2, x0 + a, 210, { font: `180px ${HEAD}`, color: pal.accent, align: 'left' });
    crest(ctx, img.home, m.home, 230, 360, 62, pal); crest(ctx, img.away, m.away, W - 230, 360, 62, pal);
    ctx.font = `220px ${HEAD}`; const hs = String(m.home_score ?? 0), as = String(m.away_score ?? 0); const hw = ctx.measureText(hs).width, dw = ctx.measureText(' - ').width, aw = ctx.measureText(as).width; const sx = W / 2 - (hw + dw + aw) / 2;
    text(ctx, hs, sx, 440, { font: `220px ${HEAD}`, color: strong, align: 'left' }); text(ctx, ' - ', sx + hw, 440, { font: `220px ${HEAD}`, color: strong, align: 'left' }); text(ctx, as, sx + hw + dw, 440, { font: `220px ${HEAD}`, color: pal.accent, align: 'left' });
    names(ctx, pal, m, 470, [230, W - 230], 22, 260);
    const used = scorerColumns(ctx, pal, m.goals, 530, { lh: 38, size: 24, max: 3, xs: [230, W - 230], aligns: ['center', 'center'] });
    tag(ctx, pal, e.tagline, 530 + used + 30, strong);
  },
};

D.bold = {
  bg: (ctx, e) => { const { pal } = e; ctx.fillStyle = pal.dark ? pal.bg : '#FFFFFF'; ctx.fillRect(0, 0, W, e.H); blob(ctx, W / 2, e.H * 0.5, 700, pal.accent, pal.dark ? 0.08 : 0.06); },
  h: (e) => 560 + scorerRows(e.m, 4) * 38 + (e.tagline ? 60 : 0),
  draw: (ctx, e) => {
    const { pal, m, img } = e; const strong = pal.dark ? pal.ink : pal.deep;
    const block = pal.dark ? pal.accent : pal.deep, blockInk = pal.dark ? pal.accentInk : '#FFFFFF';
    const [w1, w2] = head(e.kind);
    ctx.save(); ctx.transform(1, 0, -0.12, 1, 20, 0); text(ctx, `${w1} ${w2}`, W / 2, 150, { font: `170px ${HEAD}`, color: strong }); ctx.restore();
    ctx.fillStyle = block; ctx.fillRect(M + 16, 230, W - 2 * M - 32, 180); ctx.fillRect(330, 196, 420, 248);
    crest(ctx, img.home, m.home, 200, 320, 64, pal); crest(ctx, img.away, m.away, W - 200, 320, 64, pal);
    const sc = sized(ctx, scoreOf(m).replace(/ /g, ''), 360, 200, HEAD); text(ctx, sc, W / 2, 392, { font: ctx.font, color: blockInk });
    names(ctx, pal, m, 490, [200, W - 200], 24, 280);
    const used = scorerColumns(ctx, pal, m.goals, 540, { lh: 38, size: 24, xs: [200, W - 200], aligns: ['center', 'center'] });
    tag(ctx, pal, e.tagline, 540 + used + 30, strong);
  },
};

D.light_beams = {
  bg: (ctx, e) => { const { pal } = e; ctx.fillStyle = pal.dark ? pal.base : '#F3F3F1'; ctx.fillRect(0, 0, W, e.H);
    const tone = pal.dark ? '#FFFFFF' : '#000000';
    const beam = (x, w, a) => { const g = ctx.createLinearGradient(0, 0, 0, e.H); g.addColorStop(0, alpha(tone, 0)); g.addColorStop(0.5, alpha(tone, a)); g.addColorStop(1, alpha(tone, 0)); ctx.fillStyle = g; ctx.fillRect(x, 0, w, e.H); };
    for (let i = 0; i < 6; i += 1) { const a = (pal.dark ? 0.22 : 0.1) * (1 - i / 7); beam(i * 18, 8, a); beam(W - i * 18 - 8, 8, a); } },
  h: (e) => 560 + scorerRows(e.m) * 38 + (e.tagline ? 60 : 0),
  draw: (ctx, e) => {
    const { pal, m, img } = e;
    const hs = sized(ctx, `${head(e.kind)[0]} - ${head(e.kind)[1]}`, 860, 96, SANS, '900'); text(ctx, hs, W / 2, 90, { font: ctx.font, color: pal.ink, ls: 3 });
    crest(ctx, img.home, m.home, 380, 230, 70, pal); crest(ctx, img.away, m.away, W - 380, 230, 70, pal);
    text(ctx, 'VS', W / 2, 246, { font: `300 44px ${SANS}`, color: pal.sub });
    names(ctx, pal, m, 345, [380, W - 380], 22, 260);
    text(ctx, scoreOf(m), W / 2, 520, { font: `900 150px ${SANS}`, color: pal.ink });
    const used = scorerColumns(ctx, pal, m.goals, 580, { lh: 38, size: 24 });
    tag(ctx, pal, e.tagline, 580 + used + 30, pal.accent);
  },
};

/** Editorial: framed panel over the competition cover. Full time, half time and match day. */
D.editorial = {
  bg: (ctx, e) => cover_bg(ctx, W, e.H, e.pal, e.img.banner, e.pal.dark ? 0.8 : 0.84),
  h: () => 760,
  draw: (ctx, e) => {
    const { pal, m, img, kind } = e;
    ctx.fillStyle = pal.dark ? alpha(mix(pal.bg2, '#000000', 0.25), 0.9) : 'rgba(255,255,255,.95)'; ctx.fillRect(110, 0, W - 220, 760); ctx.strokeStyle = alpha(pal.accent, 0.4); ctx.lineWidth = 2; ctx.strokeRect(110, 0, W - 220, 760);
    const hs = sized(ctx, head(kind).join(' '), 700, 120, HEAD); text(ctx, hs, W / 2, 140, { font: ctx.font, color: pal.ink });
    const ug = ctx.createLinearGradient(380, 0, 700, 0); ug.addColorStop(0, alpha(pal.accent, 0)); ug.addColorStop(0.5, pal.accent); ug.addColorStop(1, alpha(pal.accent, 0)); ctx.fillStyle = ug; ctx.fillRect(380, 162, 320, 4);
    crest(ctx, img.home, m.home, 310, 290, 74, pal); crest(ctx, img.away, m.away, W - 310, 290, 74, pal);
    if (kind === 'matchday') text(ctx, 'VS', W / 2, 318, { font: `84px ${HEAD}`, color: pal.accent });
    else { const sc = sized(ctx, scoreOf(m), 240, 120, HEAD); text(ctx, sc, W / 2, 330, { font: ctx.font, color: pal.ink }); }
    names(ctx, pal, m, 410, [310, W - 310], 24, 250);
    const bar = m.round || (kind === 'matchday' ? fmtDate(m.date, { weekday: 'long', day: 'numeric', month: 'long' }) : head(kind).join(' '));
    ctx.fillStyle = alpha(pal.accent, 0.08); ctx.fillRect(190, 460, W - 380, 80); ctx.strokeStyle = alpha(pal.accent, 0.5); ctx.lineWidth = 2; ctx.strokeRect(190, 460, W - 380, 80);
    ctx.font = `800 36px ${SANS}`; text(ctx, fit(ctx, String(bar).toUpperCase(), 660), W / 2, 513, { font: `800 36px ${SANS}`, color: pal.ink });
    const l1 = m.venue || '', l2 = kind === 'matchday' ? [fmtDate(m.date, { weekday: 'long', day: 'numeric', month: 'long' }), hhmm(m.time)].filter(Boolean).join(' · ') : scorersLine(m.goals);
    if (l1) { ctx.font = `600 28px ${SANS}`; text(ctx, fit(ctx, l1, 740), W / 2, 600, { font: `600 28px ${SANS}`, color: pal.ink }); }
    if (l2) { ctx.font = `500 24px ${SANS}`; text(ctx, fit(ctx, l2, 760), W / 2, 642, { font: `500 24px ${SANS}`, color: pal.sub }); }
    tag(ctx, pal, e.tagline, 712, pal.accent);
  },
};
function scorersLine(goals = []) { const h = scorers(goals, 'home', 3).map((r) => `${r.name} ${r.minutes}`.trim()), a = scorers(goals, 'away', 3).map((r) => `${r.name} ${r.minutes}`.trim()); return [h.join(', '), a.join(', ')].filter(Boolean).join('  |  '); }

/* ---------- match day ---------- */
function pin(ctx, x, y, color) { ctx.fillStyle = color; ctx.beginPath(); ctx.arc(x, y - 6, 12, Math.PI, 0); ctx.lineTo(x, y + 16); ctx.closePath(); ctx.fill(); ctx.fillStyle = '#FFFFFF'; ctx.beginPath(); ctx.arc(x, y - 6, 4.5, 0, Math.PI * 2); ctx.fill(); }
function clock(ctx, x, y, color) { ctx.strokeStyle = color; ctx.lineWidth = 4; ctx.beginPath(); ctx.arc(x, y, 16, 0, Math.PI * 2); ctx.stroke(); ctx.beginPath(); ctx.moveTo(x, y - 9); ctx.lineTo(x, y); ctx.lineTo(x + 7, y + 5); ctx.stroke(); }

D.banner = {
  bg: (ctx, e) => cover_bg(ctx, W, e.H, e.pal, e.img.banner, e.pal.dark ? 0.72 : 0.8),
  h: () => 860,
  draw: (ctx, e) => {
    const { pal, m, img } = e;
    const band = pal.dark ? mix(pal.accent, '#000000', ['skor', 'grey_lime', 'pitch', 'midnight', 'lime_aqua'].includes(pal.key) ? 0.62 : 0.4) : mix(pal.accent, '#FFFFFF', 0.12); const bandInk = onColor(band);
    ctx.fillStyle = alpha(band, 0.94); ctx.fillRect(320, 0, W - 640, 520);
    text(ctx, 'MATCH', W / 2, 200, { font: `170px ${HEAD}`, color: bandInk }); text(ctx, 'DAY', W / 2, 360, { font: `170px ${HEAD}`, color: bandInk });
    const d = m.date ? new Date(`${String(m.date).slice(0, 10)}T12:00:00`) : null;
    if (d && !Number.isNaN(d.getTime())) {
      text(ctx, d.toLocaleDateString('en-GB', { weekday: 'long' }).toUpperCase(), 190, 200, { font: `700 26px ${SANS}`, color: pal.sub, ls: 3 });
      text(ctx, ordinal(d.getDate()).toUpperCase(), 190, 270, { font: `90px ${HEAD}`, color: pal.ink });
      text(ctx, d.toLocaleDateString('en-GB', { month: 'long' }).toUpperCase(), W - 190, 200, { font: `700 26px ${SANS}`, color: pal.sub, ls: 3 });
      text(ctx, String(d.getFullYear()), W - 190, 270, { font: `90px ${HEAD}`, color: pal.ink });
    }
    crest(ctx, img.home, m.home, 250, 540, 118, pal, { ring: { color: band, width: 8 } }); crest(ctx, img.away, m.away, W - 250, 540, 118, pal, { ring: { color: band, width: 8 } });
    const hx = W / 2, hy = 548, r = 58; poly(ctx, [0, 1, 2, 3, 4, 5].map((i) => [hx + r * Math.cos((Math.PI / 3) * i + Math.PI / 6), hy + r * Math.sin((Math.PI / 3) * i + Math.PI / 6)])); ctx.fillStyle = pal.accent; ctx.fill();
    text(ctx, 'VS', hx, hy + 24, { font: `68px ${HEAD}`, color: pal.accentInk });
    names(ctx, pal, m, 712, [250, W - 250], 26, 300);
    const tl = hhmm(m.time); if (tl) text(ctx, tl.replace(' ', ''), W / 2, 790, { font: `80px ${HEAD}`, color: pal.ink });
    if (m.venue) { ctx.font = `500 30px ${SANS}`; const v = fit(ctx, m.venue, 720); const vw = ctx.measureText(v).width; pin(ctx, W / 2 - vw / 2 - 22, 838, pal.accent); text(ctx, v, W / 2 + 8, 848, { font: `500 30px ${SANS}`, color: pal.ink }); }
  },
};

D.panels = {
  bg: (ctx, e) => cover_bg(ctx, W, e.H, e.pal, e.img.banner, e.pal.dark ? 0.7 : 0.78),
  h: (e) => 780 + (e.tagline ? 50 : 0),
  draw: (ctx, e) => {
    const { pal, m, img } = e; const h = D.panels.h(e);
    ctx.fillStyle = pal.dark ? alpha(mix(pal.accent, '#0B1220', 0.84), 0.94) : alpha(mix(pal.accent, '#FFFFFF', 0.82), 0.96); ctx.fillRect(M + 16, 110, W - 2 * M - 32, h - 110);
    const hdr = pal.dark ? '#141414' : pal.deep; ctx.fillStyle = hdr; ctx.fillRect(170, 0, W - 340, 200);
    ctx.font = `800 28px ${SANS}`; text(ctx, fit(ctx, (m.round || 'Fixture').toUpperCase(), 680), W / 2, 58, { font: `800 28px ${SANS}`, color: alpha('#FFFFFF', 0.8), ls: 3 });
    text(ctx, 'MATCH DAY', W / 2, 170, { font: `120px ${HEAD}`, color: '#FFFFFF' });
    const card = (x, im, n) => { ctx.fillStyle = '#FFFFFF'; ctx.fillRect(x, 250, 300, 300); crest(ctx, im, n, x + 150, 370, 86, pal); const s = sized(ctx, String(n).toUpperCase(), 270, 32, SANS, '900', 20); text(ctx, s, x + 150, 515, { font: ctx.font, color: '#111111' }); };
    card(200, img.home, m.home); card(W - 500, img.away, m.away);
    ctx.save(); ctx.translate(W / 2, 400); ctx.rotate(Math.PI / 4); ctx.fillStyle = hdr; ctx.fillRect(-40, -40, 80, 80); ctx.restore();
    text(ctx, 'VS', W / 2, 412, { font: `italic 900 30px ${SANS}`, color: '#FFFFFF' });
    const ink = pal.dark ? '#FFFFFF' : pal.deep;
    const info = (x, icon, label, value) => { icon(ctx, x + 18, 642, ink); text(ctx, label, x + 50, 638, { font: `800 26px ${SANS}`, color: ink, align: 'left' }); ctx.font = `500 24px ${SANS}`; text(ctx, fit(ctx, value, 250), x + 50, 674, { font: `500 24px ${SANS}`, color: pal.dark ? 'rgba(255,255,255,.75)' : pal.ink, align: 'left' }); };
    info(200, pin, 'Venue', m.venue || 'TBC');
    info(W - 500, clock, 'Kick off', [fmtDate(m.date, { day: 'numeric', month: 'short' }), hhmm(m.time)].filter(Boolean).join(', ') || 'TBC');
    tag(ctx, pal, e.tagline, 760, pal.accent);
  },
};

D.spotlight = {
  bg: (ctx, e) => { const { pal } = e; const g = ctx.createLinearGradient(0, 0, W, e.H); g.addColorStop(0, pal.dark ? pal.base : '#F4F5F8'); g.addColorStop(1, pal.dark ? mix(pal.accent, '#000000', 0.6) : mix(pal.accent, '#FFFFFF', 0.7)); ctx.fillStyle = g; ctx.fillRect(0, 0, W, e.H);
    if (e.img.banner) { ctx.save(); ctx.globalAlpha = pal.dark ? 0.18 : 0.12; cover(ctx, e.img.banner, 0, 0, W, e.H); ctx.restore(); }
    blob(ctx, W * 0.8, e.H * 0.5, 620, pal.accent, pal.dark ? 0.4 : 0.28); },
  h: (e) => 690 + (e.tagline ? 60 : 0),
  draw: (ctx, e) => {
    const { pal, m, img } = e;
    ctx.font = `900 110px ${SANS}`; const a = ctx.measureText('Next ').width, b = ctx.measureText('Up').width, x0 = W / 2 - (a + b) / 2;
    text(ctx, 'Next ', x0, 100, { font: `900 110px ${SANS}`, color: pal.ink, align: 'left' }); text(ctx, 'Up', x0 + a, 100, { font: `900 110px ${SANS}`, color: pal.accent, align: 'left' });
    crest(ctx, img.home, m.home, 380, 320, 124, pal); crest(ctx, img.away, m.away, W - 380, 320, 124, pal);
    ctx.font = `700 38px ${SANS}`; const hn = fit(ctx, m.home, 400), an = fit(ctx, m.away, 400); const hw = ctx.measureText(`${hn}  `).width, vw = ctx.measureText('VS  ').width, aw = ctx.measureText(an).width; const lx = W / 2 - (hw + vw + aw) / 2;
    text(ctx, `${hn}  `, lx, 540, { font: `700 38px ${SANS}`, color: pal.ink, align: 'left' }); text(ctx, 'VS  ', lx + hw, 540, { font: `700 38px ${SANS}`, color: pal.accent, align: 'left' }); text(ctx, an, lx + hw + vw, 540, { font: `700 38px ${SANS}`, color: pal.ink, align: 'left' });
    if (m.venue) { ctx.font = `500 32px ${SANS}`; text(ctx, fit(ctx, m.venue, 900), W / 2, 600, { font: `500 32px ${SANS}`, color: pal.ink }); }
    const dl = fmtDate(m.date, { weekday: 'short', day: 'numeric', month: 'short' }), tl = hhmm(m.time);
    ctx.font = `600 32px ${SANS}`; const dw = ctx.measureText(dl && tl ? `${dl}  |  ` : dl).width, tw = ctx.measureText(tl).width; const dx = W / 2 - (dw + tw) / 2;
    if (dl) text(ctx, dl && tl ? `${dl}  |  ` : dl, dx, 660, { font: `600 32px ${SANS}`, color: pal.ink, align: 'left' }); if (tl) text(ctx, tl, dx + dw, 660, { font: `600 32px ${SANS}`, color: pal.accent, align: 'left' });
    tag(ctx, pal, e.tagline, 740, pal.sub);
  },
};

/* ---------- today's results (also fixtures in Part 2) ---------- */
const rowsOf = (e) => Math.max(1, Math.min(8, (e.data.results || []).length));
D.results_board = {
  bg: (ctx, e) => { const { pal } = e; ctx.fillStyle = pal.dark ? pal.base : '#F2F3EF'; ctx.fillRect(0, 0, W, e.H); blob(ctx, W / 2, e.H * 0.35, 760, pal.accent, pal.dark ? 0.22 : 0.14); },
  rh: (e) => Math.min(92, 760 / rowsOf(e)),
  h: (e) => 200 + rowsOf(e) * D.results_board.rh(e) + (e.tagline ? 70 : 0),
  draw: (ctx, e) => {
    const { pal } = e; const rows = (e.data.results || []).slice(0, 8); const rh = D.results_board.rh(e);
    const title = e.data.round ? String(e.data.round).toUpperCase() : fmtDate(e.data.date, { weekday: 'long', day: 'numeric', month: 'long' }).toUpperCase();
    const ts = sized(ctx, title || 'MATCHDAY', 900, 80, HEAD); text(ctx, ts, W / 2, 70, { font: ctx.font, color: pal.ink });
    ctx.fillStyle = pal.accent; ctx.fillRect(M + 26, 100, W - 2 * M - 52, 100);
    text(ctx, e.data.fixtures ? 'FIXTURES' : "TODAY'S RESULTS", W / 2, 180, { font: `86px ${HEAD}`, color: pal.accentInk });
    rows.forEach((r, i) => {
      const y = 200 + i * rh, mid = y + rh / 2;
      ctx.fillStyle = pal.dark ? (i % 2 ? 'rgba(255,255,255,.04)' : 'rgba(255,255,255,.07)') : (i % 2 ? '#FFFFFF' : '#F8F9F6'); ctx.fillRect(M + 26, y, W - 2 * M - 52, rh);
      ctx.fillStyle = pal.line; ctx.fillRect(M + 26, y + rh - 1, W - 2 * M - 52, 1);
      const fs = Math.round(Math.min(28, rh * 0.32));
      ctx.font = `800 ${fs}px ${SANS}`; text(ctx, fit(ctx, String(r.home).toUpperCase(), 250), M + 56, mid + fs * 0.36, { font: `800 ${fs}px ${SANS}`, color: pal.ink, align: 'left' });
      ctx.font = `800 ${fs}px ${SANS}`; text(ctx, fit(ctx, String(r.away).toUpperCase(), 250), W - M - 56, mid + fs * 0.36, { font: `800 ${fs}px ${SANS}`, color: pal.ink, align: 'right' });
      const cr = Math.min(28, rh * 0.3); crest(ctx, e.logos[r.home_logo], r.home, 430, mid, cr, pal); crest(ctx, e.logos[r.away_logo], r.away, W - 430, mid, cr, pal);
      const ss = Math.round(Math.min(58, rh * 0.62));
      const val = e.data.fixtures ? (hhmm(r.time).replace(' ', '') || 'TBC') : `${r.home_score ?? 0} - ${r.away_score ?? 0}`;
      text(ctx, val, W / 2, mid + ss * 0.36, { font: `${e.data.fixtures ? Math.round(ss * 0.75) : ss}px ${HEAD}`, color: pal.ink });
      if (!e.data.fixtures && r.home_pens != null && r.away_pens != null && r.home_score === r.away_score) text(ctx, `pens ${r.home_pens}-${r.away_pens}`, W / 2, y + rh - 6, { font: `700 ${Math.round(fs * 0.55)}px ${SANS}`, color: pal.sub });
    });
    tag(ctx, pal, e.tagline, 200 + rows.length * rh + 50);
  },
};

D.ribbon_rows = {
  bg: (ctx, e) => { const { pal } = e; ctx.fillStyle = pal.key === 'comp_dark' ? mix(pal.accent, '#03061A', 0.62) : pal.dark ? pal.bg : mix(pal.accent, '#FFFFFF', 0.85); ctx.fillRect(0, 0, W, e.H); vignette(ctx, W, e.H, pal); },
  rh: (e) => Math.min(94, 760 / rowsOf(e)),
  h: (e) => 170 + rowsOf(e) * D.ribbon_rows.rh(e) + (e.tagline ? 70 : 0),
  draw: (ctx, e) => {
    const { pal } = e; const rows = (e.data.results || []).slice(0, 8); const rh = D.ribbon_rows.rh(e); const bh = Math.min(66, rh * 0.72);
    text(ctx, e.data.fixtures ? 'FIXTURES' : 'RESULTS', W / 2, 130, { font: `150px ${HEAD}`, color: pal.title });
    const box = pal.box, boxInk = pal.boxInk;
    rows.forEach((r, i) => {
      const top = 170 + i * rh + (rh - bh) / 2, mid = top + bh / 2, k = 14, L = M + 40, R = W - M - 40;
      poly(ctx, [[L + 50 + k, top], [R - 50, top], [R - 50 - k, top + bh], [L + 50, top + bh]]); ctx.fillStyle = pal.panel; ctx.fill();
      ctx.fillStyle = pal.accent; poly(ctx, [[L + k, top - 5], [L + 92, top - 5], [L + 92 - k, top + bh + 5], [L, top + bh + 5]]); ctx.fill(); poly(ctx, [[R - 92 + k, top - 5], [R, top - 5], [R - k, top + bh + 5], [R - 92, top + bh + 5]]); ctx.fill();
      const cr = bh * 0.38; crest(ctx, e.logos[r.home_logo], r.home, L + 46, mid, cr, pal); crest(ctx, e.logos[r.away_logo], r.away, R - 46, mid, cr, pal);
      ctx.fillStyle = box; ctx.fillRect(W / 2 - 62, top + 4, 124, bh - 8);
      const fs = Math.round(Math.min(26, bh * 0.4));
      ctx.font = `800 ${fs}px ${SANS}`; text(ctx, fit(ctx, String(r.home).toUpperCase(), 240), W / 2 - 80, mid + fs * 0.36, { font: `800 ${fs}px ${SANS}`, color: pal.panelInk, align: 'right' });
      ctx.font = `800 ${fs}px ${SANS}`; text(ctx, fit(ctx, String(r.away).toUpperCase(), 240), W / 2 + 80, mid + fs * 0.36, { font: `800 ${fs}px ${SANS}`, color: pal.panelInk, align: 'left' });
      const val = e.data.fixtures ? (hhmm(r.time).replace(' ', '') || 'TBC') : `${r.home_score ?? 0}-${r.away_score ?? 0}`;
      const ss = Math.round(bh * (e.data.fixtures ? 0.5 : 0.7)); text(ctx, val, W / 2, mid + ss * 0.36, { font: `${ss}px ${HEAD}`, color: boxInk });
    });
    tag(ctx, pal, e.tagline, 170 + rows.length * rh + 50);
  },
};

/* ---------- Part 2: lineups, squads, fixtures list, team schedule, tables ---------- */
const SERIF = 'Georgia, "Times New Roman", serif';
/** Free-text positions to four groups. "Mid" is checked before "back" so "Defensive midfielder" is a midfielder. */
export function positionGroup(p = {}) {
  const s = String(p.position || '').toLowerCase();
  if (p.gk || /goal|keeper|\bgk\b/.test(s)) return 'GK';
  if (/mid|\bcm\b|\bdm\b|\bam\b|\bcdm\b|\bcam\b/.test(s)) return 'MID';
  if (/back|def|\bcb\b|\blb\b|\brb\b|\bdf\b|\bwb\b|centre half|center half|sweeper/.test(s)) return 'DEF';
  if (/forw|strik|wing|\bcf\b|\bst\b|\bfw\b|\bss\b|attack|outside|\blw\b|\brw\b/.test(s)) return 'FWD';
  return 'OTH';
}
/** Small round 'C' badge drawn just after a captain's name. */
function capBadge(ctx, x, y, size, fill, ink) { const r = Math.round(size * 0.5); ctx.beginPath(); ctx.arc(x + r, y - size * 0.36, r, 0, Math.PI * 2); ctx.fillStyle = fill; ctx.fill(); text(ctx, 'C', x + r, y - size * 0.36 + r * 0.42, { font: `900 ${Math.round(r * 1.25)}px ${SANS}`, color: ink }); return r * 2; }
const GROUP_LABEL = { GK: 'Goalkeepers', DEF: 'Defenders', MID: 'Midfielders', FWD: 'Attackers', OTH: 'Players' };
const surname = (n) => { const w = String(n || '').trim().split(/\s+/); return (w.length > 1 ? w[w.length - 1] : w[0] || '').toUpperCase(); };
const shortName = (n) => { const w = String(n || '').trim().split(/\s+/); return w.length > 1 ? `${w[0][0]}. ${w.slice(1).join(' ')}` : w[0] || ''; };
/** Starters and bench. When nobody is marked as starting, the whole list is treated as the squad. */
function splitLineup(players = []) { const st = players.filter((p) => p.starting); return st.length ? { starters: st, bench: players.filter((p) => !p.starting) } : { starters: players.slice(0, 11), bench: players.slice(11) }; }
function teamLine(ctx, pal, e, y) {
  const d = e.data; const crestR = 34;
  ctx.font = `900 40px ${SANS}`; const name = fit(ctx, String(d.team || '').toUpperCase(), 640); const w = ctx.measureText(name).width; const x0 = W / 2 - (w + crestR * 2 + 18) / 2;
  crest(ctx, e.logos[d.team_logo], d.team, x0 + crestR, y - 14, crestR, pal);
  text(ctx, name, x0 + crestR * 2 + 18, y, { font: `900 40px ${SANS}`, color: pal.ink, align: 'left' });
  const sub = [d.opponent ? `vs ${d.opponent}` : '', fmtDate(d.date), hhmm(d.time)].filter(Boolean).join('  ·  ');
  if (sub) { ctx.font = `600 24px ${SANS}`; text(ctx, fit(ctx, sub, 900), W / 2, y + 44, { font: `600 24px ${SANS}`, color: pal.sub }); }
}

/** Lineup on a pitch: goalkeeper at the bottom, then defenders, midfielders and attackers. Bench underneath. */
D.pitch = {
  bg: (ctx, e) => solid(ctx, W, e.H, e.pal),
  h: (e) => { const { bench } = splitLineup(e.data.players); return 760 + (bench.length ? 50 + Math.ceil(Math.min(bench.length, 12) / 3) * 32 : 0); },
  draw: (ctx, e) => {
    const { pal } = e; const { starters, bench } = splitLineup(e.data.players);
    teamLine(ctx, pal, e, 40);
    const px = M + 16, py = 120, pw = W - 2 * (M + 16), ph = 620;
    rr(ctx, px, py, pw, ph, 24); ctx.fillStyle = pal.dark ? alpha(pal.accent, 0.07) : alpha(pal.accent, 0.08); ctx.fill(); ctx.strokeStyle = pal.line; ctx.lineWidth = 3; ctx.stroke();
    ctx.beginPath(); ctx.moveTo(px, py + ph / 2); ctx.lineTo(px + pw, py + ph / 2); ctx.stroke();
    ctx.beginPath(); ctx.arc(W / 2, py + ph / 2, 70, 0, Math.PI * 2); ctx.stroke();
    ctx.strokeRect(W / 2 - 170, py + ph - 110, 340, 110); ctx.strokeRect(W / 2 - 170, py, 340, 110);
    const rows = ['FWD', 'MID', 'DEF', 'GK'].map((g) => starters.filter((p) => (positionGroup(p) === 'OTH' ? 'MID' : positionGroup(p)) === g)).filter((r) => r.length);
    const gap = ph / (rows.length + 0.4);
    rows.forEach((row, ri) => {
      const y = py + gap * (ri + 0.7);
      row.forEach((p, i) => {
        const x = px + (pw / (row.length + 1)) * (i + 1); const gk = positionGroup(p) === 'GK';
        ctx.beginPath(); ctx.arc(x, y, 32, 0, Math.PI * 2); ctx.fillStyle = gk ? pal.panel : pal.accent; ctx.fill();
        text(ctx, p.number != null ? String(p.number) : '–', x, y + 13, { font: `38px ${HEAD}`, color: gk ? pal.panelInk : pal.accentInk });
        if (p.captain) { ctx.beginPath(); ctx.arc(x + 26, y - 24, 13, 0, Math.PI * 2); ctx.fillStyle = pal.panel; ctx.fill(); text(ctx, 'C', x + 26, y - 18, { font: `900 16px ${SANS}`, color: pal.panelInk }); }
        ctx.font = `800 20px ${SANS}`; text(ctx, fit(ctx, shortName(p.name), Math.min(200, pw / row.length - 10)), x, y + 60, { font: `800 20px ${SANS}`, color: pal.ink });
      });
    });
    if (bench.length) {
      text(ctx, 'SUBSTITUTES', W / 2, 790, { font: `800 22px ${SANS}`, color: pal.accent, ls: 4 });
      bench.slice(0, 12).forEach((p, i) => { const col = i % 3, row = Math.floor(i / 3); ctx.font = `600 22px ${SANS}`; text(ctx, fit(ctx, `${p.number ?? '–'}  ${shortName(p.name)}`, 280), M + 40 + col * 310, 830 + row * 32, { font: `600 22px ${SANS}`, color: pal.sub, align: 'left' }); });
    }
  },
};

/** Starting XI list: elegant serif "XI", a two-tone team block and the players as number + surname. */
D.starting_xi = {
  bg: (ctx, e) => { const { pal } = e; ctx.fillStyle = pal.dark ? pal.base : pal.bg; ctx.fillRect(0, 0, W, e.H); blob(ctx, W * 0.62, e.H * 0.55, 560, pal.accent, pal.dark ? 0.38 : 0.22); },
  h: (e) => { const { starters, bench } = splitLineup(e.data.players); return 240 + Math.min(starters.length, 16) * 54 + (bench.length && !e.data.squad ? 80 : 0); },
  draw: (ctx, e) => {
    const { pal } = e; const d = e.data; const { starters, bench } = d.squad ? { starters: d.players, bench: [] } : splitLineup(d.players);
    const list = starters.slice(0, 16); const lh = 54;
    text(ctx, d.squad ? 'Squad' : 'XI', W / 2, 150, { font: `italic 170px ${SERIF}`, color: pal.ink });
    const bx = M + 30, by = 220, bw = 180, bh = Math.max(300, list.length * lh);
    ctx.fillStyle = pal.accent; ctx.fillRect(bx, by, bw, bh / 2); ctx.fillStyle = pal.dark ? pal.block : pal.deep; ctx.fillRect(bx, by + bh / 2, bw, bh / 2);
    crest(ctx, e.logos[d.team_logo], d.team, bx + bw / 2, by + bh / 4, 58, pal);
    if (d.opponent) crest(ctx, e.logos[d.opponent_logo], d.opponent, bx + bw / 2, by + (bh * 3) / 4, 52, pal);
    else { ctx.font = `800 22px ${SANS}`; text(ctx, fit(ctx, String(d.team).toUpperCase(), bw - 20), bx + bw / 2, by + (bh * 3) / 4 + 8, { font: `800 22px ${SANS}`, color: '#FFFFFF' }); }
    list.forEach((p, i) => {
      const y = by + 40 + i * lh;
      text(ctx, p.number != null ? String(p.number) : '', 420, y, { font: `italic 42px ${SERIF}`, color: pal.accent, align: 'right' });
      ctx.font = `900 40px ${SANS}`; const nm = fit(ctx, d.squad ? String(p.name).toUpperCase() : surname(p.name), W - M - 450 - (p.captain ? 56 : 0)); text(ctx, nm, 444, y, { font: `900 40px ${SANS}`, color: pal.ink, align: 'left' });
      if (p.captain) { ctx.font = `900 40px ${SANS}`; capBadge(ctx, 444 + ctx.measureText(nm).width + 14, y, 36, pal.accent, pal.accentInk); }
    });
    if (bench.length && !d.squad) { ctx.font = `600 22px ${SANS}`; const s = `SUBS: ${bench.map((p) => `${p.number ?? ''} ${surname(p.name)}`.trim()).join(' · ')}`; wrapLines(ctx, s, W - 2 * M - 40, 2).forEach((l, i) => text(ctx, l, W / 2, by + Math.max(bh, list.length * lh) + 50 + i * 30, { font: `600 22px ${SANS}`, color: pal.sub })); }
  },
};
function wrapLines(ctx, s, max, n) { const words = String(s).split(' '); const out = ['']; for (const w of words) { const t = out[out.length - 1] ? `${out[out.length - 1]} ${w}` : w; if (ctx.measureText(t).width <= max || !out[out.length - 1]) out[out.length - 1] = t; else out.push(w); } return out.slice(0, n).map((l, i) => (i === n - 1 && out.length > n ? fit(ctx, `${l}…`, max) : l)); }

/** Paper sheet: players grouped by position on a white sheet, two columns. Lineups add a Substitutes group. */
D.paper_sheet = {
  bg: (ctx, e) => { const { pal } = e; ctx.fillStyle = pal.dark ? mix(pal.accent, pal.base, 0.78) : mix(pal.accent, '#FFFFFF', 0.6); ctx.fillRect(0, 0, W, e.H); vignette(ctx, W, e.H, pal); },
  h: () => 960,
  draw: (ctx, e) => {
    const { pal } = e; const d = e.data; const ink = '#111111';
    // On white paper: a readable version of the accent (dark grey for the grey palette).
    const paper = pal.key === 'mono' ? '#1A1A1A' : !pal.dark ? pal.deep : lum(pal.accent) > 0.5 ? mix(pal.accent, '#000000', 0.45) : pal.accent; const num = paper;
    ctx.save(); ctx.shadowColor = 'rgba(0,0,0,.25)'; ctx.shadowBlur = 24; ctx.fillStyle = '#FBFBF8'; ctx.fillRect(M + 16, 50, W - 2 * (M + 16), 910); ctx.restore();
    ctx.fillStyle = pal.accent; ctx.fillRect(W / 2 - 150, 10, 300, 92);
    if (d.opponent) { crest(ctx, e.logos[d.team_logo], d.team, W / 2 - 50, 56, 36, pal); crest(ctx, e.logos[d.opponent_logo], d.opponent, W / 2 + 50, 56, 36, pal); } else crest(ctx, e.logos[d.team_logo], d.team, W / 2, 56, 38, pal);
    text(ctx, d.squad ? 'SQUAD LIST' : 'STARTING XI', W / 2, 205, { font: `110px ${HEAD}`, color: ink });
    ctx.font = `700 24px ${SANS}`; text(ctx, fit(ctx, [String(d.team || '').toUpperCase(), d.opponent ? `vs ${d.opponent}` : ''].filter(Boolean).join('  ·  '), 800), W / 2, 245, { font: `700 24px ${SANS}`, color: '#555555', ls: 2 });
    const { starters, bench } = d.squad ? { starters: d.players, bench: [] } : splitLineup(d.players);
    const groups = ['GK', 'DEF', 'MID', 'FWD', 'OTH'].map((g) => [GROUP_LABEL[g], starters.filter((p) => positionGroup(p) === g)]).filter(([, l]) => l.length);
    if (bench.length) groups.push(['Substitutes', bench]);
    // Balance groups over two columns by row count.
    // Each group: label (1.1 rows), a clear gap, then the players. Heights are in row units so long squads shrink to fit.
    const cols = [[], []], load = [0, 0]; groups.forEach((g) => { const c = load[0] <= load[1] ? 0 : 1; cols[c].push(g); load[c] += g[1].length + 2.2; });
    const avail = 935 - 285, rowsMax = Math.max(load[0], load[1]); const lh = Math.max(20, Math.min(40, avail / rowsMax)); const fs = Math.round(Math.min(26, lh * 0.64));
    cols.forEach((col, ci) => {
      let y = 285; const x = ci ? W / 2 + 20 : M + 60;
      col.forEach(([label, list]) => {
        const ph = Math.round(lh * 1.1);
        ctx.fillStyle = paper; ctx.fillRect(x, y, 230, ph);
        const ls = Math.round(Math.min(fs * 0.9, ph * 0.6)); text(ctx, label, x + 115, y + ph / 2 + ls * 0.36, { font: `800 ${ls}px ${SANS}`, color: onColor(paper) });
        y += ph + lh * 0.35 + fs * 0.8; // first name sits fully below the label
        list.forEach((p) => { text(ctx, p.number != null ? `${p.number}.` : '•', x + 44, y, { font: `900 ${fs}px ${SANS}`, color: num, align: 'right' }); ctx.font = `700 ${fs}px ${SANS}`; const nm = fit(ctx, p.name, p.captain ? 380 - fs - 10 : 380); text(ctx, nm, x + 56, y, { font: `700 ${fs}px ${SANS}`, color: ink, align: 'left' }); if (p.captain) { ctx.font = `700 ${fs}px ${SANS}`; capBadge(ctx, x + 56 + ctx.measureText(nm).width + 8, y, fs, paper, onColor(paper)); } y += lh; });
        y += lh * 0.55 - fs * 0.8 + lh * 0.2;
      });
    });
  },
};

/** Fixture list in a frame: crests either side of a divider, round tag, teams and date / time · venue. */
D.fixture_list = {
  bg: (ctx, e) => cover_bg(ctx, W, e.H, e.pal, e.img.banner, e.pal.dark ? 0.86 : 0.88),
  rh: (e) => Math.min(130, 780 / rowsOf(e)),
  h: (e) => 160 + rowsOf(e) * D.fixture_list.rh(e) + 40,
  draw: (ctx, e) => {
    const { pal } = e; const rows = (e.data.results || []).slice(0, 8); const rh = D.fixture_list.rh(e);
    text(ctx, 'FIXTURES', W / 2, 120, { font: `130px ${HEAD}`, color: pal.ink });
    rr(ctx, M + 16, 160, W - 2 * (M + 16), rows.length * rh + 40, 28); ctx.fillStyle = pal.dark ? 'rgba(255,255,255,.03)' : 'rgba(255,255,255,.7)'; ctx.fill(); ctx.strokeStyle = pal.line; ctx.lineWidth = 2; ctx.stroke();
    rows.forEach((r, i) => {
      const mid = 180 + i * rh + rh / 2, cr = Math.min(42, rh * 0.34);
      crest(ctx, e.logos[r.home_logo], r.home, 190, mid, cr, pal); crest(ctx, e.logos[r.away_logo], r.away, 330, mid, cr, pal);
      ctx.strokeStyle = pal.line; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(260, mid - cr); ctx.lineTo(260, mid + cr); ctx.stroke();
      const x = 400, fs = Math.round(Math.min(30, rh * 0.25));
      const tagT = String(r.round || fmtDate(r.date) || '').toUpperCase();
      if (tagT) { ctx.font = `800 ${Math.round(fs * 0.62)}px ${SANS}`; const tw = ctx.measureText(tagT).width + 20; rr(ctx, x, mid - fs * 1.75, tw, fs * 0.95, 6); ctx.fillStyle = pal.dark ? 'rgba(255,255,255,.12)' : alpha(pal.accent, 0.15); ctx.fill(); text(ctx, tagT, x + 10, mid - fs * 1.05, { font: `800 ${Math.round(fs * 0.62)}px ${SANS}`, color: pal.sub, align: 'left' }); }
      ctx.font = `900 ${fs}px ${SANS}`; const hn = fit(ctx, String(r.home).toUpperCase(), 250), an = fit(ctx, String(r.away).toUpperCase(), 250); const hw = ctx.measureText(`${hn} `).width, vw = ctx.measureText('VS ').width;
      text(ctx, `${hn} `, x, mid + fs * 0.35, { font: `900 ${fs}px ${SANS}`, color: pal.ink, align: 'left' }); text(ctx, 'VS ', x + hw, mid + fs * 0.35, { font: `900 ${fs}px ${SANS}`, color: pal.accent, align: 'left' }); text(ctx, an, x + hw + vw, mid + fs * 0.35, { font: `900 ${fs}px ${SANS}`, color: pal.ink, align: 'left' });
      ctx.font = `600 ${Math.round(fs * 0.72)}px ${SANS}`; text(ctx, fit(ctx, [fmtDate(r.date || e.data.date), hhmm(r.time), r.venue].filter(Boolean).join(' · '), 540), x, mid + fs * 1.45, { font: `600 ${Math.round(fs * 0.72)}px ${SANS}`, color: pal.sub, align: 'left' });
    });
  },
};

/** One team's schedule: home crest, date and kick-off (or score) in the middle, away crest. */
const schedRows = (e) => Math.max(1, Math.min(10, (e.data.matches || []).length));
D.team_schedule = {
  bg: (ctx, e) => cover_bg(ctx, W, e.H, e.pal, e.img.banner, e.pal.dark ? 0.84 : 0.86),
  rh: (e) => Math.min(96, 740 / schedRows(e)),
  h: (e) => 210 + schedRows(e) * D.team_schedule.rh(e),
  draw: (ctx, e) => {
    const { pal } = e; const d = e.data; const rows = (d.matches || []).slice(0, 10); const rh = D.team_schedule.rh(e);
    ctx.font = `700 26px ${SANS}`; text(ctx, fit(ctx, String(d.team || '').toUpperCase(), 800), W / 2, 30, { font: `700 26px ${SANS}`, color: pal.sub, ls: 5 });
    text(ctx, 'SCHEDULE', W / 2, 170, { font: `140px ${HEAD}`, color: pal.ink });
    rows.forEach((r, i) => {
      const mid = 210 + i * rh + rh / 2, cr = Math.min(34, rh * 0.36);
      crest(ctx, e.logos[r.home_logo], r.home, 250, mid, cr, pal); crest(ctx, e.logos[r.away_logo], r.away, W - 250, mid, cr, pal);
      const ds = Math.round(Math.min(54, rh * 0.56)); const dt = r.date ? new Date(`${String(r.date).slice(0, 10)}T12:00:00`).toLocaleDateString('en-GB', { month: 'long', day: 'numeric' }).toUpperCase() : 'DATE TBC';
      text(ctx, dt, W / 2, mid + ds * 0.1, { font: `${ds}px ${HEAD}`, color: pal.ink });
      const done = String(r.status || '').toLowerCase() === 'completed' && r.home_score != null;
      text(ctx, done ? `FT ${r.home_score} - ${r.away_score}` : hhmm(r.time) || 'TBC', W / 2, mid + ds * 0.62, { font: `800 ${Math.round(ds * 0.42)}px ${SANS}`, color: done ? pal.accent : pal.sub });
    });
  },
};

/** Standings with a coloured header row; the leader is highlighted. */
const tableRows = (e) => Math.max(1, Math.min(20, (e.data.rows || []).length));
const COLS = [['P', 'played', 650], ['W', 'won', 712], ['D', 'drawn', 774], ['L', 'lost', 836], ['GD', 'gd', 900], ['PTS', 'points', 968]];
function tableBody(ctx, e, y0, rh, { stripe, posCol }) {
  const { pal } = e; const rows = (e.data.rows || []).slice(0, 20); const fs = Math.round(Math.min(26, rh * 0.42));
  rows.forEach((r, i) => {
    const y = y0 + i * rh, mid = y + rh / 2;
    if (posCol) { ctx.fillStyle = pal.panel; ctx.fillRect(M + 16, y, W - 2 * (M + 16), rh); ctx.fillStyle = pal.dark ? pal.accent : pal.deep; ctx.fillRect(M + 16, y, 70, rh); ctx.fillStyle = 'rgba(0,0,0,.08)'; ctx.fillRect(M + 16, y + rh - 1, W - 2 * (M + 16), 1); }
    else { ctx.fillStyle = i === 0 ? alpha(pal.accent, 0.28) : stripe(i); ctx.fillRect(M + 16, y, W - 2 * (M + 16), rh); }
    const ink = posCol ? pal.panelInk : pal.ink;
    text(ctx, String(r.rank || i + 1), M + 51, mid + fs * 0.36, { font: `900 ${fs}px ${SANS}`, color: posCol ? (pal.dark ? pal.accentInk : '#FFFFFF') : ink });
    const cr = Math.min(18, rh * 0.32); crest(ctx, e.logos[r.logo], r.team, 190, mid, cr, pal);
    ctx.font = `800 ${fs}px ${SANS}`; text(ctx, fit(ctx, String(r.team).toUpperCase(), 380), 220, mid + fs * 0.36, { font: `800 ${fs}px ${SANS}`, color: ink, align: 'left' });
    COLS.forEach(([, k, x]) => { const v = r[k] ?? 0; text(ctx, k === 'gd' && v > 0 ? `+${v}` : String(v), x, mid + fs * 0.36, { font: `${k === 'points' ? 900 : 600} ${fs}px ${SANS}`, color: ink }); });
  });
}
D.standings_pro = {
  bg: (ctx, e) => { const { pal } = e; ctx.fillStyle = pal.dark ? pal.base : pal.bg; ctx.fillRect(0, 0, W, e.H); blob(ctx, W / 2, e.H * 0.25, 700, pal.accent, pal.dark ? 0.25 : 0.15); },
  rh: (e) => Math.min(64, 740 / tableRows(e)),
  h: (e) => 220 + tableRows(e) * D.standings_pro.rh(e),
  draw: (ctx, e) => {
    const { pal } = e; const rh = D.standings_pro.rh(e);
    if (e.data.group) text(ctx, String(e.data.group).toUpperCase(), W / 2, 26, { font: `800 24px ${SANS}`, color: pal.accent, ls: 5 });
    text(ctx, 'STANDINGS', W / 2, 150, { font: `140px ${HEAD}`, color: pal.ink });
    ctx.fillStyle = pal.accent; ctx.fillRect(M + 16, 176, W - 2 * (M + 16), 44);
    [['#', M + 51], ['TEAM', 220]].forEach(([l, x], i) => text(ctx, l, x, 206, { font: `900 20px ${SANS}`, color: pal.accentInk, align: i ? 'left' : 'center' }));
    COLS.forEach(([l, , x]) => text(ctx, l, x, 206, { font: `900 20px ${SANS}`, color: pal.accentInk }));
    tableBody(ctx, e, 220, rh, { stripe: (i) => (pal.dark ? (i % 2 ? 'rgba(255,255,255,.03)' : 'rgba(255,255,255,.06)') : (i % 2 ? '#FFFFFF' : '#F4F5F2')) });
  },
};
D.grid_table = {
  bg: (ctx, e) => { const { pal } = e; ctx.fillStyle = pal.dark ? mix(pal.accent, pal.base, ['mono', 'grey_lime', 'comp_grey'].includes(pal.key) ? 0.85 : 0.7) : mix(pal.accent, '#FFFFFF', 0.85); ctx.fillRect(0, 0, W, e.H);
    blob(ctx, 0, 0, 420, pal.accent, 0.35); blob(ctx, W, e.H, 460, pal.accent, 0.35); },
  rh: (e) => Math.min(62, 720 / tableRows(e)),
  h: (e) => 210 + tableRows(e) * D.grid_table.rh(e),
  draw: (ctx, e) => {
    const { pal } = e; const rh = D.grid_table.rh(e);
    const t = e.data.group ? `${String(e.data.group).toUpperCase()} STANDINGS` : 'LEAGUE STANDINGS';
    const ts = sized(ctx, t, 900, 120, HEAD); text(ctx, ts, W / 2, 120, { font: ctx.font, color: pal.ink });
    [['POS', M + 51], ['CLUB', 220]].forEach(([l, x], i) => text(ctx, l, x, 190, { font: `900 20px ${SANS}`, color: pal.ink, align: i ? 'left' : 'center' }));
    COLS.forEach(([l, , x]) => text(ctx, l === 'P' ? 'PL' : l, x, 190, { font: `900 20px ${SANS}`, color: pal.ink }));
    tableBody(ctx, e, 210, rh, { posCol: true });
  },
};

/** Up to four group tables on one card, two by two. Top two of each group in the accent colour. */
D.group_tables = {
  bg: (ctx, e) => { const { pal } = e; ctx.fillStyle = pal.dark ? pal.base : pal.bg; ctx.fillRect(0, 0, W, e.H); blob(ctx, W / 2, e.H * 0.3, 760, pal.accent, pal.dark ? 0.2 : 0.12); },
  h: (e) => { const g = (e.data.groups || []).slice(0, 4); const n = Math.max(1, ...g.map((x) => x.rows.length)); const rh = Math.min(46, 300 / n); return 190 + Math.ceil(g.length / 2) * (120 + n * rh); },
  draw: (ctx, e) => {
    const { pal } = e; const groups = (e.data.groups || []).slice(0, 4); const n = Math.max(1, ...groups.map((x) => x.rows.length)); const rh = Math.min(46, 300 / n);
    rr(ctx, 230, 0, W - 460, 150, 10); ctx.strokeStyle = alpha(pal.accent, 0.6); ctx.lineWidth = 2; ctx.stroke();
    text(ctx, 'GROUP STAGE', W / 2, 44, { font: `800 24px ${SANS}`, color: pal.accent, ls: 4 });
    text(ctx, 'LEADERBOARD', W / 2, 128, { font: `100px ${HEAD}`, color: pal.accent });
    const tw = (W - 2 * (M + 16) - 30) / 2;
    groups.forEach((g, gi) => {
      const x = M + 16 + (gi % 2) * (tw + 30), y = 190 + Math.floor(gi / 2) * (120 + n * rh);
      ctx.font = `54px ${HEAD}`; text(ctx, String(g.name || `Group ${gi + 1}`).toUpperCase(), x, y + 46, { font: `54px ${HEAD}`, color: pal.ink, align: 'left' });
      ctx.fillStyle = pal.panel; ctx.fillRect(x, y + 64, tw, 32);
      [['P', tw - 170], ['W-D-L', tw - 100], ['PTS', tw - 30]].forEach(([l, dx]) => text(ctx, l, x + dx, y + 87, { font: `900 16px ${SANS}`, color: pal.panelInk }));
      g.rows.slice(0, 8).forEach((r, i) => {
        const yy = y + 96 + i * rh, mid = yy + rh / 2, fs = Math.round(Math.min(20, rh * 0.45));
        ctx.fillStyle = i < 2 ? alpha(pal.accent, pal.dark ? 0.85 : 0.9) : (pal.dark ? 'rgba(255,255,255,.12)' : '#D9DCD6'); ctx.fillRect(x, yy, tw, rh - 2);
        const ink = i < 2 ? pal.accentInk : pal.ink;
        crest(ctx, e.logos[r.logo], r.team, x + 26, mid, Math.min(14, rh * 0.3), pal);
        ctx.font = `800 ${fs}px ${SANS}`; text(ctx, fit(ctx, String(r.team).toUpperCase(), tw - 250), x + 50, mid + fs * 0.36, { font: `800 ${fs}px ${SANS}`, color: ink, align: 'left' });
        text(ctx, String(r.played ?? 0), x + tw - 170, mid + fs * 0.36, { font: `600 ${fs}px ${SANS}`, color: ink });
        text(ctx, `${r.won ?? 0}-${r.drawn ?? 0}-${r.lost ?? 0}`, x + tw - 100, mid + fs * 0.36, { font: `600 ${fs}px ${SANS}`, color: ink });
        text(ctx, String(r.points ?? 0), x + tw - 30, mid + fs * 0.36, { font: `900 ${fs}px ${SANS}`, color: ink });
      });
    });
  },
};

/* ---------- Part 3: player cards, goal alert, match stats, leaders, knockout brackets ---------- */
const FULL = BOTTOM - TOP; // photo designs fill the whole content area between header and footer
const bgOf = (pal) => (pal.dark ? pal.base : pal.bg);
/** Player photo in a box, cropped from the top so faces stay in view, faded into the background on the given sides.
 *  No photo: big initials over the team crest in a tinted panel, so the layout still holds. */
function photoPanel(ctx, img, name, x, y, w, h, pal, { fade = [], teamImg, fadeSize = 0.35 } = {}) {
  ctx.save(); ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip();
  if (img) { const s = Math.max(w / img.width, h / img.height); const dw = img.width * s, dh = img.height * s; ctx.drawImage(img, x + (w - dw) / 2, y + (h - dh) * 0.15, dw, dh); }
  else {
    const g = ctx.createLinearGradient(x, y, x + w, y + h); g.addColorStop(0, mix(pal.accent, bgOf(pal), pal.dark ? 0.7 : 0.75)); g.addColorStop(1, bgOf(pal)); ctx.fillStyle = g; ctx.fillRect(x, y, w, h);
    if (teamImg) { ctx.globalAlpha = 0.18; contain(ctx, teamImg, x + w * 0.15, y + h * 0.15, w * 0.7, h * 0.7); ctx.globalAlpha = 1; }
    text(ctx, initials(name), x + w / 2, y + h * 0.56, { font: `${Math.round(Math.min(w, h) * 0.42)}px ${HEAD}`, color: alpha(pal.ink, 0.85) });
  }
  const c = bgOf(pal);
  const edge = (x0, y0, x1, y1) => { const g = ctx.createLinearGradient(x0, y0, x1, y1); g.addColorStop(0, alpha(c, 1)); g.addColorStop(1, alpha(c, 0)); return g; };
  if (fade.includes('left')) { ctx.fillStyle = edge(x, 0, x + w * fadeSize, 0); ctx.fillRect(x, y, w * fadeSize, h); }
  if (fade.includes('right')) { ctx.fillStyle = edge(x + w, 0, x + w * (1 - fadeSize), 0); ctx.fillRect(x + w * (1 - fadeSize), y, w * fadeSize, h); }
  if (fade.includes('bottom')) { ctx.fillStyle = edge(0, y + h, 0, y + h * (1 - fadeSize)); ctx.fillRect(x, y + h * (1 - fadeSize), w, h * fadeSize); }
  if (fade.includes('top')) { ctx.fillStyle = edge(0, y, 0, y + h * fadeSize); ctx.fillRect(x, y, w, h * fadeSize); }
  ctx.restore();
}
function plainBg(ctx, e, glow = 0.25) { const { pal } = e; ctx.fillStyle = bgOf(pal); ctx.fillRect(0, 0, W, e.H); blob(ctx, W * 0.7, e.H * 0.45, 620, pal.accent, pal.dark ? glow : glow * 0.6); }
const fmtStat = (k, v) => (k === 'rating' ? Number(v).toFixed(1) : k === 'pass_accuracy' ? `${Math.round(v)}%` : String(v));
const STAT_DEFS = [['goals', 'Goals'], ['assists', 'Assists'], ['rating', 'Rating'], ['saves', 'Saves'], ['shots_on_target', 'Shots on target'], ['big_chances_created', 'Chances created'],
  ['key_passes', 'Key passes'], ['passes_completed', 'Passes'], ['tackles_won', 'Tackles won'], ['interceptions', 'Interceptions'], ['clearances', 'Clearances'], ['recoveries', 'Recoveries'],
  ['dribbles_completed', 'Dribbles'], ['aerial_duels_won', 'Aerial duels won'], ['blocks', 'Blocks'], ['shots', 'Shots'], ['minutes', 'Minutes']];
/** Recorded stats only (zeros and blanks left out), goalkeepers lead with saves and clean sheet. */
export function pickStats(p = {}, n = 4) {
  const gk = positionGroup(p) === 'GK';
  const order = gk ? [['saves', 'Saves'], ...STAT_DEFS.filter(([k]) => k !== 'saves')] : STAT_DEFS;
  const out = [];
  if (gk && p.clean_sheet) out.push(['clean_sheet', 'Clean sheet', 'Yes']);
  for (const [k, label] of order) {
    const v = p[k]; if (v == null || v === '' || Number(v) === 0) continue;
    if (k === 'passes_completed' && p.passes_attempted) { out.push([k, 'Accurate passes', `${v}/${p.passes_attempted}${p.pass_accuracy != null ? ` (${Math.round(p.pass_accuracy)}%)` : ''}`]); continue; }
    if (k === 'aerial_duels_won' && p.aerial_duels) { out.push([k, label, `${v}/${p.aerial_duels}`]); continue; }
    out.push([k, label, fmtStat(k, v)]);
  }
  return out.slice(0, n);
}
const firstName = (n) => { const w = String(n || '').trim().split(/\s+/); return w.length > 1 ? w.slice(0, -1).join(' ') : ''; };

/* ---- player match stats ---- */
D.stat_column = {
  bg: (ctx, e) => plainBg(ctx, e),
  h: () => FULL,
  draw: (ctx, e) => {
    const { pal } = e; const p = e.data;
    photoPanel(ctx, e.logos[p.photo], p.name, M, 0, 560, FULL, pal, { fade: ['right', 'bottom'], teamImg: e.logos[p.team_logo], fadeSize: 0.3 });
    ctx.font = `64px ${HEAD}`; text(ctx, fit(ctx, String(p.name).toUpperCase(), 520), M + 24, FULL - 70, { font: `64px ${HEAD}`, color: pal.ink, align: 'left' });
    ctx.font = `700 24px ${SANS}`; text(ctx, fit(ctx, `${p.team || ''}${p.opponent ? `  vs ${p.opponent}` : ''}`, 520), M + 24, FULL - 30, { font: `700 24px ${SANS}`, color: pal.sub, align: 'left' });
    const cx = 830;
    crest(ctx, e.logos[p.team_logo], p.team, cx - 50, 70, 38, pal); if (p.opponent) crest(ctx, e.logos[p.opponent_logo], p.opponent, cx + 50, 70, 38, pal);
    ctx.save(); ctx.transform(1, 0, -0.14, 1, 40, 0); text(ctx, 'MATCH', cx, 220, { font: `110px ${HEAD}`, color: pal.ink }); text(ctx, 'STATS', cx, 320, { font: `110px ${HEAD}`, color: pal.ink }); ctx.restore();
    const st = pickStats(p, 3);
    st.forEach(([, label, v], i) => {
      const y = 380 + i * 190;
      ctx.strokeStyle = pal.line; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(cx - 140, y); ctx.lineTo(cx + 140, y); ctx.stroke();
      text(ctx, label, cx, y + 56, { font: `500 30px ${SANS}`, color: pal.sub });
      const vs = sized(ctx, v, 300, 100, HEAD); text(ctx, vs, cx, y + 160, { font: ctx.font, color: pal.ink });
    });
    if (st.length) { const y = 380 + st.length * 190; ctx.strokeStyle = pal.line; ctx.beginPath(); ctx.moveTo(cx - 140, y); ctx.lineTo(cx + 140, y); ctx.stroke(); }
  },
};
D.stat_sheet = {
  bg: (ctx, e) => plainBg(ctx, e, 0.2),
  h: () => FULL,
  draw: (ctx, e) => {
    const { pal } = e; const p = e.data;
    photoPanel(ctx, e.logos[p.photo], p.name, 470, 0, W - M - 470, FULL, pal, { fade: ['left', 'bottom'], teamImg: e.logos[p.team_logo], fadeSize: 0.4 });
    ctx.strokeStyle = pal.ink; ctx.lineWidth = 2; ctx.strokeRect(M, 110, 450, 84); ctx.strokeRect(M + 450, 110, 110, 168); ctx.strokeRect(M + 160, 194, 290, 84);
    ctx.font = `800 36px ${SANS}`; text(ctx, fit(ctx, `${shortName(p.name)} Stats`, 420), M + 20, 165, { font: `800 36px ${SANS}`, color: pal.ink, align: 'left' });
    crest(ctx, e.logos[p.team_logo], p.team, M + 505, 194, 42, pal);
    ctx.font = `500 28px ${SANS}`; text(ctx, fit(ctx, `VS ${p.opponent || ''}`, 220), M + 180, 246, { font: `500 28px ${SANS}`, color: pal.ink, align: 'left' });
    const st = pickStats(p, 8);
    st.forEach(([, label, v], i) => {
      const y = 360 + i * 62;
      ctx.font = `500 28px ${SANS}`; text(ctx, fit(ctx, label, 250), M, y, { font: `500 28px ${SANS}`, color: pal.ink, align: 'left' });
      text(ctx, v, M + 290, y, { font: `800 28px ${SANS}`, color: pal.ink, align: 'left' });
      ctx.fillStyle = pal.line; ctx.fillRect(M, y + 18, 440, 2);
    });
    const foot = [e.competitionName, p.round].filter(Boolean);
    foot.forEach((l, i) => { ctx.font = `500 26px ${SANS}`; text(ctx, fit(ctx, l, 400), M, FULL - 70 + i * 34, { font: `500 26px ${SANS}`, color: pal.sub, align: 'left' }); });
  },
};

/* ---- player of the match ---- */
D.motm_poster = {
  bg: (ctx, e) => plainBg(ctx, e, 0.18),
  h: () => FULL,
  draw: (ctx, e) => {
    const { pal } = e; const p = e.data;
    photoPanel(ctx, e.logos[p.photo], p.name, 400, 120, W - M - 400, FULL - 120, pal, { fade: ['left', 'bottom', 'top'], teamImg: e.logos[p.team_logo], fadeSize: 0.3 });
    const st = pickStats(p, 4);
    // Stats row: each column as wide as its label needs (no labels running into each other).
    let sx = M;
    st.forEach(([, label, v]) => {
      ctx.font = `500 20px ${SANS}`; const lines = wrapLines(ctx, label, 120, 2); const lw = Math.max(...lines.map((l) => ctx.measureText(l).width)); ctx.font = `900 50px ${SANS}`; const vw = ctx.measureText(v).width;
      if (sx + Math.max(lw, vw) > 600) return; // keep clear of the player's name on the right
      text(ctx, v, sx, 60, { font: `900 50px ${SANS}`, color: pal.ink, align: 'left' });
      lines.forEach((l, j) => text(ctx, l, sx, 92 + j * 24, { font: `500 20px ${SANS}`, color: pal.sub, align: 'left' }));
      sx += Math.max(lw, vw) + 34;
    });
    // Player, his own team (with crest), then the opponent: so it never reads as if he plays for the opponent.
    ctx.font = `700 34px ${SANS}`; text(ctx, fit(ctx, p.name, 400), W - M, 50, { font: `700 34px ${SANS}`, color: pal.ink, align: 'right' });
    if (p.team) { ctx.font = `600 26px ${SANS}`; const tn = fit(ctx, p.team, 330); const tw = ctx.measureText(tn).width; text(ctx, tn, W - M, 90, { font: `600 26px ${SANS}`, color: pal.accent, align: 'right' }); crest(ctx, e.logos[p.team_logo], p.team, W - M - tw - 24, 81, 16, pal); }
    if (p.opponent) {
      ctx.beginPath(); ctx.arc(W - M - 16, 130, 15, 0, Math.PI * 2); ctx.strokeStyle = pal.sub; ctx.lineWidth = 2; ctx.stroke(); text(ctx, 'v', W - M - 16, 136, { font: `700 18px ${SANS}`, color: pal.sub });
      ctx.font = `600 26px ${SANS}`; text(ctx, fit(ctx, p.opponent, 380), W - M, 180, { font: `600 26px ${SANS}`, color: pal.sub, align: 'right' });
    }
    if (p.rating) { ctx.font = `600 34px ${SANS}`; const w2 = ctx.measureText('/10').width; text(ctx, '/10', W - M, 236, { font: `900 34px ${SANS}`, color: pal.ink, align: 'right' }); text(ctx, Number(p.rating).toFixed(1), W - M - w2, 236, { font: `600 34px ${SANS}`, color: pal.ink, align: 'right' }); }
    ['PLAYER', 'OF THE', 'MATCH'].forEach((w, i) => text(ctx, w, M - 6, 420 + i * 200, { font: `220px ${HEAD}`, color: pal.ink, align: 'left' }));
    ctx.fillStyle = pal.accent; ctx.fillRect(M, 470 + 2 * 200 - 20, 120, 8);
  },
};
D.framed_potm = {
  bg: (ctx, e) => plainBg(ctx, e, 0.3),
  h: () => FULL,
  draw: (ctx, e) => {
    const { pal } = e; const p = e.data; const word = `${String(p.team || 'SKOR').toUpperCase()} `;
    // Repeated team name as a frame around the block.
    ctx.save(); ctx.font = `900 22px ${SANS}`; ctx.fillStyle = pal.accent; ctx.textAlign = 'left';
    const strip = (len) => { let s = ''; while (ctx.measureText(s).width < len) s += word; return s; };
    ctx.fillText(strip(W - 2 * M), M, 22); ctx.fillText(strip(W - 2 * M), M, FULL - 4);
    ctx.translate(M + 18, FULL - 30); ctx.rotate(-Math.PI / 2); ctx.fillText(strip(FULL - 60), 0, 0); ctx.restore();
    ctx.save(); ctx.font = `900 22px ${SANS}`; ctx.fillStyle = pal.accent; ctx.translate(W - M - 18, 40); ctx.rotate(Math.PI / 2); ctx.fillText(strip(FULL - 60), 0, 0); ctx.restore();
    photoPanel(ctx, e.logos[p.photo], p.name, 450, 50, W - M - 40 - 450, FULL - 100, pal, { fade: ['left', 'bottom'], teamImg: e.logos[p.team_logo], fadeSize: 0.35 });
    crest(ctx, e.logos[p.team_logo], p.team, M + 90, 130, 42, pal); if (p.opponent) crest(ctx, e.logos[p.opponent_logo], p.opponent, M + 190, 130, 42, pal);
    ctx.save(); ctx.transform(1, 0, -0.16, 1, 70, 0);
    text(ctx, 'PLAYER', M + 40, 380, { font: `190px ${HEAD}`, color: pal.ink, align: 'left' });
    ctx.restore();
    ctx.fillStyle = pal.dark ? pal.block : pal.deep; ctx.fillRect(M + 120, 410, 250, 70); ctx.strokeStyle = pal.accent; ctx.lineWidth = 3; ctx.strokeRect(M + 120, 410, 250, 70);
    text(ctx, 'OF THE', M + 245, 462, { font: `900 40px ${SANS}`, color: '#FFFFFF' });
    ctx.save(); ctx.transform(1, 0, -0.16, 1, 70, 0); text(ctx, 'MATCH', M + 40, 660, { font: `190px ${HEAD}`, color: pal.ink, align: 'left' }); ctx.restore();
    ctx.font = `900 40px ${SANS}`; text(ctx, fit(ctx, String(p.name).toUpperCase(), 360), M + 60, 750, { font: `900 40px ${SANS}`, color: pal.ink, align: 'left' });
    ctx.font = `600 24px ${SANS}`; text(ctx, fit(ctx, [p.team, p.opponent ? `vs ${p.opponent}` : ''].filter(Boolean).join('  ·  '), 360), M + 60, 788, { font: `600 24px ${SANS}`, color: pal.sub, align: 'left' });
    if (e.sponsor?.name) { rr(ctx, M + 60, 830, 300, 72, 8); ctx.fillStyle = '#FFFFFF'; ctx.fill(); text(ctx, 'PRESENTED BY', M + 210, 856, { font: `800 15px ${SANS}`, color: '#555555' }); ctx.font = `900 26px ${SANS}`; text(ctx, fit(ctx, e.sponsor.name, 270), M + 210, 888, { font: `900 26px ${SANS}`, color: '#111111' }); }
  },
};
D.side_panel_potm = {
  bg: (ctx, e) => { ctx.fillStyle = bgOf(e.pal); ctx.fillRect(0, 0, W, e.H); },
  h: () => FULL,
  draw: (ctx, e) => {
    const { pal } = e; const p = e.data; const px = 650;
    photoPanel(ctx, e.logos[p.photo], p.name, M, 0, px - M, FULL, pal, { teamImg: e.logos[p.team_logo] });
    const panel = pal.dark ? mix(pal.accent, pal.base, ['mono', 'grey_lime', 'comp_grey'].includes(pal.key) ? 0.8 : 0.62) : pal.deep; const ink = onColor(panel);
    const g = ctx.createLinearGradient(px, 0, W - M, 0); g.addColorStop(0, panel); g.addColorStop(1, mix(panel, '#000000', 0.25)); ctx.fillStyle = g; ctx.fillRect(px, 0, W - M - px, FULL);
    const cx = (px + W - M) / 2; ctx.strokeStyle = alpha(ink, 0.55); ctx.lineWidth = 2;
    [-30, 0, 30].forEach((dx) => { ctx.beginPath(); ctx.moveTo(cx + dx, 40); ctx.lineTo(cx + dx, 260); ctx.stroke(); ctx.beginPath(); ctx.moveTo(cx + dx, FULL - 260); ctx.lineTo(cx + dx, FULL - 40); ctx.stroke(); });
    if (e.sponsor?.name) { ctx.font = `italic 800 30px ${SERIF}`; text(ctx, fit(ctx, e.sponsor.name, 300), cx, 340, { font: `italic 800 30px ${SERIF}`, color: ink }); }
    text(ctx, 'PLAYER', cx, 450, { font: `110px ${HEAD}`, color: ink }); text(ctx, 'OF THE', cx, 500, { font: `800 26px ${SANS}`, color: ink, ls: 6 }); text(ctx, 'MATCH', cx, 600, { font: `110px ${HEAD}`, color: ink });
    ctx.font = `800 28px ${SANS}`; text(ctx, fit(ctx, String(p.name).toUpperCase(), 300), cx, 660, { font: `800 28px ${SANS}`, color: ink });
    ctx.font = `600 22px ${SANS}`; text(ctx, fit(ctx, [p.team, p.opponent ? `vs ${p.opponent}` : ''].filter(Boolean).join(' · '), 300), cx, 694, { font: `600 22px ${SANS}`, color: alpha(ink, 0.75) });
  },
};

/* ---- goal alert ---- */
function goalLine(p) { return [p.minute != null ? `${p.minute}'` : '', p.score ? p.score : '', p.team && p.opponent ? `${p.team} vs ${p.opponent}` : p.opponent ? `vs ${p.opponent}` : ''].filter(Boolean).join('  ·  '); }
D.goal_vertical = {
  bg: (ctx, e) => { ctx.fillStyle = e.pal.dark ? mix(bgOf(e.pal), '#888888', 0.12) : '#E9EAE6'; ctx.fillRect(0, 0, W, e.H); },
  h: () => FULL,
  draw: (ctx, e) => {
    const { pal } = e; const p = e.data; const sx = 440;
    photoPanel(ctx, e.logos[p.photo], p.name, sx, 0, W - M - sx, FULL, pal, { fade: ['bottom'], teamImg: e.logos[p.team_logo], fadeSize: 0.3 });
    ctx.fillStyle = pal.dark ? '#F2F2EE' : '#FFFFFF'; ctx.fillRect(M, 0, sx - M, FULL);
    ctx.fillStyle = pal.accent; [[0, 120, 28], [0, 300, 60], [sx - M - 26, 560, 26], [0, 760, 44], [sx - M - 60, 860, 60]].forEach(([dx, y, w]) => ctx.fillRect(M + dx, y, w, 90));
    crest(ctx, e.logos[p.team_logo], p.team, (M + sx) / 2, 80, 48, pal);
    ctx.save(); ctx.translate((M + sx) / 2 + 70, FULL - 40); ctx.rotate(-Math.PI / 2); const gs = sized(ctx, 'GOAL!', FULL - 200, 330, HEAD); ctx.font = gs ? ctx.font : ctx.font; ctx.fillStyle = '#111111'; ctx.textAlign = 'left'; ctx.fillText('GOAL!', 0, 0); ctx.restore();
    ctx.font = `64px ${HEAD}`; text(ctx, fit(ctx, String(p.name).toUpperCase(), W - M - sx - 40), sx + 30, FULL - 80, { font: `64px ${HEAD}`, color: pal.ink, align: 'left' });
    ctx.font = `700 26px ${SANS}`; text(ctx, fit(ctx, goalLine(p), W - M - sx - 40), sx + 30, FULL - 36, { font: `700 26px ${SANS}`, color: pal.accent, align: 'left' });
  },
};
D.goal_wave = {
  bg: (ctx, e) => { ctx.fillStyle = e.pal.dark ? bgOf(e.pal) : '#F4F6FA'; ctx.fillRect(0, 0, W, e.H); },
  h: () => FULL,
  draw: (ctx, e) => {
    const { pal } = e; const p = e.data; const px = 560;
    photoPanel(ctx, e.logos[p.photo], p.name, px - 40, 0, W - M - px + 40, FULL, pal, { fade: ['bottom', 'left'], teamImg: e.logos[p.team_logo], fadeSize: 0.25 });
    ctx.fillStyle = pal.accent; ctx.fillRect(M, 0, px - M, FULL);
    const ink = onColor(pal.accent);
    ctx.strokeStyle = alpha(ink, 0.35); ctx.lineWidth = 2; ctx.font = `230px ${HEAD}`; ctx.textAlign = 'center';
    ctx.strokeText('GOAL!', (M + px) / 2, 250); ctx.strokeText('GOAL!', (M + px) / 2, FULL - 40);
    text(ctx, 'GOAL!', (M + px) / 2, 560, { font: `260px ${HEAD}`, color: ink });
    ctx.font = `700 26px ${SANS}`; text(ctx, fit(ctx, e.competitionName || '', px - M - 40), (M + px) / 2, 60, { font: `700 26px ${SANS}`, color: ink });
    // Ribbons across the panel edge.
    [[0.32, alpha('#FFFFFF', 0.5), 18], [0.5, alpha(mix(pal.accent, '#FFFFFF', 0.4), 0.9), 30], [0.7, alpha('#FFFFFF', 0.35), 12]].forEach(([f, c, lw]) => {
      ctx.strokeStyle = c; ctx.lineWidth = lw; ctx.beginPath(); ctx.moveTo(M, FULL * f + 120); ctx.bezierCurveTo(px - 100, FULL * f - 160, px + 120, FULL * f + 260, W - M, FULL * f + 40); ctx.stroke();
    });
    ctx.fillStyle = '#FFFFFF'; ctx.fillRect(M + 30, 640, px - M - 60, 64);
    ctx.font = `800 30px ${SANS}`; text(ctx, fit(ctx, String(p.name).toUpperCase(), px - M - 90), (M + px) / 2, 683, { font: `800 30px ${SANS}`, color: '#111111' });
    ctx.font = `700 24px ${SANS}`; text(ctx, fit(ctx, goalLine(p), px - M - 60), (M + px) / 2, 750, { font: `700 24px ${SANS}`, color: ink });
  },
};

/* ---- milestone ---- */
D.big_number = {
  bg: (ctx, e) => plainBg(ctx, e, 0.22),
  h: () => FULL,
  draw: (ctx, e) => {
    const { pal } = e; const p = e.data; const big = String(p.big || '');
    ctx.save(); ctx.font = `480px ${HEAD}`; ctx.textAlign = 'center'; ctx.strokeStyle = alpha(pal.ink, 0.25); ctx.lineWidth = 3;
    const bw = ctx.measureText(big).width; ctx.strokeText(big, W / 2 - bw - 20, 430); ctx.strokeText(big, W / 2 + bw + 20, 430);
    ctx.fillStyle = pal.ink; ctx.fillText(big, W / 2, 430); ctx.restore();
    photoPanel(ctx, e.logos[p.photo], p.name, M + 120, 300, W - 2 * M - 240, FULL - 300, pal, { fade: ['top', 'bottom', 'left', 'right'], teamImg: e.logos[p.team_logo], fadeSize: 0.22 });
    crest(ctx, e.logos[p.team_logo], p.team, M + 60, 230, 44, pal);
    ctx.font = `700 24px ${SANS}`; wrapLines(ctx, String(p.label || '').toUpperCase(), 230, 3).forEach((l, i) => text(ctx, l, W - M, 200 + i * 30, { font: `700 24px ${SANS}`, color: pal.ink, align: 'right' }));
    const fn = firstName(p.name);
    if (fn) { ctx.font = `600 30px ${SANS}`; text(ctx, fit(ctx, `↘ ${fn.toUpperCase()}`, 380), W - M - 330, FULL - 150, { font: `600 30px ${SANS}`, color: pal.ink, align: 'left' }); }
    const sn = sized(ctx, surname(p.name), 380, 90, HEAD); text(ctx, sn, W - M - 330, FULL - 70, { font: ctx.font, color: pal.ink, align: 'left' });
    if (p.sub) { ctx.font = `500 22px ${SANS}`; text(ctx, fit(ctx, p.sub, 400), M, FULL - 30, { font: `500 22px ${SANS}`, color: pal.sub, align: 'left' }); }
  },
};

/** Ladder: photo on the left, heading with a big number, ranked rows; the featured player's row in the accent colour. */
D.record_ladder = {
  bg: (ctx, e) => plainBg(ctx, e, 0.25),
  h: () => FULL,
  draw: (ctx, e) => {
    const { pal } = e; const d = e.data; const rows = (d.rows || []).slice(0, 5); const lead = rows.find((r) => r.highlight) || rows[0] || {};
    photoPanel(ctx, e.logos[lead.photo], lead.name, M, 0, 470, FULL, pal, { fade: ['right', 'bottom'], teamImg: e.logos[lead.team_logo], fadeSize: 0.35 });
    const cx = 770;
    ctx.font = `900 50px ${SANS}`; text(ctx, fit(ctx, d.top || 'Most', 460), cx, 80, { font: `900 50px ${SANS}`, color: pal.ink });
    const bs = sized(ctx, d.big || '', 460, 220, HEAD); text(ctx, bs, cx, 280, { font: ctx.font, color: pal.ink });
    ctx.font = `900 64px ${SANS}`; text(ctx, fit(ctx, d.bottom || '', 460), cx, 350, { font: `900 64px ${SANS}`, color: pal.accent });
    const rh = 112;
    rows.forEach((r, i) => {
      const y = 400 + i * rh, x = 530, w = W - M - 530, hl = r.highlight;
      rr(ctx, x, y, w, rh - 16, 10); ctx.fillStyle = hl ? pal.accent : pal.panel; ctx.fill();
      const ink = hl ? pal.accentInk : pal.panelInk;
      crest(ctx, e.logos[r.team_logo], r.team, x + 52, y + (rh - 16) / 2, 34, pal);
      ctx.font = `500 20px ${SANS}`; text(ctx, fit(ctx, firstName(r.name) || r.team || '', w - 210), x + 100, y + 32, { font: `500 20px ${SANS}`, color: ink, align: 'left' });
      ctx.font = `900 32px ${SANS}`; text(ctx, fit(ctx, surname(r.name) || String(r.name).toUpperCase(), w - 210), x + 100, y + 66, { font: `900 32px ${SANS}`, color: ink, align: 'left' });
      if (r.sub) { ctx.font = `500 18px ${SANS}`; text(ctx, fit(ctx, r.sub, w - 210), x + 100, y + 88, { font: `500 18px ${SANS}`, color: alpha(ink, 0.7), align: 'left' }); }
      const bx = x + w - 52, by = y + (rh - 16) / 2; ctx.beginPath(); ctx.arc(bx, by, 36, 0, Math.PI * 2); ctx.strokeStyle = ink; ctx.lineWidth = 2; ctx.stroke();
      text(ctx, String(r.value ?? ''), bx, by + 8, { font: `900 30px ${SANS}`, color: ink }); text(ctx, String(d.unit || '').toUpperCase(), bx, by + 24, { font: `800 10px ${SANS}`, color: ink });
    });
  },
};

/* ---- stat leader ---- */
D.stat_leader = {
  bg: (ctx, e) => plainBg(ctx, e, 0.15),
  h: () => FULL,
  draw: (ctx, e) => {
    const { pal } = e; const p = e.data;
    photoPanel(ctx, e.logos[p.photo], p.name, M, 0, W - 2 * M, 520, pal, { fade: ['bottom', 'left', 'right'], teamImg: e.logos[p.team_logo], fadeSize: 0.3 });
    ctx.save(); ctx.transform(1, 0, -0.12, 1, 60, 0); ctx.font = `italic 900 52px ${SANS}`; text(ctx, fit(ctx, String(p.name).toUpperCase(), 470), M, 600, { font: `italic 900 52px ${SANS}`, color: pal.ink, align: 'left' }); ctx.restore();
    const info = [['Team', p.team], ['Position', p.position], ['Appearances', p.appearances], ['Competition', e.competitionName]].filter(([, v]) => v != null && v !== '');
    info.forEach(([k, v], i) => {
      const y = 660 + i * 54;
      text(ctx, k.toUpperCase(), M, y, { font: `500 22px ${SANS}`, color: pal.ink, align: 'left' });
      ctx.font = `800 22px ${SANS}`; text(ctx, fit(ctx, String(v).toUpperCase(), 280), M + 470, y, { font: `800 22px ${SANS}`, color: pal.ink, align: 'right' });
      ctx.fillStyle = pal.line; ctx.fillRect(M, y + 14, 470, 2);
    });
    const cx = 800;
    ctx.save(); ctx.transform(1, 0, -0.12, 1, 90, 0); ctx.font = `italic 900 50px ${SANS}`; const a = ctx.measureText('MOST ').width, b = ctx.measureText(String(p.stat || 'GOALS').toUpperCase()).width; const x0 = cx - (a + b) / 2;
    text(ctx, 'MOST ', x0, 600, { font: `italic 900 50px ${SANS}`, color: pal.ink, align: 'left' }); text(ctx, String(p.stat || 'GOALS').toUpperCase(), x0 + a, 600, { font: `italic 900 50px ${SANS}`, color: pal.accent, align: 'left' }); ctx.restore();
    text(ctx, String(p.value ?? ''), cx, 900, { font: `300px ${HEAD}`, color: pal.accent });
  },
};

/* ---- match stats ---- */
const MATCH_STATS = [['possession', 'Possession', '%'], ['shots', 'Shots'], ['shots_on_target', 'On target'], ['corners', 'Corners'], ['fouls', 'Fouls'], ['offsides', 'Offsides'], ['saves', 'Saves'], ['yellow_cards', 'Yellow cards'], ['red_cards', 'Red cards'], ['passes_completed', 'Passes'], ['tackles', 'Tackles']];
export function matchStatRows(home = {}, away = {}) {
  return MATCH_STATS.map(([k, l, unit]) => [l, home[k], away[k], unit || '']).filter(([, h, a]) => (h != null || a != null) && (Number(h) || 0) + (Number(a) || 0) > 0).slice(0, 8);
}
D.stat_bars = {
  bg: (ctx, e) => { ctx.fillStyle = bgOf(e.pal); ctx.fillRect(0, 0, W, e.H); },
  h: (e) => 170 + Math.max(1, (e.data.rows || []).length) * Math.min(96, 720 / Math.max(1, (e.data.rows || []).length)),
  draw: (ctx, e) => {
    const { pal } = e; const m = e.data; const rows = m.rows || []; const rh = Math.min(96, 720 / Math.max(1, rows.length));
    crest(ctx, e.logos[m.home_logo], m.home, M + 34, 60, 34, pal); crest(ctx, e.logos[m.away_logo], m.away, W - M - 34, 60, 34, pal);
    ctx.font = `800 36px ${SANS}`; text(ctx, fit(ctx, String(m.home).toUpperCase(), 290), M + 84, 74, { font: `800 36px ${SANS}`, color: pal.ink, align: 'left' });
    ctx.font = `800 36px ${SANS}`; text(ctx, fit(ctx, String(m.away).toUpperCase(), 290), W - M - 84, 74, { font: `800 36px ${SANS}`, color: pal.ink, align: 'right' });
    ctx.fillStyle = pal.panel; ctx.fillRect(W / 2 - 80, 22, 160, 80); text(ctx, `${m.home_score ?? 0} | ${m.away_score ?? 0}`, W / 2, 86, { font: `70px ${HEAD}`, color: pal.panelInk });
    const away = pal.dark ? 'rgba(255,255,255,.28)' : 'rgba(11,18,32,.3)';
    rows.forEach(([label, h, a, unit], i) => {
      const y = 170 + i * rh, hv = Number(h) || 0, av = Number(a) || 0, tot = hv + av || 1;
      text(ctx, `${h ?? 0}${unit}`, M, y + 36, { font: `800 32px ${SANS}`, color: pal.ink, align: 'left' }); text(ctx, `${a ?? 0}${unit}`, W - M, y + 36, { font: `800 32px ${SANS}`, color: pal.ink, align: 'right' });
      text(ctx, label.toUpperCase(), W / 2, y + 34, { font: `800 24px ${SANS}`, color: pal.ink, ls: 1 });
      const ty = y + 52, tw = W - 2 * M, half = tw / 2;
      rr(ctx, M, ty, tw, 16, 8); ctx.fillStyle = pal.dark ? 'rgba(255,255,255,.85)' : '#DDE0DA'; ctx.fill();
      ctx.fillStyle = pal.accent; ctx.fillRect(W / 2 - half * (hv / tot), ty, half * (hv / tot), 16);
      ctx.fillStyle = away; ctx.fillRect(W / 2, ty, half * (av / tot), 16);
    });
  },
};

/* ---- knockout brackets ---- */
// data.rounds: [{ label, ties: [{ home, away, home_logo, away_logo, home_score, away_score, date }] }], outermost round first, final last.
function bracketGeometry(e, top, bottom) {
  const rounds = e.data.rounds || []; const R = rounds.length; const side = Math.max(1, R - 1);
  const centerW = 210, colW = (W - 2 * M - centerW) / (2 * side);
  const first = rounds[0]?.ties.length || 1; const perSide = Math.max(1, Math.ceil(first / 2));
  const slot = (bottom - top) / perSide;
  // Position of tie t (0-based within its half) in round r on a side.
  const pos = (r, t, right) => { const span = slot * 2 ** r; const y = top + span * t + span / 2; const x = right ? W - M - colW * (r + 1) : M + colW * r; return { x, y, w: colW - 22 }; };
  return { rounds, R, side, centerW, colW, slot, pos };
}
function drawBracket(ctx, e, { top, bottom, box, onBox, labelPill, center, connector }) {
  const g = bracketGeometry(e, top, bottom);
  g.rounds.slice(0, -1).forEach((round, r) => {
    const half = Math.ceil(round.ties.length / 2);
    round.ties.forEach((tie, i) => {
      const right = i >= half; const t = right ? i - half : i; const p = g.pos(r, t, right);
      const bh = Math.min(g.slot * 2 ** r - 24, 230);
      box(ctx, p.x, p.y - bh / 2, p.w, bh, tie, right, r);
      if (r < g.R - 2) { const n = g.pos(r + 1, Math.floor(t / 2), right); connector(ctx, right ? p.x : p.x + p.w, p.y, right ? n.x + n.w : n.x, n.y, right); }
      else connector(ctx, right ? p.x : p.x + p.w, p.y, right ? W / 2 + g.centerW / 2 - 10 : W / 2 - g.centerW / 2 + 10, (top + bottom) / 2, right);
    });
    if (labelPill) { labelPill(ctx, g.pos(r, 0, false).x + g.pos(r, 0, false).w / 2, top - 30, round.label, false, r); labelPill(ctx, g.pos(r, 0, true).x + g.pos(r, 0, true).w / 2, top - 30, round.label, true, r); }
  });
  center(ctx, W / 2 - g.centerW / 2 + 10, top + (bottom - top) * 0.18, g.centerW - 20, (bottom - top) * 0.64, g.rounds[g.R - 1]?.ties[0] || {}, g.rounds[g.R - 1]);
  if (onBox) onBox(g);
}
const tieTeams = (tie) => [[tie.home, tie.home_logo, tie.home_score], [tie.away, tie.away_logo, tie.away_score]];
D.bracket_split = {
  bg: (ctx, e) => { ctx.fillStyle = bgOf(e.pal); ctx.fillRect(0, 0, W, e.H); blob(ctx, W / 2, e.H / 2, 700, e.pal.accent, e.pal.dark ? 0.12 : 0.08); },
  h: () => FULL,
  draw: (ctx, e) => {
    const { pal } = e; const other = pal.dark ? 'rgba(255,255,255,.75)' : '#666666';
    ctx.font = `120px ${HEAD}`; text(ctx, 'BRACKET', W / 2, 110, { font: `120px ${HEAD}`, color: pal.ink });
    drawBracket(ctx, e, { top: 200, bottom: FULL - 110,
      box: (c, x, y, w, h, tie, right) => { c.fillStyle = pal.dark ? 'rgba(0,0,0,.55)' : '#FFFFFF'; c.fillRect(x, y, w, h); c.strokeStyle = right ? other : pal.accent; c.lineWidth = 3; c.strokeRect(x, y, w, h);
        tieTeams(tie).forEach(([n, l, s], k) => { const cy = y + h * (k ? 0.73 : 0.27); const r = Math.min(26, h * 0.18); crest(c, e.logos[l], n || '?', x + w / 2 - (s != null ? 16 : 0), cy, r, pal); if (s != null) text(c, String(s), x + w - 14, cy + 9, { font: `900 24px ${SANS}`, color: pal.ink, align: 'right' }); }); },
      labelPill: (c, x, y, label, right) => { const s = shortRound(label); c.font = `800 18px ${SANS}`; const w = c.measureText(s).width + 20; rr(c, x - w / 2, y - 20, w, 28, 6); c.fillStyle = right ? other : pal.accent; c.fill(); text(c, s, x, y, { font: `800 18px ${SANS}`, color: right ? (pal.dark ? '#111111' : '#FFFFFF') : pal.accentInk }); },
      connector: (c, x0, y0, x1, y1, right) => { c.strokeStyle = right ? other : pal.accent; c.lineWidth = 3; const mx = (x0 + x1) / 2; c.beginPath(); c.moveTo(x0, y0); c.lineTo(mx, y0); c.lineTo(mx, y1); c.lineTo(x1, y1); c.stroke(); },
      center: (c, x, y, w, h, tie) => { c.fillStyle = pal.dark ? 'rgba(0,0,0,.6)' : '#FFFFFF'; c.fillRect(x, y, w, h); c.strokeStyle = pal.accent; c.lineWidth = 3; c.strokeRect(x, y, w / 2, h); c.strokeStyle = other; c.strokeRect(x + w / 2, y, w / 2, h);
        text(c, 'FINAL', x + w / 2, y + h / 2 + 22, { font: `66px ${HEAD}`, color: pal.ink });
        tieTeams(tie).forEach(([n, l, s], k) => { const cy = y + (k ? h * 0.82 : h * 0.18); crest(c, e.logos[l], n || '?', x + w / 2, cy, 40, pal); if (s != null) text(c, String(s), x + w / 2, cy + (k ? -54 : 76), { font: `900 30px ${SANS}`, color: pal.ink }); }); },
    });
  },
};
const shortRound = (l) => { const s = String(l || '').toLowerCase(); if (/quarter/.test(s)) return 'QF'; if (/semi/.test(s)) return 'SF'; if (/16/.test(s)) return 'R16'; if (/32/.test(s)) return 'R32'; return String(l || '').toUpperCase().slice(0, 6); };
D.bracket_dates = {
  bg: (ctx, e) => { const { pal } = e; const g = ctx.createLinearGradient(0, 0, W, e.H); g.addColorStop(0, pal.dark ? mix(pal.accent, '#000000', 0.82) : mix(pal.accent, '#FFFFFF', 0.8)); g.addColorStop(1, bgOf(pal)); ctx.fillStyle = g; ctx.fillRect(0, 0, W, e.H); },
  h: () => FULL,
  draw: (ctx, e) => {
    const { pal } = e; const cream = pal.key === 'comp_light' ? '#FFFFFF' : '#E7DCC3', line = pal.dark ? '#BFAF8C' : pal.deep, inkOn = '#2A2216';
    ctx.save(); ctx.transform(1, 0, -0.18, 1, 50, 0); text(ctx, 'KNOCKOUT STAGE', W / 2, 100, { font: `110px ${HEAD}`, color: pal.ink }); ctx.restore();
    drawBracket(ctx, e, { top: 190, bottom: FULL - 60,
      box: (c, x, y, w, h, tie, right, r) => { c.fillStyle = cream; c.fillRect(x, y + 6, w, h - 6); y += 6; h -= 6;
        tieTeams(tie).forEach(([n, l], k) => { const cy = y + h * (k ? 0.74 : 0.26); const rad = Math.min(30, h * 0.2); if (n) crest(c, e.logos[l], n, x + w / 2, cy, rad, pal); else { c.beginPath(); c.arc(x + w / 2, cy, rad, 0, Math.PI * 2); c.fillStyle = alpha(inkOn, 0.35); c.fill(); } });
        c.fillStyle = alpha(inkOn, 0.4); c.fillRect(x + w * 0.3, y + h / 2 - 1, w * 0.4, 2);
        if (tie.date) { const d = fmtDate(tie.date, { day: 'numeric', month: 'short' }).toUpperCase(); text(c, d, x + w / 2, y - 10, { font: `26px ${HEAD}`, color: pal.ink }); }
        void r; },
      connector: (c, x0, y0, x1, y1) => { c.strokeStyle = line; c.lineWidth = 2; const mx = (x0 + x1) / 2; c.beginPath(); c.moveTo(x0, y0); c.lineTo(mx, y0); c.lineTo(mx, y1); c.lineTo(x1, y1); c.stroke(); },
      center: (c, x, y, w, h, tie) => { c.fillStyle = cream; c.fillRect(x, y, w, h);
        tieTeams(tie).forEach(([n, l], k) => { const cy = y + (k ? h * 0.84 : h * 0.16); if (n) crest(c, e.logos[l], n, x + w / 2, cy, 44, pal); else { c.beginPath(); c.arc(x + w / 2, cy, 44, 0, Math.PI * 2); c.fillStyle = alpha(inkOn, 0.35); c.fill(); } });
        c.save(); c.transform(1, 0, -0.18, 1, (y + h / 2) * 0.18, 0); text(c, 'FINAL', x + w / 2, y + h / 2 + 14, { font: `62px ${HEAD}`, color: inkOn }); if (tie.date) text(c, fmtDate(tie.date, { day: 'numeric', month: 'short' }).toUpperCase(), x + w / 2, y + h / 2 + 52, { font: `32px ${HEAD}`, color: inkOn }); c.restore(); },
    });
  },
};
D.bracket_slots = {
  bg: (ctx, e) => { const { pal } = e; ctx.fillStyle = pal.dark ? mix(pal.accent, '#000000', 0.8) : mix(pal.accent, '#FFFFFF', 0.86); ctx.fillRect(0, 0, W, e.H); },
  h: () => FULL,
  draw: (ctx, e) => {
    const { pal } = e; const glow = pal.dark && pal.key !== 'mono' ? mix(pal.accent, '#FFFFFF', 0.3) : pal.dark ? '#D4D4D4' : pal.deep;
    rr(ctx, M + 10, 0, W - 2 * M - 20, FULL, 20); ctx.strokeStyle = alpha(glow, 0.5); ctx.lineWidth = 2; ctx.stroke();
    ctx.font = `600 26px ${SANS}`; const cn = fit(ctx, String(e.competitionName || '').toUpperCase(), 600); const cw = ctx.measureText(cn).width; text(ctx, cn, W / 2, 70, { font: `600 26px ${SANS}`, color: glow, ls: 3 });
    ctx.strokeStyle = alpha(glow, 0.7); ctx.lineWidth = 2; [[M + 60, W / 2 - cw / 2 - 30], [W / 2 + cw / 2 + 30, W - M - 60]].forEach(([a, b]) => { ctx.beginPath(); ctx.moveTo(a, 62); ctx.lineTo(b, 62); ctx.stroke(); });
    const title = String(e.data.rounds?.[0]?.label || 'Knockout').toUpperCase(); const ts = sized(ctx, title, 800, 90, HEAD); text(ctx, ts, W / 2, 170, { font: ctx.font, color: glow });
    drawBracket(ctx, e, { top: 230, bottom: FULL - 50,
      box: (c, x, y, w, h, tie) => { rr(c, x, y, w, h, 18); c.strokeStyle = glow; c.lineWidth = 3; c.stroke();
        tieTeams(tie).forEach(([n, l], k) => { const cy = y + h * (k ? 0.74 : 0.26); if (n && l) crest(c, e.logos[l], n, x + w / 2, cy, Math.min(26, h * 0.16), pal); else { c.font = `800 18px ${SANS}`; wrapLines(c, String(n || 'TBD').toUpperCase(), w - 16, 2).forEach((ln, j) => text(c, ln, x + w / 2, cy + j * 20, { font: `800 18px ${SANS}`, color: pal.ink })); } });
        c.strokeStyle = glow; c.lineWidth = 3; const mx = x + w / 2, my = y + h / 2; c.beginPath(); c.moveTo(mx - 14, my - 10); c.lineTo(mx + 14, my + 10); c.moveTo(mx + 14, my - 10); c.lineTo(mx - 14, my + 10); c.stroke(); },
      connector: (c, x0, y0, x1, y1) => { c.strokeStyle = alpha(glow, 0.8); c.lineWidth = 2; const mx = (x0 + x1) / 2; c.beginPath(); c.moveTo(x0, y0); c.lineTo(mx, y0); c.lineTo(mx, y1); c.lineTo(x1, y1); c.stroke(); },
      center: (c, x, y, w, h, tie) => { rr(c, x, y, w, h, 40); c.strokeStyle = glow; c.lineWidth = 3; c.stroke();
        text(c, 'FINAL', x + w / 2, y + h / 2 + 20, { font: `60px ${HEAD}`, color: glow });
        tieTeams(tie).forEach(([n, l], k) => { if (n && l) crest(c, e.logos[l], n, x + w / 2, y + (k ? h * 0.8 : h * 0.2), 36, pal); }); },
    });
  },
};
/** Left-to-right bracket with team names in pills: decided teams in the accent colour, rounds still to play in white. */
D.bracket_lines = {
  bg: (ctx, e) => { ctx.fillStyle = bgOf(e.pal); ctx.fillRect(0, 0, W, e.H); blob(ctx, W * 0.3, e.H * 0.3, 500, e.pal.accent, e.pal.dark ? 0.18 : 0.1); },
  h: () => FULL,
  draw: (ctx, e) => {
    const { pal } = e; const rounds = e.data.rounds || []; const R = rounds.length || 1;
    text(ctx, 'KNOCKOUT BRACKET', W / 2, 80, { font: `100px ${HEAD}`, color: pal.ink });
    const top = 170, bottom = FULL - 20, colW = (W - 2 * M) / R, first = Math.max(1, rounds[0]?.ties.length || 1); const slot = (bottom - top) / first;
    const ph = Math.min(30, slot * 0.36), pw = colW - 30;
    rounds.forEach((round, r) => {
      const x = M + r * colW; text(ctx, String(round.label || '').toUpperCase(), x + pw / 2, top - 18, { font: `800 ${Math.round(Math.min(22, colW * 0.1))}px ${SANS}`, color: pal.ink });
      round.ties.forEach((tie, t) => {
        const span = slot * 2 ** r, cy = top + span * t + span / 2;
        tieTeams(tie).forEach(([n, , s], k) => {
          const y = cy + (k ? 2 : -ph - 2); const known = !!n && !/^(winner|loser|tbd|tba)/i.test(n);
          rr(ctx, x, y, pw, ph, ph / 2); ctx.fillStyle = known ? pal.accent : pal.panel; ctx.fill();
          const fs = Math.round(ph * 0.55); ctx.font = `800 ${fs}px ${SANS}`;
          text(ctx, fit(ctx, String(n || '').toUpperCase(), pw - 50), x + 16, y + ph * 0.7, { font: `800 ${fs}px ${SANS}`, color: known ? pal.accentInk : pal.panelInk, align: 'left' });
          if (s != null) text(ctx, String(s), x + pw - 12, y + ph * 0.7, { font: `900 ${fs}px ${SANS}`, color: known ? pal.accentInk : pal.panelInk, align: 'right' });
        });
        if (r < R - 1) { const n2 = top + slot * 2 ** (r + 1) * Math.floor(t / 2) + (slot * 2 ** (r + 1)) / 2; ctx.strokeStyle = pal.ink; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(x + pw, cy); ctx.lineTo(x + pw + 15, cy); ctx.lineTo(x + pw + 15, n2); ctx.lineTo(x + colW, n2); ctx.stroke(); }
      });
    });
  },
};

/* ---------- entry point ---------- */
let fontsReady = null;

/* ---- transfers ---- */
function arrowRight(ctx, x, y, len, color) { ctx.strokeStyle = color; ctx.fillStyle = color; ctx.lineWidth = 6; ctx.beginPath(); ctx.moveTo(x - len / 2, y); ctx.lineTo(x + len / 2 - 18, y); ctx.stroke(); poly(ctx, [[x + len / 2, y], [x + len / 2 - 26, y - 16], [x + len / 2 - 26, y + 16]]); ctx.fill(); }
function feePill(ctx, pal, label, amount, cx, y, w = 520) {
  rr(ctx, cx - w / 2, y, w, 96, 18); ctx.fillStyle = pal.accent; ctx.fill();
  text(ctx, String(label || 'FEE').toUpperCase(), cx - w / 2 + 34, y + 58, { font: `800 22px ${SANS}`, color: alpha(pal.accentInk, 0.75), align: 'left', ls: 3 });
  const f = sized(ctx, amount, w - 200, 66, HEAD); text(ctx, f, cx + w / 2 - 34, y + 72, { font: ctx.font, color: pal.accentInk, align: 'right' });
}
/** Transfer poster: player photo, headline (DONE DEAL / TRANSFER BID ...), from-club crest -> to-club crest, fee pill. */
D.deal_poster = {
  bg: (ctx, e) => plainBg(ctx, e, 0.22),
  h: () => FULL,
  draw: (ctx, e) => {
    const { pal } = e; const d = e.data;
    photoPanel(ctx, e.logos[d.photo], d.player, M + 150, 0, W - 2 * M - 300, 400, pal, { fade: ['bottom', 'left', 'right'], teamImg: e.logos[d.to_logo], fadeSize: 0.3 });
    const hl = sized(ctx, String(d.headline || 'DONE DEAL').toUpperCase(), W - 2 * M, 124, HEAD); text(ctx, hl, W / 2, 486, { font: ctx.font, color: pal.accent });
    const nm = sized(ctx, String(d.player || '').toUpperCase(), W - 2 * M, 56, SANS, '900'); text(ctx, nm, W / 2, 552, { font: ctx.font, color: pal.ink });
    if (d.position) { ctx.font = `600 24px ${SANS}`; text(ctx, fit(ctx, d.position, 700), W / 2, 590, { font: `600 24px ${SANS}`, color: pal.sub }); }
    const cy = 690, dx = 250;
    if (d.to) {
      crest(ctx, e.logos[d.from_logo], d.from, W / 2 - dx, cy, 56, pal); crest(ctx, e.logos[d.to_logo], d.to, W / 2 + dx, cy, 56, pal);
      arrowRight(ctx, W / 2, cy, 220, pal.accent);
      ctx.font = `800 26px ${SANS}`; text(ctx, fit(ctx, d.from || '', 360), W / 2 - dx, cy + 96, { font: `800 26px ${SANS}`, color: pal.ink });
      text(ctx, fit(ctx, d.to || '', 360), W / 2 + dx, cy + 96, { font: `800 26px ${SANS}`, color: pal.ink });
    } else {
      crest(ctx, e.logos[d.from_logo], d.from, W / 2, cy, 56, pal);
      ctx.font = `800 26px ${SANS}`; text(ctx, fit(ctx, d.from || '', 700), W / 2, cy + 96, { font: `800 26px ${SANS}`, color: pal.ink });
    }
    if (d.amount) feePill(ctx, pal, d.amount_label, d.amount, W / 2, 812);
    if (d.status) { ctx.font = `600 22px ${SANS}`; text(ctx, fit(ctx, d.status, W - 2 * M), W / 2, 950, { font: `600 22px ${SANS}`, color: pal.sub }); }
  },
};
/** Transfer split: tall photo on the left; headline, player, from / to and the fee on the right. */
D.deal_split = {
  bg: (ctx, e) => plainBg(ctx, e, 0.25),
  h: () => FULL,
  draw: (ctx, e) => {
    const { pal } = e; const d = e.data;
    photoPanel(ctx, e.logos[d.photo], d.player, M, 0, 470, FULL, pal, { fade: ['right', 'bottom'], teamImg: e.logos[d.to_logo], fadeSize: 0.35 });
    const x = 560, w = W - M - x;
    const hl = sized(ctx, String(d.headline || 'DONE DEAL').toUpperCase(), w, 110, HEAD); text(ctx, hl, x, 110, { font: ctx.font, color: pal.accent, align: 'left' });
    ctx.font = `900 44px ${SANS}`; wrapLines(ctx, String(d.player || '').toUpperCase(), w, 2).forEach((l, i) => text(ctx, l, x, 184 + i * 50, { font: `900 44px ${SANS}`, color: pal.ink, align: 'left' }));
    if (d.position) { ctx.font = `600 22px ${SANS}`; text(ctx, fit(ctx, d.position, w), x, 290, { font: `600 22px ${SANS}`, color: pal.sub, align: 'left' }); }
    const row = (label, name, logo, y) => {
      crest(ctx, e.logos[logo], name, x + 46, y, 44, pal);
      text(ctx, label, x + 110, y - 10, { font: `800 18px ${SANS}`, color: pal.sub, align: 'left', ls: 3 });
      ctx.font = `900 30px ${SANS}`; text(ctx, fit(ctx, name || '', w - 120), x + 110, y + 26, { font: `900 30px ${SANS}`, color: pal.ink, align: 'left' });
    };
    row(d.to ? 'FROM' : 'CLUB', d.from, d.from_logo, 400);
    if (d.to) { ctx.strokeStyle = pal.accent; ctx.lineWidth = 5; ctx.beginPath(); ctx.moveTo(x + 46, 456); ctx.lineTo(x + 46, 528); ctx.stroke(); poly(ctx, [[x + 46, 548], [x + 30, 522], [x + 62, 522]]); ctx.fillStyle = pal.accent; ctx.fill();
    row('TO', d.to, d.to_logo, 604); }
    if (d.amount) {
      text(ctx, String(d.amount_label || 'FEE').toUpperCase(), x, 740, { font: `800 22px ${SANS}`, color: pal.sub, align: 'left', ls: 3 });
      const a = sized(ctx, d.amount, w, 130, HEAD); text(ctx, a, x, 860, { font: ctx.font, color: pal.accent, align: 'left' });
    }
    if (d.status) { ctx.font = `600 22px ${SANS}`; wrapLines(ctx, d.status, w, 2).forEach((l, i) => text(ctx, l, x, 912 + i * 28, { font: `600 22px ${SANS}`, color: pal.sub, align: 'left' })); }
  },
};
/** Value board: up to 10 players with crest, club and value (market values, or asking prices for players on the market). */
D.value_board = {
  bg: (ctx, e) => plainBg(ctx, e, 0.18),
  h: (e) => 170 + Math.min(10, (e.data.rows || []).length) * Math.min(80, 780 / Math.max(1, Math.min(10, (e.data.rows || []).length))),
  draw: (ctx, e) => {
    const { pal } = e; const d = e.data; const rows = (d.rows || []).slice(0, 10);
    const t = sized(ctx, String(d.title || 'MARKET VALUES').toUpperCase(), W - 2 * M, 110, HEAD); text(ctx, t, W / 2, 96, { font: ctx.font, color: pal.ink });
    if (d.subtitle) { ctx.font = `600 24px ${SANS}`; text(ctx, fit(ctx, d.subtitle, W - 2 * M), W / 2, 138, { font: `600 24px ${SANS}`, color: pal.accent }); }
    const rh = Math.min(80, 780 / Math.max(1, rows.length));
    rows.forEach((r, i) => {
      const y = 170 + i * rh, x = M + 10, w = W - 2 * M - 20, h = rh - 10, hl = i === 0;
      rr(ctx, x, y, w, h, 12); ctx.fillStyle = hl ? pal.accent : pal.panel; ctx.fill(); const ink = hl ? pal.accentInk : pal.panelInk;
      const fs = Math.round(Math.min(30, h * 0.42));
      text(ctx, String(i + 1), x + 40, y + h / 2 + fs * 0.36, { font: `900 ${fs}px ${SANS}`, color: alpha(ink, 0.6) });
      const cr = Math.min(28, h * 0.4); ctx.beginPath(); ctx.arc(x + 104, y + h / 2, cr + 3, 0, Math.PI * 2); ctx.fillStyle = hl ? alpha(pal.accentInk, 0.15) : (pal.dark ? pal.base : pal.deep); ctx.fill();
      crest(ctx, e.logos[r.team_logo], r.team, x + 104, y + h / 2, cr, pal);
      const vw = 210;
      ctx.font = `900 ${fs}px ${SANS}`; text(ctx, fit(ctx, r.name || '', w - 150 - vw - 30), x + 150, y + h / 2 - (r.team ? fs * 0.05 : -fs * 0.36), { font: `900 ${fs}px ${SANS}`, color: ink, align: 'left' });
      if (r.team) { const ss = Math.round(fs * 0.62); ctx.font = `600 ${ss}px ${SANS}`; text(ctx, fit(ctx, [r.team, r.sub].filter(Boolean).join(' · '), w - 150 - vw - 30), x + 150, y + h / 2 + ss * 1.15, { font: `600 ${ss}px ${SANS}`, color: alpha(ink, 0.7), align: 'left' }); }
      const vs = sized(ctx, r.value_label || String(r.value ?? ''), vw, Math.round(fs * 1.25), HEAD); text(ctx, vs, x + w - 28, y + h / 2 + fs * 0.45, { font: ctx.font, color: hl ? pal.accentInk : (lum(pal.accent) > 0.45 ? pal.panelInk : pal.accent), align: 'right' });
    });
  },
};

/** Splits "558 CC" into ["558", "CC"] so the number and the currency can be drawn in two tones. */
function splitAmount(a) { const m = /^\s*([\d.,]+[kKmM]?)\s*(.*)$/.exec(String(a || '')); return m ? [m[1], m[2]] : [String(a || ''), '']; }
/** Top 5: one wide row per player, photo on the left, big value in the middle with the name under it, crest on the right. */
D.top_five = {
  bg: (ctx, e) => { const { pal } = e; solid(ctx, W, e.H, pal); blob(ctx, W * 0.5, e.H * 0.35, 700, pal.accent, pal.dark ? 0.22 : 0.14); },
  h: () => FULL,
  draw: (ctx, e) => {
    const { pal } = e; const d = e.data; const rows = (d.rows || []).slice(0, 5); const n = Math.max(1, rows.length);
    text(ctx, `TOP ${rows.length}`, W / 2, 64, { font: `900 64px ${SANS}`, color: pal.ink });
    ctx.font = `600 30px ${SANS}`; text(ctx, fit(ctx, String(d.title_line || 'MOST VALUABLE PLAYERS').toUpperCase(), W - 2 * M), W / 2, 108, { font: `600 30px ${SANS}`, color: pal.ink, ls: 3 });
    const top = 140, rh = (FULL - top) / n, gap = 16;
    rows.forEach((r, i) => {
      const y = top + i * rh, h = rh - gap, x = M - 20, w = W - 2 * (M - 20);
      rr(ctx, x, y, w, h, h / 2.6); ctx.fillStyle = pal.dark ? alpha('#000000', 0.38) : alpha(pal.deep, 0.9); ctx.fill();
      ctx.save(); rr(ctx, x, y, w, h, h / 2.6); ctx.clip();
      photoPanel(ctx, e.logos[r.photo], r.name, x, y, Math.min(260, w * 0.27), h, pal, { fade: ['right'], teamImg: e.logos[r.team_logo], fadeSize: 0.45 });
      ctx.restore();
      const cx = W / 2 + 20; const [num, cur] = splitAmount(r.value_label || r.value);
      ctx.font = `${Math.round(h * 0.52)}px ${HEAD}`; const nw = ctx.measureText(num).width; ctx.font = `${Math.round(h * 0.3)}px ${HEAD}`; const cw = cur ? ctx.measureText(` ${cur}`).width : 0;
      const sx = cx - (nw + cw) / 2, by = y + h * 0.58;
      text(ctx, num, sx, by, { font: `${Math.round(h * 0.52)}px ${HEAD}`, color: '#FFFFFF', align: 'left' });
      if (cur) text(ctx, ` ${cur}`, sx + nw, by, { font: `${Math.round(h * 0.3)}px ${HEAD}`, color: pal.accent, align: 'left' });
      ctx.font = `800 ${Math.round(h * 0.15)}px ${SANS}`; text(ctx, fit(ctx, String(r.name || '').toUpperCase(), w * 0.5), cx, y + h * 0.84, { font: `800 ${Math.round(h * 0.15)}px ${SANS}`, color: alpha('#FFFFFF', 0.92), ls: 2 });
      crest(ctx, e.logos[r.team_logo], r.team, x + w - h * 0.62, y + h / 2, h * 0.36, pal);
    });
  },
};
/** Most valuable: crest, surname and value list on a light panel; the No. 1 player's photo fills the right side. */
D.most_valuable = {
  bg: (ctx, e) => { const { pal } = e; ctx.fillStyle = pal.dark ? pal.base : pal.bg; ctx.fillRect(0, 0, W, e.H); },
  h: () => FULL,
  draw: (ctx, e) => {
    const { pal } = e; const d = e.data; const rows = (d.rows || []).slice(0, 10); const lead = rows[0] || {};
    const pw = 600;
    photoPanel(ctx, e.logos[lead.photo], lead.name, pw - 40, 0, W - pw + 40, FULL, pal, { fade: ['left', 'bottom'], teamImg: e.logos[lead.team_logo], fadeSize: 0.25 });
    ctx.save(); poly(ctx, [[0, 0], [pw, 0], [pw - 40, FULL], [0, FULL]]); ctx.fillStyle = '#F6F6F2'; ctx.fill(); ctx.restore();
    const ink = '#111111', val = lum(pal.accent) > 0.45 ? mix(pal.accent, '#000000', 0.5) : pal.accent;
    ctx.font = `900 80px ${SANS}`; wrapLines(ctx, String(d.title || 'MOST VALUABLE').toUpperCase(), pw - 2 * M + 20, 2).forEach((l, i) => text(ctx, l, M, 92 + i * 82, { font: `900 80px ${SANS}`, color: ink, align: 'left' }));
    if (d.subtitle) { ctx.font = `700 22px ${SANS}`; text(ctx, fit(ctx, String(d.subtitle).toUpperCase(), pw - 2 * M), M, 222, { font: `700 22px ${SANS}`, color: val, align: 'left', ls: 2 }); }
    const top = 270, rh = Math.min(72, (FULL - top - 10) / Math.max(1, rows.length));
    rows.forEach((r, i) => {
      const y = top + i * rh + rh / 2;
      ctx.beginPath(); ctx.arc(M + 22, y, 24, 0, Math.PI * 2); ctx.fillStyle = '#1A1A1A'; ctx.fill();
      crest(ctx, e.logos[r.team_logo], r.team, M + 22, y, 22, pal);
      const fs = Math.round(Math.min(36, rh * 0.5));
      ctx.font = `900 ${fs}px ${SANS}`; text(ctx, fit(ctx, (surname(r.name) || String(r.name || '').toUpperCase()), pw - M - 230), M + 66, y + fs * 0.36, { font: `900 ${fs}px ${SANS}`, color: ink, align: 'left' });
      ctx.font = `900 ${fs}px ${SANS}`; text(ctx, r.value_label || String(r.value ?? ''), pw - 70, y + fs * 0.36, { font: `900 ${fs}px ${SANS}`, color: val, align: 'right' });
    });
  },
};
/** Value hero: one player, a huge two-tone value, the label (MARKET VALUE / FEE / BID) and the month. */
D.value_hero = {
  bg: (ctx, e) => plainBg(ctx, e, 0.18),
  h: () => FULL,
  draw: (ctx, e) => {
    const { pal } = e; const d = e.data;
    photoPanel(ctx, e.logos[d.photo], d.player, 0 - M, 0, W, 560, pal, { fade: ['bottom', 'right'], teamImg: e.logos[d.to_logo || d.from_logo], fadeSize: 0.4 });
    const [num, cur] = splitAmount(d.amount);
    ctx.font = `290px ${HEAD}`; const nw = ctx.measureText(num).width; ctx.font = `170px ${HEAD}`; const cw = cur ? ctx.measureText(` ${cur}`).width : 0;
    const total = nw + cw, sc = Math.min(1, (W - 2 * M) / total), sx = W - M - total * sc;
    ctx.save(); ctx.translate(sx, 0); ctx.scale(sc, sc);
    text(ctx, num, 0, 720 / sc, { font: `290px ${HEAD}`, color: pal.accent, align: 'left' });
    if (cur) text(ctx, ` ${cur}`, nw, 720 / sc, { font: `170px ${HEAD}`, color: pal.ink, align: 'left' });
    ctx.restore();
    text(ctx, String(d.amount_label || 'Market value').toUpperCase(), W - M, 800, { font: `800 50px ${SANS}`, color: pal.ink, align: 'right', ls: 3 });
    ctx.fillStyle = pal.line; ctx.fillRect(W - M - 520, 828, 520, 3);
    const when = d.when || new Date().toLocaleDateString('en-GB', { month: 'long', year: 'numeric' });
    ctx.font = `700 30px ${SANS}`; const inW = ctx.measureText('IN').width + 18, wW = ctx.measureText(when.toUpperCase()).width + when.length * 2;
    text(ctx, 'IN', W - M - wW - inW, 878, { font: `700 30px ${SANS}`, color: pal.ink, align: 'left', ls: 2 }); text(ctx, when.toUpperCase(), W - M - wW, 878, { font: `700 30px ${SANS}`, color: pal.accent, align: 'left', ls: 2 });
    ctx.font = `800 30px ${SANS}`; text(ctx, fit(ctx, [d.player, d.to || d.from].filter(Boolean).join(' · ').toUpperCase(), W - 2 * M), W - M, 940, { font: `800 30px ${SANS}`, color: pal.sub, align: 'right' });
  },
};
function ensureFonts() {
  const f = doc()?.fonts; if (!f?.load) return Promise.resolve();
  fontsReady = fontsReady || Promise.all([f.load(`200px "Bebas Neue"`), f.load(`900 40px "DM Sans"`), f.load(`500 40px "DM Sans"`), f.load(`italic 500 40px "DM Sans"`)]).catch(() => {});
  return fontsReady;
}
const KICKER = { full_time: 'Full time', half_time: 'Half time', matchday: 'Match day', results: 'Results', fixtures: 'Fixtures', schedule: 'Schedule', lineup: 'Lineup', squad: 'Squad', table: 'Table', groups: 'Group stage', potm: 'Player of the match', goal: 'Goal', player_stats: 'Player stats', milestone: 'Milestone', leaders: 'Stat leaders', match_stats: 'Match stats', bracket: 'Knockout', transfer: 'Transfer', market_values: 'Transfer market' };

/**
 * Draws one card and returns a PNG blob.
 * kind: full_time | half_time | matchday | results. design: a key from DESIGNS[kind].
 * data: single match { home, away, home_logo, away_logo, home_score, away_score, home_pens, away_pens, goals, round, date, time, venue }
 *       or for results { results: [...], date, round, fixtures? }.
 * opts: { competition, logo, banner, accent, palette, tagline, format, sponsor, qr }
 */
export async function renderTemplateCard(kind, design, data, opts = {}) {
  await ensureFonts();
  const key = designsFor(kind).some(([k]) => k === design) ? design : designsFor(kind)[0][0];
  const d = D[key];
  const format = HEIGHTS[opts.format] ? opts.format : 'post'; const H = HEIGHTS[format];
  const pal = palette(opts.palette || 'skor', opts.accent);
  const c = doc().createElement('canvas'); c.width = W; c.height = H; const ctx = c.getContext('2d');
  const rows = data.results || [];
  const urls = [...new Set([data.home_logo, data.away_logo, data.team_logo, data.opponent_logo, data.from_logo, data.to_logo, ...rows.flatMap((r) => [r.home_logo, r.away_logo]),
    ...(data.matches || []).flatMap((r) => [r.home_logo, r.away_logo]), ...(data.rows || []).map((r) => r.logo), ...(data.groups || []).flatMap((g) => g.rows.map((r) => r.logo)), data.photo, data.team_logo,
    ...(data.rows || []).flatMap((r) => [r.photo, r.team_logo]), ...(data.rounds || []).flatMap((rd) => rd.ties.flatMap((t) => [t.home_logo, t.away_logo]))].filter(Boolean))];
  const [logo, banner, home, away, ...list] = await Promise.all([loadImage(opts.logo, 3000), loadImage(opts.banner, 4000), loadImage(data.home_logo), loadImage(data.away_logo), ...urls.map((u) => loadImage(u))]);
  const env = { competitionName: opts.competition, sponsor: opts.sponsor, pal, m: data, data, img: { logo, banner, home, away }, logos: Object.fromEntries(urls.map((u, i) => [u, list[i]])), kind, H,
    tagline: opts.tagline === undefined ? DEFAULT_TAGLINES[kind] : String(opts.tagline || '').slice(0, 80) };
  d.bg(ctx, env);
  ctx.save();
  if (format === 'story') ctx.translate(0, Math.round((H - FH) / 2) - 40);
  else if (format === 'square') { const s = H / FH; ctx.translate((W - W * s) / 2, 0); ctx.scale(s, s); }
  const kicker = [KICKER[kind], data.round].filter(Boolean).join(' · ');
  const right = kind === 'matchday' ? fmtDate(data.date) : kind === 'results' ? fmtDate(data.date) : fmtDate(data.date);
  await header(ctx, pal, { kicker, competition: opts.competition || 'SKOR Africa', logo, right });
  const h = Math.min(d.h(env), BOTTOM - TOP);
  ctx.save(); ctx.translate(0, TOP + Math.max(0, (BOTTOM - TOP - h) / 2)); d.draw(ctx, env); ctx.restore();
  await footer(ctx, pal, { sponsor: opts.sponsor, qr: opts.qr, story: format === 'story' });
  ctx.restore();
  return new Promise((resolve) => c.toBlob((b) => resolve(b), 'image/png'));
}
