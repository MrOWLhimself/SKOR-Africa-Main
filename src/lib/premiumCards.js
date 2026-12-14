// SKOR premium share cards (admin only): photo lineups, fixture posters, match posters, full-time bars, qualified grid.
// Drawn on the device with canvas at 1080x1350. Colours come from the Card Studio palette (palette() in cardTemplates.js),
// so every design follows the SKOR brand palettes. Photos an admin picks for a card are read on this device only
// (object URLs) and are never uploaded or saved.

import { palette as paletteOf } from '@/lib/cardTemplates';

const W = 1080, H = 1350, M = 72;
const HEAD = '"Bebas Neue", Impact, "Arial Narrow", sans-serif', SANS = '"DM Sans", Inter, Arial, sans-serif', SERIF = '"Playfair Display", Georgia, serif';
const T = { display: 132, title: 88, h1: 64, h2: 44, h3: 32, body: 26, small: 22, label: 18 };
const CONTENT_TOP = 150, CONTENT_BOTTOM = H - 112;
const doc = () => globalThis.document;

export const PREMIUM_DESIGNS = {
  lineup: [['xi_tiles', 'Starting XI · Tiles'], ['xi_grid', 'Team XI · Grid'], ['xi_night', 'Starting · Night'], ['xi_pitch', 'Line-up · Pitch']],
  fixtures: [['fx_hero', 'Fixtures · Hero photo'], ['fx_cards', 'Fixtures · Cards'], ['fx_band', 'Fixtures · Run-in'], ['fx_backdrop', 'Fixtures · Backdrop']],
  match: [['match_stage', 'Match · Stage'], ['next_match', 'Next match']],
  results: [['ft_bars', 'Full time · Bars']],
  qualified: [['qualified', 'Qualified']],
};
/** Designs that show a photo the admin picks on this device (hero or background). */
export const PHOTO_DESIGNS = { xi_grid: 'Background photo', xi_pitch: 'Background photo', fx_hero: 'Hero photo', fx_cards: 'Hero photo', fx_band: 'Top photo', fx_backdrop: 'Background photo', qualified: 'Team photo' };

/* ---------- colour ---------- */
const rgb = (h) => { const x = String(h || '#000000').replace('#', ''); const f = x.length === 3 ? x.split('').map((c) => c + c).join('') : x.padEnd(6, '0'); return [0, 2, 4].map((i) => parseInt(f.slice(i, i + 2), 16) || 0); };
const alpha = (h, a) => { const [r, g, b] = rgb(h); return `rgba(${r},${g},${b},${a})`; };
const mix = (a, b, t) => { const x = rgb(a), y = rgb(b); return `#${x.map((v, i) => Math.round(v + (y[i] - v) * t).toString(16).padStart(2, '0')).join('')}`; };
const lum = (h) => { const [r, g, b] = rgb(h).map((v) => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const onColor = (h) => (lum(h) > 0.45 ? '#0A0F0B' : '#FFFFFF');

/** Drawing tokens from a Card Studio palette. */
export function premiumTokens(key, accent) {
  const p = paletteOf(key || 'skor', accent);
  const dark = !!p.dark;
  return {
    dark, bg: p.bg, deep: p.bg2, acc: p.accent, accInk: p.accentInk, box: p.box, boxInk: p.boxInk, boxText: onColor(p.box),
    panel: dark ? mix(p.bg, '#FFFFFF', 0.05) : '#FFFFFF', panel2: dark ? mix(p.bg, '#FFFFFF', 0.09) : mix(p.bg, '#000000', 0.05),
    line: dark ? 'rgba(255,255,255,.10)' : 'rgba(10,15,11,.12)', ink: dark ? '#FFFFFF' : p.ink, sub: dark ? 'rgba(255,255,255,.62)' : p.sub, faint: dark ? 'rgba(255,255,255,.06)' : 'rgba(10,15,11,.05)',
    paper: dark ? '#F4F6F1' : '#FFFFFF', paperInk: '#0A0F0B', paperSub: 'rgba(10,15,11,.6)', pitchTop: dark ? mix(p.bg2, '#000000', 0.15) : mix(p.bg2, '#FFFFFF', 0.2), pitchBot: dark ? mix(p.bg2, '#FFFFFF', 0.04) : p.bg2,
  };
}

/* ---------- text and shapes ---------- */
function rr(ctx, x, y, w, h, r) { const q = Math.min(r, w / 2, h / 2); ctx.beginPath(); ctx.moveTo(x + q, y); ctx.arcTo(x + w, y, x + w, y + h, q); ctx.arcTo(x + w, y + h, x, y + h, q); ctx.arcTo(x, y + h, x, y, q); ctx.arcTo(x, y, x + w, y, q); ctx.closePath(); }
const spacing = (ctx, px) => { if ('letterSpacing' in ctx) ctx.letterSpacing = `${px}px`; };
function size(ctx, t, max, px, fam, wt = '') { let s = px; do { ctx.font = `${wt} ${s}px ${fam}`.trim(); } while (ctx.measureText(t).width > max && --s > px * 0.5); return s; }
function txt(ctx, t, x, y, font, color, align = 'left', ls = 0) { ctx.font = font; ctx.fillStyle = color; ctx.textAlign = align; spacing(ctx, ls); ctx.fillText(String(t ?? ''), x, y); spacing(ctx, 0); }
function clip(ctx, t, max) { let s = String(t ?? ''); while (s.length > 3 && ctx.measureText(s).width > max) s = `${s.slice(0, -2)}…`; return s; }
/** Shrinks text (to half size at most, then shortens it) so it fits max. */
function tfit(ctx, t, x, y, max, px, fam, wt, color, align = 'left', ls = 0) { spacing(ctx, ls); const s = size(ctx, String(t ?? ''), max, px, fam, wt); const c = clip(ctx, String(t ?? ''), max); spacing(ctx, 0); txt(ctx, c, x, y, `${wt} ${s}px ${fam}`.trim(), color, align, ls); return s; }
function label(ctx, t, x, y, color, align = 'left', px = T.label) { ctx.font = `800 ${px}px ${SANS}`; spacing(ctx, 3); const s = clip(ctx, String(t ?? '').toUpperCase(), W - 2 * M); spacing(ctx, 0); txt(ctx, s, x, y, `800 ${px}px ${SANS}`, color, align, 3); }
const words = (n) => String(n || '').trim().split(/\s+/).filter(Boolean);
const surname = (n) => { const p = words(n); return p[p.length - 1] || ''; };
const first = (n) => { const p = words(n); return p.length > 1 ? p[0] : ''; };
const cap = (s) => String(s || '').toLowerCase().replace(/(^|[\s'-])\p{L}/gu, (c) => c.toUpperCase());
const shortName = (n) => (first(n) ? `${first(n)[0]}. ` : '') + cap(surname(n));
const day = (d) => { if (!d) return ''; const x = new Date(`${String(d).slice(0, 10)}T12:00:00`); return Number.isNaN(x.getTime()) ? '' : x; };
export const fmtDay = (d) => { const x = day(d); return x ? x.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' }) : ''; };
export const fmtLong = (d) => { const x = day(d); return x ? x.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' }) : ''; };
export const fmtTime = (t) => (t ? String(t).slice(0, 5) : 'TBC');
function wrap(ctx, text, max) { const out = ['']; for (const w of String(text).split(' ')) { const t = out[out.length - 1] ? `${out[out.length - 1]} ${w}` : w; if (ctx.measureText(t).width <= max) out[out.length - 1] = t; else out.push(w); } return out; }

/* ---------- images ---------- */
const imgCache = new Map();
function loadImage(src, ms = 6000) {
  if (!src) return Promise.resolve(null);
  if (imgCache.has(src)) return imgCache.get(src);
  const p = new Promise((resolve) => {
    const img = new globalThis.Image(); if (!String(src).startsWith('blob:') && !String(src).startsWith('data:')) img.crossOrigin = 'anonymous';
    const t = globalThis.setTimeout(() => resolve(null), ms);
    img.onload = () => { globalThis.clearTimeout(t); resolve(img); };
    img.onerror = () => { globalThis.clearTimeout(t); resolve(null); };
    img.src = src;
  }).then((img) => { if (!img) imgCache.delete(src); return img; });
  imgCache.set(src, p); if (imgCache.size > 300) imgCache.delete(imgCache.keys().next().value);
  return p;
}
/** Player photo: fills the box, top-weighted for portraits. adj = { z: zoom 1-2.5, x: 0-1 left-right, y: 0-1 top-bottom }. */
function photo(ctx, img, x, y, w, h, { adj, grade = 'saturate(.92) contrast(1.05)' } = {}) {
  if (!img) return false;
  const z = Math.max(1, Math.min(3, adj?.z ?? (img.height > img.width * 1.15 ? 1.2 : 1)));
  const s = Math.max(w / img.width, h / img.height) * z, dw = img.width * s, dh = img.height * s;
  const fx = adj?.x ?? 0.5, fy = adj?.y ?? 0.12;
  const dx = x - (dw - w) * fx, dy = y - (dh - h) * fy;
  ctx.save(); ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip(); ctx.filter = grade; ctx.drawImage(img, dx, dy, dw, dh); ctx.filter = 'none'; ctx.restore(); return true;
}
function cover(ctx, img, x, y, w, h, fx = 0.5, fy = 0.5, filter = 'none') { if (!img) return; const s = Math.max(w / img.width, h / img.height); const dw = img.width * s, dh = img.height * s; ctx.save(); ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip(); ctx.filter = filter; ctx.drawImage(img, x - (dw - w) * fx, y - (dh - h) * fy, dw, dh); ctx.filter = 'none'; ctx.restore(); }
function silhouette(ctx, x, y, w, h, bg, fg) {
  ctx.save(); ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip(); ctx.fillStyle = bg; ctx.fillRect(x, y, w, h); ctx.fillStyle = fg; const cx = x + w / 2;
  ctx.beginPath(); ctx.arc(cx, y + h * 0.42, w * 0.17, 0, 7); ctx.fill(); ctx.beginPath(); ctx.ellipse(cx, y + h * 1.02, w * 0.38, h * 0.36, 0, 0, 7); ctx.fill(); ctx.restore();
}
export function initials(name) {
  const ws = String(name || '').replace(/\b(fc|fa|sc|football club)\b/gi, '').trim().split(/\s+/).filter(Boolean);
  const num = ws.find((w) => /\d/.test(w)); if (num) return num.replace(/[^a-z0-9]/gi, '').slice(0, 4).toUpperCase() || '?';
  return ws.map((w) => w[0]).join('').slice(0, 3).toUpperCase() || '?';
}
/** Crest: the real logo on a white disc, or a shield monogram in the palette colours. */
function crest(ctx, k, img, name, cx, cy, s, { lbl, onPaper } = {}) {
  if (img) { ctx.save(); ctx.beginPath(); ctx.arc(cx, cy, s / 2, 0, 7); ctx.fillStyle = '#FFFFFF'; ctx.fill(); ctx.clip(); const q = Math.min((s * 0.86) / img.width, (s * 0.86) / img.height); ctx.drawImage(img, cx - (img.width * q) / 2, cy - (img.height * q) / 2, img.width * q, img.height * q); ctx.restore(); return; }
  const boxy = onPaper || !k.dark; const fill = boxy ? k.box : k.panel2, ink = boxy ? k.boxInk : k.acc;
  const w = s * 0.82, h = s; ctx.save(); ctx.translate(cx - w / 2, cy - h / 2);
  ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(w, 0); ctx.lineTo(w, h * 0.56); ctx.quadraticCurveTo(w, h * 0.86, w / 2, h); ctx.quadraticCurveTo(0, h * 0.86, 0, h * 0.56); ctx.closePath();
  ctx.fillStyle = fill; ctx.fill(); ctx.lineWidth = Math.max(2, s * 0.035); ctx.strokeStyle = ink; ctx.stroke();
  const ini = lbl || initials(name); ctx.font = `${Math.round(s * (ini.length > 3 ? 0.24 : ini.length > 2 ? 0.3 : 0.38))}px ${HEAD}`; ctx.fillStyle = ink; ctx.textAlign = 'center'; ctx.fillText(ini, w / 2, h * 0.6); ctx.restore();
}
function grain(ctx, a = 0.03) { try { const id = ctx.getImageData(0, 0, W, H), d = id.data; for (let i = 0; i < d.length; i += 4) { const n = (Math.random() - 0.5) * 255 * a; d[i] += n; d[i + 1] += n; d[i + 2] += n; } ctx.putImageData(id, 0, 0); } catch { /* a photo without CORS headers taints the canvas: skip grain */ } }
function glow(ctx, k, x, y, r, a) { const g = ctx.createRadialGradient(x, y, 0, x, y, r); g.addColorStop(0, alpha(k.acc, a)); g.addColorStop(1, alpha(k.acc, 0)); ctx.fillStyle = g; ctx.fillRect(x - r, y - r, r * 2, r * 2); }
function brandBg(ctx, k) { const g = ctx.createLinearGradient(0, 0, 0, H); g.addColorStop(0, k.deep); g.addColorStop(0.55, k.bg); g.addColorStop(1, k.bg); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H); glow(ctx, k, W - 120, 160, 520, k.dark ? 0.1 : 0.16); }
function shade(ctx, y0, y1, from, to) { const g = ctx.createLinearGradient(0, y0, 0, y1); g.addColorStop(0, from); g.addColorStop(1, to); ctx.fillStyle = g; ctx.fillRect(0, y0, W, y1 - y0); }

/** Groups starters into formation rows (GK, DEF, MID, FWD). Without positions, splits outfield players evenly. */
export function lineupRows(starters) {
  const cls = (p) => { const s = String(p.position || '').toLowerCase(); return p.gk || /keep|^gk$/.test(s) ? 0 : /def|back|^cb|^lb|^rb/.test(s) ? 1 : /mid|^cm|^dm|^am/.test(s) ? 2 : /for|strik|wing|att|^st|^cf/.test(s) ? 3 : -1; };
  const known = starters.filter((p) => cls(p) >= 0).length;
  const gk = starters.filter((p) => cls(p) === 0); const out = starters.filter((p) => cls(p) !== 0);
  let rows;
  if (known - gk.length >= Math.ceil(out.length / 2)) { rows = [gk, [], [], []]; out.forEach((p) => rows[Math.max(1, cls(p) < 0 ? 2 : cls(p))].push(p)); }
  else { const n = out.length, r = n <= 4 ? 1 : n <= 7 ? 2 : 3; rows = [gk]; let i = 0; for (let k = 0; k < r; k += 1) { const take = Math.round((n - i) / (r - k)); rows.push(out.slice(i, i + take)); i += take; } }
  return rows.flatMap((row) => (row.length > 5 ? [row.slice(0, Math.ceil(row.length / 2)), row.slice(Math.ceil(row.length / 2))] : [row])).filter((r) => r.length);
}

/* ---------- shared header and footer ---------- */
function header(ctx, e, kicker, { onPaper } = {}) {
  const { k } = e;
  crest(ctx, k, e.compImg, e.competition, M + 28, 92, 56, { lbl: e.compLabel });
  tfit(ctx, e.competition, M + 72, e.season ? 88 : 100, 560, T.small, SANS, 800, onPaper ? k.paperInk : k.ink);
  if (e.season) txt(ctx, clip(ctx, e.season, 560), M + 72, 116, `500 ${T.label}px ${SANS}`, k.sub);
  if (kicker) label(ctx, kicker, W - M, 100, k.dark ? k.acc : k.ink, 'right');
}
function footer(ctx, e) {
  const { k } = e;
  ctx.fillStyle = k.line; ctx.fillRect(M, H - 104, W - 2 * M, 1);
  if (e.sponsor) { label(ctx, 'Presented by', M, H - 56, k.sub); ctx.font = `800 ${T.label}px ${SANS}`; spacing(ctx, 3); const w = ctx.measureText('PRESENTED BY').width; spacing(ctx, 0); tfit(ctx, e.sponsor, M + w + 18, H - 55, 520 - w, T.small, SANS, 800, k.ink); }
  label(ctx, 'skor.africa', W - M, H - 56, k.dark ? k.acc : k.ink, 'right');
}
const benchText = (e) => e.bench.map((p) => shortName(p.name)).join(' · ');
const matchLine = (e) => [e.round, fmtDay(e.date), e.time ? fmtTime(e.time) : ''].filter(Boolean).join(' · ');
function vsLine(ctx, e, y) { const { k } = e; tfit(ctx, `${e.teamName}  vs  ${e.opponent}`, M, y, 640, T.body, SANS, 600, k.ink); txt(ctx, matchLine(e), M, y + 36, `500 ${T.label + 2}px ${SANS}`, k.sub); }

const D = {};

// 1. Starting XI · Tiles. Formation of photo tiles with accent name plates.
D.xi_tiles = (ctx, e) => {
  const { k } = e; brandBg(ctx, k); header(ctx, e, `Starting ${e.starters.length}`);
  txt(ctx, 'STARTING', M, 260, `${T.title}px ${HEAD}`, k.ink, 'left', 2); ctx.font = `${T.title}px ${HEAD}`; spacing(ctx, 2); const sw = ctx.measureText('STARTING ').width; spacing(ctx, 0);
  txt(ctx, e.starters.length === 11 ? 'XI' : String(e.starters.length), M + sw, 260, `${T.title}px ${HEAD}`, k.acc, 'left', 2);
  vsLine(ctx, e, 304);
  crest(ctx, k, e.homeImg, e.teamName, W - M - 180, 250, 96); txt(ctx, 'VS', W - M - 112, 262, `700 ${T.label}px ${SANS}`, k.sub, 'center'); crest(ctx, k, e.oppImg, e.opponent, W - M - 44, 250, 96);
  const rows = lineupRows(e.starters); const maxN = Math.max(1, ...rows.map((r) => r.length));
  const gap = 16, top = 360, bottom = e.bench.length ? 1092 : 1200, plate = 44;
  const th = Math.min(230, (bottom - top - (rows.length - 1) * gap) / Math.max(1, rows.length)); const tw = Math.min(230, Math.round(th * 0.98), (W - 2 * M - (maxN - 1) * gap) / maxN);
  const y0 = top + Math.max(0, (bottom - top - (rows.length * th + (rows.length - 1) * gap)) / 2);
  rows.forEach((row, ri) => {
    const y = y0 + ri * (th + gap); let x = (W - (row.length * tw + (row.length - 1) * gap)) / 2;
    row.forEach((p) => {
      ctx.save(); rr(ctx, x, y, tw, th, 14); ctx.clip();
      if (!photo(ctx, e.photos[p.id], x, y, tw, th - plate, { adj: e.adj[p.id] })) silhouette(ctx, x, y, tw, th - plate, k.panel2, alpha(k.ink, 0.1));
      ctx.fillStyle = k.acc; ctx.fillRect(x, y + th - plate, tw, plate);
      tfit(ctx, surname(p.name).toUpperCase(), x + tw / 2, y + th - 12, tw - (p.captain ? 44 : 16), 30, HEAD, '', k.accInk, 'center', 1);
      if (p.number != null && p.number !== '') { ctx.fillStyle = k.box; ctx.fillRect(x + 10, y + 10, 44, 30); txt(ctx, String(p.number), x + 32, y + 32, `800 ${T.label}px ${SANS}`, k.boxInk, 'center'); }
      if (p.captain) { ctx.fillStyle = k.accInk; ctx.beginPath(); ctx.arc(x + tw - 22, y + th - 22, 13, 0, 7); ctx.fill(); txt(ctx, 'C', x + tw - 22, y + th - 15, `900 16px ${SANS}`, k.acc, 'center'); }
      ctx.restore(); x += tw + gap;
    });
  });
  if (e.bench.length) {
    ctx.fillStyle = k.panel; rr(ctx, M, 1110, W - 2 * M, 110, 16); ctx.fill(); label(ctx, 'Substitutes', M + 28, 1150, k.dark ? k.acc : k.ink);
    ctx.font = `500 ${T.label + 2}px ${SANS}`; wrap(ctx, benchText(e), W - 2 * M - 56).slice(0, 2).forEach((l, i) => txt(ctx, l, M + 28, 1184 + i * 28, `500 ${T.label + 2}px ${SANS}`, k.ink));
  }
  footer(ctx, e);
};

// 2. Team XI · Grid. Serif headline, light panel of numbered tiles, bench in the last tile.
D.xi_grid = (ctx, e) => {
  const { k } = e; brandBg(ctx, k);
  if (e.bgImg) { cover(ctx, e.bgImg, 0, 0, W, H, 0.5, 0.5, k.dark ? 'grayscale(1) brightness(.35)' : 'grayscale(1) brightness(1.15) opacity(.35)'); ctx.fillStyle = alpha(k.deep, k.dark ? 0.55 : 0.6); ctx.fillRect(0, 0, W, H); }
  header(ctx, e, e.round);
  const head = e.teamShort || e.teamName; ctx.textAlign = 'left'; const hs = size(ctx, `${head} XI`, W - 2 * M - 220, T.title, SERIF, '700'); ctx.fillStyle = k.ink; ctx.fillText(head, M, 262); const cw = ctx.measureText(`${head} `).width; ctx.font = `italic 400 ${hs}px ${SERIF}`; ctx.fillStyle = k.dark ? k.acc : k.ink; ctx.fillText('XI', M + cw, 262);
  tfit(ctx, [`vs ${e.opponent}`, fmtDay(e.date), e.time ? fmtTime(e.time) : ''].filter(Boolean).join(' · '), M, 306, W - 2 * M - 220, T.body - 2, SANS, 500, k.sub);
  crest(ctx, k, e.homeImg, e.teamName, W - M - 150, 236, 84); crest(ctx, k, e.oppImg, e.opponent, W - M - 42, 236, 84);
  const px = M, py = 350, pw = W - 2 * M, cols = 4, tw = pw / cols, n = e.starters.length + 1, rowsN = Math.ceil(n / cols), th = Math.min(300, (1210 - py) / rowsN);
  ctx.save(); if (!k.dark) { ctx.shadowColor = 'rgba(10,15,11,.16)'; ctx.shadowBlur = 40; } rr(ctx, px, py, pw, th * rowsN, 22); ctx.fillStyle = k.paper; ctx.fill(); ctx.restore();
  ctx.save(); rr(ctx, px, py, pw, th * rowsN, 22); ctx.clip();
  e.starters.forEach((p, i) => {
    const x = px + (i % cols) * tw, y = py + Math.floor(i / cols) * th;
    if (!photo(ctx, e.photos[p.id], x + 44, y, tw - 44, th, { adj: e.adj[p.id] })) silhouette(ctx, x + 44, y, tw - 44, th, '#E4E7E1', 'rgba(10,15,11,.10)');
    const f = ctx.createLinearGradient(x + 34, 0, x + 96, 0); f.addColorStop(0, k.paper); f.addColorStop(1, alpha(k.paper, 0)); ctx.fillStyle = f; ctx.fillRect(x, y, 96, th); ctx.fillStyle = k.paper; ctx.fillRect(x, y, 40, th);
    const gk = p.gk || /keep/i.test(p.position || ''); ctx.fillStyle = gk ? k.acc : k.box; ctx.fillRect(x + 14, y + 16, 44, 32); txt(ctx, String(p.number ?? '–'), x + 36, y + 39, `800 ${T.label}px ${SANS}`, gk ? k.accInk : k.boxInk, 'center');
    ctx.save(); ctx.translate(x + 44, y + th - 18); ctx.rotate(-Math.PI / 2); const f1 = cap(first(p.name)), l1 = cap(surname(p.name)) + (p.captain ? ' (C)' : '');
    ctx.font = `700 26px ${SERIF}`; const fw = f1 ? ctx.measureText(`${f1} `).width : 0; ctx.font = `italic 400 26px ${SERIF}`; const lw = ctx.measureText(l1).width; const q = Math.min(1, (th - 80) / (fw + lw)); ctx.scale(q, q);
    ctx.textAlign = 'left'; ctx.fillStyle = k.paperInk; ctx.font = `700 26px ${SERIF}`; if (f1) ctx.fillText(f1, 0, 0); ctx.font = `italic 400 26px ${SERIF}`; ctx.fillText(l1, fw, 0); ctx.restore();
    ctx.fillStyle = 'rgba(10,15,11,.08)'; ctx.fillRect(x + tw - 1, y, 1, th); ctx.fillRect(x, y + th - 1, tw, 1);
  });
  const bi = e.starters.length, bx = px + (bi % cols) * tw, by = py + Math.floor(bi / cols) * th; ctx.fillStyle = k.box; ctx.fillRect(bx, by, px + pw - bx, th);
  label(ctx, 'Bench', bx + 22, by + 40, k.boxInk); let ly = by + 74; const lh = Math.min(28, (th - (e.coach ? 150 : 100)) / Math.max(1, e.bench.length));
  e.bench.slice(0, Math.max(1, Math.floor((th - (e.coach ? 130 : 80)) / Math.max(14, lh)))).forEach((p) => { tfit(ctx, shortName(p.name), bx + 22, ly, tw - 40, Math.min(20, lh), SERIF, 'italic 400', k.boxText); ly += lh; });
  if (e.coach) { label(ctx, 'Coach', bx + 22, by + th - 44, alpha(k.boxText, 0.6), 'left', 14); tfit(ctx, e.coach, bx + 22, by + th - 18, tw - 40, 20, SERIF, 'italic 400', k.boxText); }
  ctx.restore(); footer(ctx, e);
};

// 3. Starting · Night. Vertical STARTING, formation tiles lit from behind in the accent.
D.xi_night = (ctx, e) => {
  const { k } = e; ctx.fillStyle = k.bg; ctx.fillRect(0, 0, W, H); glow(ctx, k, 640, 640, 700, 0.06);
  ctx.strokeStyle = k.faint; ctx.lineWidth = 1; for (let x = 0; x < W; x += 54) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke(); }
  header(ctx, e, e.round);
  ctx.save(); ctx.translate(M + 96, 1200); ctx.rotate(-Math.PI / 2); txt(ctx, 'STARTING', 0, 0, `${T.display}px ${HEAD}`, k.acc, 'left', 8); ctx.restore();
  crest(ctx, k, e.homeImg, e.teamName, M + 40, 230, 72); crest(ctx, k, e.oppImg, e.opponent, M + 40, 330, 72); txt(ctx, 'VS', M + 40, 287, `700 16px ${SANS}`, k.sub, 'center');
  const rows = lineupRows(e.starters), left = 300, right = W - M, top = 190, bottom = e.bench.length ? 1060 : 1190, gap = 16, nameH = 40;
  const maxN = Math.max(1, ...rows.map((r) => r.length)); const th = Math.min(200, (bottom - top - rows.length * (nameH + gap)) / Math.max(1, rows.length)); const tw = Math.min(Math.round(th * 0.92), (right - left - (maxN - 1) * gap) / maxN);
  const y0 = top + Math.max(0, (bottom - top - rows.length * (th + nameH + gap)) / 2);
  rows.forEach((row, ri) => {
    const y = y0 + ri * (th + nameH + gap); let x = left + (right - left - (row.length * tw + (row.length - 1) * gap)) / 2;
    row.forEach((p) => {
      ctx.save(); rr(ctx, x, y, tw, th, 12); ctx.clip(); const sp = ctx.createRadialGradient(x + tw / 2, y + th * 0.4, 8, x + tw / 2, y + th * 0.5, tw); sp.addColorStop(0, alpha(k.acc, 0.35)); sp.addColorStop(1, k.panel); ctx.fillStyle = sp; ctx.fillRect(x, y, tw, th);
      if (!photo(ctx, e.photos[p.id], x, y, tw, th, { adj: e.adj[p.id], grade: 'saturate(.85) contrast(1.08) brightness(.95)' })) silhouette(ctx, x, y, tw, th, 'rgba(0,0,0,0)', alpha(k.acc, 0.18)); ctx.restore();
      tfit(ctx, surname(p.name).toUpperCase() + (p.captain ? ' (C)' : ''), x + tw / 2, y + th + 30, tw + 10, T.label + 2, SANS, 700, k.ink, 'center', 1.5);
      x += tw + gap;
    });
  });
  if (e.bench.length) {
    ctx.fillStyle = k.acc; ctx.fillRect(left, 1112, 60, 3); label(ctx, 'Substitutes', left, 1150, k.sub);
    ctx.font = `500 ${T.label + 2}px ${SANS}`; wrap(ctx, benchText(e), right - left).slice(0, 2).forEach((l, i) => txt(ctx, l, left, 1184 + i * 28, `500 ${T.label + 2}px ${SANS}`, k.ink));
  }
  footer(ctx, e);
};

// 4. Line-up · Pitch. Tilted pitch with round photos and position pills.
D.xi_pitch = (ctx, e) => {
  const { k } = e; brandBg(ctx, k);
  if (e.bgImg) { cover(ctx, e.bgImg, 0, 0, W, H, 0.5, 0.4, k.dark ? 'blur(12px) brightness(.35) saturate(.8)' : 'blur(12px) brightness(1.1) saturate(.6) opacity(.4)'); ctx.fillStyle = alpha(k.bg, 0.5); ctx.fillRect(0, 0, W, H); }
  header(ctx, e, e.round);
  tfit(ctx, String(e.teamName).toUpperCase(), W / 2, 262, W - 2 * M, T.title + 12, HEAD, '', k.ink, 'center', 2);
  tfit(ctx, [`Starting ${e.starters.length}`, `vs ${e.opponent}`, fmtDay(e.date)].filter(Boolean).join('  ·  '), W / 2, 306, W - 2 * M, T.body - 2, SANS, 600, k.sub, 'center');
  const top = 350, bot = 1200, tl = 230, bl = M; const xAt = (y) => tl + ((bl - tl) * (y - top)) / (bot - top);
  const pg = ctx.createLinearGradient(0, top, 0, bot); pg.addColorStop(0, k.pitchTop); pg.addColorStop(1, k.pitchBot); ctx.fillStyle = pg; ctx.beginPath(); ctx.moveTo(tl, top); ctx.lineTo(W - tl, top); ctx.lineTo(W - bl, bot); ctx.lineTo(bl, bot); ctx.closePath(); ctx.fill();
  ctx.save(); ctx.clip(); for (let q = 0; q < 10; q += 2) { ctx.fillStyle = k.faint; ctx.fillRect(0, top + ((bot - top) / 10) * q, W, (bot - top) / 10); } ctx.restore();
  ctx.strokeStyle = alpha(k.acc, k.dark ? 0.35 : 0.55); ctx.lineWidth = 2; ctx.stroke(); const mid = top + (bot - top) * 0.48;
  ctx.beginPath(); ctx.moveTo(xAt(mid), mid); ctx.lineTo(W - xAt(mid), mid); ctx.stroke(); ctx.beginPath(); ctx.ellipse(W / 2, mid, 110, 60, 0, 0, 7); ctx.stroke(); ctx.strokeRect(W / 2 - 140, top, 280, 80); ctx.strokeRect(W / 2 - 240, bot - 130, 480, 130);
  const lab = (p) => { const s = String(p.position || '').toLowerCase(); return p.gk || /keep/.test(s) ? 'GK' : /def|back/.test(s) ? 'DF' : /mid/.test(s) ? 'MF' : /for|strik|wing|att/.test(s) ? 'FW' : String(p.number ?? '–'); };
  const rows = lineupRows(e.starters); const ys = rows.map((_, i) => bot - 120 - (rows.length > 1 ? i * ((bot - 120 - (top + 130)) / (rows.length - 1)) : 260));
  rows.forEach((row, ri) => {
    const y = ys[ri], span = W - 2 * xAt(y) - 80, r = Math.min(54, span / row.length / 2 - 8);
    row.forEach((p, i) => {
      const x = row.length === 1 ? W / 2 : xAt(y) + 40 + (span * (i + 0.5)) / row.length;
      ctx.save(); ctx.beginPath(); ctx.arc(x, y - 54, r, 0, 7); ctx.clip(); if (!photo(ctx, e.photos[p.id], x - r, y - 54 - r, r * 2, r * 2, { adj: e.adj[p.id] })) silhouette(ctx, x - r, y - 54 - r, r * 2, r * 2, k.panel2, alpha(k.ink, 0.12)); ctx.restore();
      ctx.lineWidth = 4; ctx.strokeStyle = k.acc; ctx.beginPath(); ctx.arc(x, y - 54, r, 0, 7); ctx.stroke();
      const nm = shortName(p.name) + (p.captain ? ' (C)' : ''); ctx.font = `700 20px ${SANS}`; const w = Math.min(Math.max(120, span / row.length - 12), 220, ctx.measureText(nm).width + 74);
      ctx.fillStyle = k.paper; rr(ctx, x - w / 2, y + 8, w, 40, 20); ctx.fill(); ctx.fillStyle = k.acc; rr(ctx, x - w / 2, y + 8, 46, 40, 20); ctx.fill();
      txt(ctx, lab(p), x - w / 2 + 23, y + 34, `800 16px ${SANS}`, k.accInk, 'center'); tfit(ctx, nm, x - w / 2 + 56, y + 35, w - 66, 20, SANS, 700, k.paperInk, 'left');
    });
  });
  footer(ctx, e);
};

// Fixture row: home name + crest, time pill, away crest + name.
function fixtureRow(ctx, e, f, cx, y, { nameW = 280, crestS = 52, onPaper } = {}) {
  const { k } = e; const ink = onPaper ? k.paperInk : k.ink;
  tfit(ctx, f.home, cx - 128, y + 10, nameW, T.body, SANS, 700, ink, 'right'); crest(ctx, k, e.crest[f.home], f.home, cx - 92, y, crestS, { onPaper });
  const fill = onPaper || !k.dark ? k.box : k.acc, tc = onPaper || !k.dark ? k.boxInk : k.accInk;
  ctx.fillStyle = fill; rr(ctx, cx - 58, y - 30, 116, 60, 10); ctx.fill();
  txt(ctx, f.dateShort, cx, y - 6, `700 16px ${SANS}`, tc, 'center'); txt(ctx, f.time, cx, y + 20, `800 ${T.small}px ${SANS}`, tc, 'center');
  crest(ctx, k, e.crest[f.away], f.away, cx + 92, y, crestS, { onPaper }); tfit(ctx, f.away, cx + 128, y + 10, nameW, T.body, SANS, 700, ink, 'left');
}

// 5. Fixtures · Hero. Photo on the right, fixtures stacked on the left.
D.fx_hero = (ctx, e) => {
  const { k } = e; ctx.fillStyle = k.bg; ctx.fillRect(0, 0, W, H);
  if (e.heroImg) { cover(ctx, e.heroImg, 380, 0, W - 380, H, 0.55, 0.35); const g = ctx.createLinearGradient(380, 0, 700, 0); g.addColorStop(0, k.bg); g.addColorStop(1, alpha(k.bg, 0)); ctx.fillStyle = g; ctx.fillRect(380, 0, 320, H); }
  else brandBg(ctx, k);
  ctx.fillStyle = k.bg; ctx.fillRect(0, 0, 382, H);
  shade(ctx, 0, 220, alpha(k.bg, 0.85), alpha(k.bg, 0)); shade(ctx, H - 220, H, alpha(k.bg, 0), alpha(k.bg, 0.9));
  header(ctx, e, e.stage);
  txt(ctx, 'FIXTURES', M, 250, `${T.title}px ${HEAD}`, k.dark ? k.acc : k.ink, 'left', 2);
  const n = Math.min(5, e.fixtures.length), step = Math.min(220, (1170 - 300) / Math.max(1, n));
  e.fixtures.slice(0, n).forEach((f, i) => {
    const y = 300 + i * step; ctx.fillStyle = alpha(k.panel, 0.9); rr(ctx, M, y, 440, step - 22, 16); ctx.fill(); ctx.fillStyle = k.acc; ctx.fillRect(M, y + 18, 4, step - 58);
    crest(ctx, k, e.crest[f.home], f.home, M + 64, y + 58, 64); txt(ctx, 'v', M + 120, y + 66, `600 ${T.small}px ${SANS}`, k.sub, 'center'); crest(ctx, k, e.crest[f.away], f.away, M + 176, y + 58, 64);
    tfit(ctx, `${f.home}  v  ${f.away}`, M + 32, y + 136, 380, T.small, SANS, 700, k.ink); if (f.venue) tfit(ctx, f.venue, M + 32, y + 166, 380, T.label, SANS, 500, k.sub);
    label(ctx, f.dateShort, M + 408, y + 50, k.dark ? k.acc : k.ink, 'right'); txt(ctx, f.time, M + 408, y + 96, `${T.h2 + 4}px ${HEAD}`, k.ink, 'right', 1);
  });
  footer(ctx, e);
};

// 6. Fixtures · Cards. One fixture per card, photo on the right.
D.fx_cards = (ctx, e) => {
  const { k } = e; brandBg(ctx, k);
  if (e.heroImg) { cover(ctx, e.heroImg, 600, 0, W - 600, H, 0.5, 0.3); const f = ctx.createLinearGradient(600, 0, 860, 0); f.addColorStop(0, k.bg); f.addColorStop(1, alpha(k.bg, 0)); ctx.fillStyle = f; ctx.fillRect(600, 0, 260, H); shade(ctx, H - 300, H, alpha(k.bg, 0), k.bg); shade(ctx, 0, 220, alpha(k.bg, 0.85), alpha(k.bg, 0)); }
  header(ctx, e, e.season);
  label(ctx, e.competitionShort, M, 230, k.sub); tfit(ctx, String(e.stage || 'Fixtures').toUpperCase(), M, 310, 860, T.title, HEAD, '', k.dark ? k.acc : k.ink, 'left', 2); ctx.fillStyle = k.acc; ctx.fillRect(M, 332, 80, 4);
  const n = Math.min(6, e.fixtures.length), ch = 132, gap = 18, cw = 560, y0 = 370 + Math.max(0, (CONTENT_BOTTOM - 40 - 370 - n * (ch + gap)) / 2);
  e.fixtures.slice(0, n).forEach((f, i) => {
    const x = M, y = y0 + i * (ch + gap); ctx.fillStyle = alpha(k.panel, 0.94); rr(ctx, x, y, cw, ch, 16); ctx.fill(); ctx.strokeStyle = k.line; ctx.lineWidth = 1; ctx.stroke();
    [[f.home, 0], [f.away, 1]].forEach(([nm, q]) => { crest(ctx, k, e.crest[nm], nm, x + 44, y + 40 + q * 52, 40); tfit(ctx, nm, x + 80, y + 49 + q * 52, 300, T.small + 2, SANS, 600, k.ink); });
    ctx.fillStyle = k.line; ctx.fillRect(x + cw - 156, y + 22, 1, ch - 44);
    txt(ctx, f.dateShort, x + cw - 78, y + 56, `600 ${T.label}px ${SANS}`, k.sub, 'center'); ctx.fillStyle = k.dark ? k.acc : k.box; rr(ctx, x + cw - 124, y + 72, 92, 38, 9); ctx.fill(); txt(ctx, f.time, x + cw - 78, y + 99, `800 ${T.small}px ${SANS}`, k.dark ? k.accInk : k.boxInk, 'center');
  });
  footer(ctx, e);
};

// 7. Fixtures · Run-in. Photo on top, accent side band with a title, fixture list on a light panel.
D.fx_band = (ctx, e) => {
  const { k } = e; ctx.fillStyle = k.bg; ctx.fillRect(0, 0, W, H);
  const fx = e.fixtures.slice(0, 8), n = Math.max(1, fx.length), rh = Math.max(84, Math.min(100, 600 / n)), ph = 140 + n * rh, px = M + 56, pw = W - 2 * M - 56, py = CONTENT_BOTTOM - 30 - ph;
  if (e.heroImg) { cover(ctx, e.heroImg, 0, 0, W, py + 140, 0.5, 0.3); shade(ctx, py - 260, py + 140, alpha(k.bg, 0), k.bg); shade(ctx, 0, 200, alpha(k.bg, 0.85), alpha(k.bg, 0)); }
  else brandBg(ctx, k);
  header(ctx, e, e.season);
  ctx.save(); ctx.shadowColor = 'rgba(0,0,0,.3)'; ctx.shadowBlur = 40; ctx.fillStyle = k.paper; rr(ctx, px, py, pw, ph, 18); ctx.fill(); ctx.restore();
  ctx.fillStyle = k.acc; rr(ctx, M, py - 36, 100, ph + 36, 18); ctx.fill();
  ctx.save(); ctx.translate(M + 70, py + ph - 26); ctx.rotate(-Math.PI / 2); tfit(ctx, String(e.bandTitle || 'Fixtures').toUpperCase(), 0, 0, ph - 40, 92, HEAD, '', k.accInk, 'left', 3); ctx.restore();
  const cx = px + 50 + (pw - 50) / 2;
  tfit(ctx, e.stage || 'Fixtures', cx, py + 60, pw - 120, T.h3 + 4, SANS, 800, k.paperInk, 'center'); if (e.dateRange) tfit(ctx, e.dateRange, cx, py + 96, pw - 120, T.label + 2, SANS, 500, k.paperSub, 'center');
  fx.forEach((f, i) => { const y = py + 160 + i * rh; fixtureRow(ctx, e, f, cx, y, { nameW: 210, crestS: 44, onPaper: true }); if (i < n - 1) { ctx.fillStyle = 'rgba(10,15,11,.08)'; ctx.fillRect(px + 70, y + rh / 2 - 2, pw - 110, 1); } });
  footer(ctx, e);
};

// 8. Match poster · Stage. Framed single match with a stage tag.
D.match_stage = (ctx, e) => {
  const { k } = e; brandBg(ctx, k); ctx.strokeStyle = k.acc; ctx.lineWidth = 6; ctx.strokeRect(36, 36, W - 72, H - 72);
  const plus = (x, y) => { ctx.fillStyle = k.acc; ctx.fillRect(x - 14, y - 2, 28, 4); ctx.fillRect(x - 2, y - 14, 4, 28); }; [[M + 6, 180], [W - M - 6, 180], [M + 6, H - 180], [W - M - 6, H - 180]].forEach(([x, y]) => plus(x, y));
  header(ctx, e, e.season);
  ctx.fillStyle = k.panel; rr(ctx, 150, 300, W - 300, 700, 24); ctx.fill(); ctx.strokeStyle = k.line; ctx.lineWidth = 1; ctx.stroke();
  label(ctx, e.competitionShort, W / 2, 370, k.sub, 'center');
  crest(ctx, k, e.m.homeImg, e.m.home, 370, 560, 220); crest(ctx, k, e.m.awayImg, e.m.away, W - 370, 560, 220); txt(ctx, 'VS', W / 2, 580, `${T.h1}px ${HEAD}`, k.dark ? k.acc : k.ink, 'center');
  tfit(ctx, String(e.m.home).toUpperCase(), 370, 730, 300, T.h3 + 4, HEAD, '', k.ink, 'center', 1.5); tfit(ctx, String(e.m.away).toUpperCase(), W - 370, 730, 300, T.h3 + 4, HEAD, '', k.ink, 'center', 1.5);
  if (e.m.stage) { ctx.font = `800 ${T.small}px ${SANS}`; spacing(ctx, 4); const st = clip(ctx, String(e.m.stage).toUpperCase(), 560), sw = ctx.measureText(st).width + 72; spacing(ctx, 0); ctx.fillStyle = k.acc; rr(ctx, W / 2 - sw / 2, 840, sw, 56, 8); ctx.fill(); txt(ctx, st, W / 2, 877, `800 ${T.small}px ${SANS}`, k.accInk, 'center', 4); }
  tfit(ctx, [fmtDay(e.m.date), fmtTime(e.m.time)].filter(Boolean).join('  ·  '), W / 2, 1090, W - 2 * M - 80, T.h3, SANS, 700, k.ink, 'center'); if (e.m.venue) tfit(ctx, e.m.venue, W / 2, 1132, W - 2 * M - 80, T.small, SANS, 500, k.sub, 'center');
  footer(ctx, e);
};

// 9. Next match. Boxed title, crests, long date line.
D.next_match = (ctx, e) => {
  const { k } = e; brandBg(ctx, k); header(ctx, e, e.season);
  ctx.fillStyle = k.panel; rr(ctx, M, 200, W - 2 * M, 150, 18); ctx.fill(); ctx.fillStyle = k.acc; ctx.fillRect(M, 200, 8, 150);
  tfit(ctx, String(e.m.label || 'Next match').toUpperCase(), W / 2, 312, W - 2 * M - 60, T.display - 12, HEAD, '', k.ink, 'center', 4);
  crest(ctx, k, e.m.homeImg, e.m.home, 310, 590, 240); crest(ctx, k, e.m.awayImg, e.m.away, W - 310, 590, 240); txt(ctx, 'V', W / 2, 620, `300 ${T.h1 + 20}px ${SANS}`, k.dark ? k.acc : k.ink, 'center');
  tfit(ctx, e.m.home, 310, 770, 330, T.body, SANS, 700, k.ink, 'center'); tfit(ctx, e.m.away, W - 310, 770, 330, T.body, SANS, 700, k.ink, 'center');
  ctx.fillStyle = k.line; ctx.fillRect(M, 860, W - 2 * M, 1);
  tfit(ctx, (fmtLong(e.m.date) || 'Date to be confirmed').toUpperCase(), W / 2, 990, W - 2 * M, T.display - 20, HEAD, '', k.ink, 'center', 2);
  tfit(ctx, [fmtTime(e.m.time), e.m.venue].filter(Boolean).join('  ·  '), W / 2, 1060, W - 2 * M, T.h3 - 2, SANS, 600, k.dark ? k.acc : k.ink, 'center');
  footer(ctx, e);
};

// 10. Full time · Bars. FULL TIME stack and one result bar per match with table positions.
D.ft_bars = (ctx, e) => {
  const { k } = e; brandBg(ctx, k); header(ctx, e, e.matchday);
  const rs = e.results.slice(0, 6), n = Math.max(1, rs.length), bh = 128, gap = 22, total = n * bh + (n - 1) * gap, block = 250 + total, top = CONTENT_TOP + Math.max(40, (CONTENT_BOTTOM - CONTENT_TOP - block) / 2);
  txt(ctx, 'FULL TIME', M, top + 120, `${T.display}px ${HEAD}`, k.ink, 'left', 3); label(ctx, [e.matchday, e.dateLabel].filter(Boolean).join(' · '), M, top + 168, k.dark ? k.acc : k.ink);
  const y0 = top + 250, x = M, w = W - 2 * M, mid = W / 2;
  rs.forEach((r, i) => {
    const y = y0 + i * (bh + gap); ctx.fillStyle = k.panel; rr(ctx, x, y, w, bh, 16); ctx.fill(); ctx.strokeStyle = k.line; ctx.lineWidth = 1; ctx.stroke();
    const hw = r.hs > r.as, aw = r.as > r.hs;
    tfit(ctx, r.home, mid - 110, y + (r.hp ? 58 : 72), 300, T.body + 2, SANS, 700, k.ink, 'right'); if (r.hp) txt(ctx, r.hp, mid - 110, y + 92, `500 ${T.label}px ${SANS}`, k.sub, 'right');
    tfit(ctx, r.away, mid + 110, y + (r.ap ? 58 : 72), 300, T.body + 2, SANS, 700, k.ink, 'left'); if (r.ap) txt(ctx, r.ap, mid + 110, y + 92, `500 ${T.label}px ${SANS}`, k.sub, 'left');
    [[r.hs, mid - 46, hw], [r.as, mid + 46, aw]].forEach(([s, cx, win]) => { ctx.fillStyle = win ? k.acc : k.panel2; rr(ctx, cx - 38, y + 24, 76, 80, 10); ctx.fill(); txt(ctx, String(s ?? 0), cx, y + 88, `${T.h1}px ${HEAD}`, win ? k.accInk : k.ink, 'center'); });
  });
  footer(ctx, e);
};

// 11. Qualified. Crest grid with a team photo.
D.qualified = (ctx, e) => {
  const { k } = e; brandBg(ctx, k); header(ctx, e, e.season);
  txt(ctx, 'Qualified', M, 290, `700 ${T.title + 8}px ${SERIF}`, k.ink); label(ctx, e.qualTitle, M, 338, k.dark ? k.acc : k.ink);
  const tw = 196, th = 196, gx = 20, gy = 20; e.teams.slice(0, 8).forEach((t, i) => {
    const x = M + (i % 2) * (tw + gx), y = 380 + Math.floor(i / 2) * (th + gy); ctx.fillStyle = k.panel; rr(ctx, x, y, tw, th, 16); ctx.fill(); ctx.strokeStyle = k.line; ctx.lineWidth = 1; ctx.stroke();
    crest(ctx, k, e.crest[t], t, x + tw / 2, y + 82, 104); ctx.fillStyle = k.acc; ctx.fillRect(x + tw / 2 - 20, y + 146, 40, 3); tfit(ctx, t, x + tw / 2, y + 178, tw - 24, T.label, SANS, 700, k.ink, 'center');
  });
  const px = M + 2 * tw + gx + 40, pw = W - M - px, py = 380, ph = 4 * th + 3 * gy;
  ctx.save(); rr(ctx, px, py, pw, ph, 20); ctx.clip(); ctx.fillStyle = k.panel2; ctx.fillRect(px, py, pw, ph);
  if (e.heroImg) cover(ctx, e.heroImg, px, py, pw, ph, 0.5, 0.35); else glow(ctx, k, px + pw / 2, py + ph * 0.4, 360, 0.18);
  shade(ctx, py + ph - 300, py + ph, alpha(k.bg, 0), alpha(k.bg, 0.92)); ctx.restore();
  ctx.strokeStyle = k.acc; ctx.lineWidth = 3; rr(ctx, px, py, pw, ph, 20); ctx.stroke();
  tfit(ctx, e.roadTo[0], px + 36, py + ph - 100, pw - 72, T.h1, HEAD, '', k.dark ? k.acc : k.ink, 'left', 2); tfit(ctx, e.roadTo[1], px + 36, py + ph - 40, pw - 72, T.h1, HEAD, '', k.ink, 'left', 2);
  footer(ctx, e);
};

// 12. Fixtures · Backdrop. Photo full bleed under a brand tint, centred list.
D.fx_backdrop = (ctx, e) => {
  const { k } = e; ctx.fillStyle = k.bg; ctx.fillRect(0, 0, W, H);
  if (e.heroImg) cover(ctx, e.heroImg, 0, 0, W, H, 0.5, 0.5, k.dark ? 'grayscale(.4) brightness(.6)' : 'grayscale(.6) brightness(1.1)'); else brandBg(ctx, k);
  ctx.fillStyle = alpha(k.bg, k.dark ? 0.62 : 0.7); ctx.fillRect(0, 0, W, H); const t = ctx.createLinearGradient(0, 0, 0, H); t.addColorStop(0, alpha(k.deep, 0.6)); t.addColorStop(1, alpha(k.bg, 0.85)); ctx.fillStyle = t; ctx.fillRect(0, 0, W, H);
  header(ctx, e, e.season);
  label(ctx, e.stage, W / 2, 230, k.dark ? k.acc : k.ink, 'center'); txt(ctx, 'FIXTURES', W / 2, 360, `${T.display + 28}px ${HEAD}`, k.ink, 'center', 6);
  const fx = e.fixtures.slice(0, 8), n = Math.max(1, fx.length), rh = Math.min(118, (CONTENT_BOTTOM - 60 - 440) / n), y0 = 440 + Math.max(0, (CONTENT_BOTTOM - 60 - 440 - n * rh) / 2) + rh / 2;
  fx.forEach((f, i) => fixtureRow(ctx, e, f, W / 2, y0 + i * rh, { nameW: 300, crestS: 56 }));
  footer(ctx, e);
};

let fontsReady = null;
function ensureFonts() {
  const f = doc()?.fonts; if (!f?.load) return Promise.resolve();
  if (!fontsReady) {
    const faces = globalThis.FontFace ? [['400', 'normal', '400-normal'], ['700', 'normal', '700-normal'], ['400', 'italic', '400-italic']].map(([weight, style, file]) => new globalThis.FontFace('Playfair Display', `url(/fonts/playfair-display-latin-${file}.woff2) format("woff2")`, { weight, style })) : [];
    fontsReady = Promise.all([...faces.map((x) => x.load().then((loaded) => f.add(loaded)).catch(() => {})), f.load(`200px "Bebas Neue"`), f.load(`800 40px "DM Sans"`), f.load(`500 40px "DM Sans"`)]).catch(() => {});
  }
  return fontsReady;
}

/**
 * Draws one premium card and returns a PNG blob.
 * design: a key from PREMIUM_DESIGNS. data: the design's content with image URLs:
 *   common: competition, competitionShort, season, logo, sponsor (name), heroUrl / bgUrl (local object URLs)
 *   lineup: teamName, teamShort, opponent, round, date, time, homeLogo, oppLogo, starters/bench [{ id, name, number, position, gk, captain, photo }], coach, adj { id: { z, x, y } }
 *   fixtures: fixtures [{ home, away, home_logo, away_logo, date, time, venue }], stage, dateRange, bandTitle
 *   match: m { home, away, home_logo, away_logo, stage, label, date, time, venue }
 *   results: results [{ home, away, hs, as, hp, ap }], matchday, dateLabel
 *   qualified: teams [{ name, logo }], qualTitle, roadTo [2]
 * opts: { palette, accent }
 */
export async function renderPremiumCard(design, data, opts = {}) {
  await ensureFonts();
  const draw = D[design]; if (!draw) throw new Error('Unknown design');
  const k = premiumTokens(opts.palette, opts.accent);
  const players = [...(data.starters || []), ...(data.bench || [])];
  const fixtures = (data.fixtures || []).map((f) => ({ ...f, dateShort: fmtDay(f.date), time: fmtTime(f.time) }));
  const teams = (data.teams || []).map((t) => (typeof t === 'string' ? { name: t } : t));
  const crestUrls = Object.fromEntries([...fixtures.flatMap((f) => [[f.home, f.home_logo], [f.away, f.away_logo]]), ...teams.map((t) => [t.name, t.logo])].filter(([n, u]) => n && u));
  const [compImg, homeImg, oppImg, heroImg, bgImg, mHome, mAway, photoList, crestList] = await Promise.all([
    loadImage(data.logo), loadImage(data.homeLogo), loadImage(data.oppLogo), loadImage(data.heroUrl), loadImage(data.bgUrl), loadImage(data.m?.home_logo), loadImage(data.m?.away_logo),
    Promise.all(players.map((p) => loadImage(p.photo))), Promise.all(Object.values(crestUrls).map((u) => loadImage(u))),
  ]);
  const e = {
    k, competition: data.competition || 'Competition', competitionShort: data.competitionShort || data.competition || '', season: data.season || '', compLabel: data.compLabel || initials(data.competition), compImg, sponsor: data.sponsor || '',
    teamName: data.teamName || '', teamShort: data.teamShort || '', opponent: data.opponent || '', round: data.round || '', date: data.date, time: data.time, coach: data.coach || '',
    starters: (data.starters || []).slice(0, 11), bench: (data.bench || []).slice(0, 12), adj: data.adj || {}, photos: Object.fromEntries(players.map((p, i) => [p.id, photoList[i]])), homeImg, oppImg,
    fixtures, crest: Object.fromEntries(Object.keys(crestUrls).map((n, i) => [n, crestList[i]])), stage: data.stage || '', dateRange: data.dateRange || '', bandTitle: data.bandTitle || '', heroImg: heroImg || bgImg, bgImg: bgImg || heroImg,
    m: data.m ? { ...data.m, homeImg: mHome, awayImg: mAway } : null, results: data.results || [], matchday: data.matchday || 'Results', dateLabel: data.dateLabel || '',
    teams: teams.map((t) => t.name), qualTitle: data.qualTitle || '', roadTo: data.roadTo || ['ROAD TO', 'THE FINAL'],
  };
  const c = doc().createElement('canvas'); c.width = W; c.height = H; const ctx = c.getContext('2d', { willReadFrequently: true });
  draw(ctx, e); grain(ctx);
  return new Promise((resolve, reject) => { try { c.toBlob((b) => (b ? resolve(b) : reject(new Error('Could not draw this card'))), 'image/png'); } catch { reject(new Error('A photo blocked the download. Pick it again from this device.')); } });
}
