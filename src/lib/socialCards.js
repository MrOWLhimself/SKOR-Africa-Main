// SKOR social cards: competition graphics for players, clubs, organisers and SKOR's own channels.
// Drawn on the device with canvas. Two formats: "post" 1080x1350 (feed / WhatsApp Status) and "story" 1080x1920.
// Every card carries the competition identity at the top and the SKOR link at the bottom, so each repost markets
// both the competition and SKOR.

import QRCode from 'qrcode';

const W = 1080, POST_H = 1350, STORY_H = 1920, LIME = '#BFFE00', INK = '#071008';
const FONT = 'Inter, Arial, sans-serif';
const doc = () => globalThis.document;

/* ---------- drawing helpers ---------- */
function fit(ctx, text, max) { let t = String(text ?? ''); while (t.length > 3 && ctx.measureText(t).width > max) t = `${t.slice(0, -2)}…`; return t; }
function rr(ctx, x, y, w, h, r) { ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); }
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
function cover(ctx, img, x, y, w, h, focusTop = false) {
  const s = Math.max(w / img.width, h / img.height); const dw = img.width * s, dh = img.height * s;
  ctx.drawImage(img, x + (w - dw) / 2, focusTop ? y : y + (h - dh) / 2, dw, dh);
}
function wrap(ctx, text, max, maxLines = 2) {
  const words = String(text ?? '').split(/\s+/).filter(Boolean); const lines = [];
  for (const w of words) { const last = lines[lines.length - 1]; if (last && ctx.measureText(`${last} ${w}`).width <= max) lines[lines.length - 1] = `${last} ${w}`; else lines.push(w); }
  const kept = lines.slice(0, maxLines); if (lines.length > maxLines) kept[maxLines - 1] = fit(ctx, `${kept[maxLines - 1]} ${lines.slice(maxLines).join(' ')}`, max);
  return kept.map((l) => fit(ctx, l, max));
}
/** Largest font (from sizes) that fits text in max; truncates at the smallest size. */
function shrink(ctx, text, max, sizes = [30, 28, 26, 24, 22], weight = 900) {
  for (const sz of sizes) { ctx.font = `${weight} ${sz}px ${FONT}`; if (ctx.measureText(String(text ?? '')).width <= max) return String(text ?? ''); }
  return fit(ctx, text, max);
}
const blob = (c) => new Promise((resolve) => c.toBlob((b) => resolve(b), 'image/png'));

function background(ctx, H) {
  const base = ctx.createLinearGradient(0, 0, 0, H); base.addColorStop(0, '#0C1710'); base.addColorStop(0.55, '#060A07'); base.addColorStop(1, '#030504');
  ctx.fillStyle = base; ctx.fillRect(0, 0, W, H);
  const stage = ctx.createRadialGradient(W * 0.5, H * 0.22, 0, W * 0.5, H * 0.22, 700); stage.addColorStop(0, 'rgba(191,254,0,.15)'); stage.addColorStop(0.5, 'rgba(120,170,20,.05)'); stage.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = stage; ctx.fillRect(0, 0, W, H);
  const cool = ctx.createRadialGradient(W * 0.95, H * 0.9, 0, W * 0.95, H * 0.9, 640); cool.addColorStop(0, 'rgba(56,189,248,.07)'); cool.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = cool; ctx.fillRect(0, 0, W, H);
  const vig = ctx.createRadialGradient(W / 2, H * 0.45, H * 0.3, W / 2, H * 0.45, H * 0.85); vig.addColorStop(0, 'rgba(0,0,0,0)'); vig.addColorStop(1, 'rgba(0,0,0,.5)');
  ctx.fillStyle = vig; ctx.fillRect(0, 0, W, H);
}

/** Canvas for a format. Content is laid out on a 1080x1350 frame; stories add room above and below. */
function frame(format) {
  const H = format === 'story' ? STORY_H : POST_H;
  const c = doc().createElement('canvas'); c.width = W; c.height = H;
  const ctx = c.getContext('2d'); background(ctx, H);
  const top = format === 'story' ? 250 : 0;
  ctx.translate(0, top);
  return { c, ctx, story: format === 'story' };
}

async function head(ctx, { kicker, competition, logo, sub }) {
  const img = await loadImage(logo, 3000);
  let x = 64;
  if (img) { ctx.save(); rr(ctx, 64, 56, 92, 92, 22); ctx.clip(); ctx.fillStyle = '#FFFFFF'; ctx.fillRect(64, 56, 92, 92); cover(ctx, img, 64, 56, 92, 92); ctx.restore(); x = 176; }
  ctx.textAlign = 'left'; ctx.fillStyle = LIME; ctx.font = `900 26px ${FONT}`; ctx.fillText(String(kicker || '').toUpperCase(), x, 88);
  ctx.fillStyle = '#FFFFFF'; ctx.font = `900 40px ${FONT}`; ctx.fillText(fit(ctx, competition || 'SKOR Africa', W - x - 64), x, 134);
  if (sub) { ctx.textAlign = 'right'; ctx.fillStyle = 'rgba(255,255,255,.55)'; ctx.font = `800 24px ${FONT}`; ctx.fillText(fit(ctx, sub, 300), W - 64, 88); }
}

/** QR code drawn from the module matrix (no image loading), on a white tile. */
function drawQR(ctx, text, x, y, size) {
  let q; try { q = QRCode.create(String(text), { errorCorrectionLevel: 'M' }); } catch { return false; }
  const n = q.modules.size, pad = Math.round(size * 0.07), cell = (size - pad * 2) / n;
  rr(ctx, x, y, size, size, 12); ctx.fillStyle = '#FFFFFF'; ctx.fill();
  ctx.fillStyle = '#000000';
  for (let r = 0; r < n; r += 1) for (let c = 0; c < n; c += 1) if (q.modules.get(r, c)) ctx.fillRect(x + pad + c * cell, y + pad + r * cell, Math.ceil(cell), Math.ceil(cell));
  return true;
}

/** Footer: sponsor (logo + name) or a line on the left; skor.africa and an optional QR code on the right. */
async function foot(ctx, { line, sponsor, story, qr }) {
  const y = POST_H - 70;
  ctx.strokeStyle = 'rgba(255,255,255,.12)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(64, y - 46); ctx.lineTo(W - 64, y - 46); ctx.stroke();
  const logo = sponsor?.logo ? await loadImage(sponsor.logo, 3000) : null;
  let x = 64;
  if (logo) {
    const h = 52, w = Math.min(160, (logo.width / logo.height) * h);
    rr(ctx, 64, y - 34, w + 16, h + 8, 10); ctx.fillStyle = '#FFFFFF'; ctx.fill();
    ctx.drawImage(logo, 72, y - 30, w, h); x = 64 + w + 32;
  }
  ctx.textAlign = 'left';
  if (sponsor?.name) {
    ctx.fillStyle = 'rgba(255,255,255,.5)'; ctx.font = `800 18px ${FONT}`; ctx.fillText('PRESENTED BY', x, y - 12);
    ctx.fillStyle = '#FFFFFF'; ctx.font = `900 26px ${FONT}`; ctx.fillText(fit(ctx, sponsor.name, 420 - (x - 64)), x, y + 18);
  } else { ctx.fillStyle = 'rgba(255,255,255,.62)'; ctx.font = `700 24px ${FONT}`; ctx.fillText(fit(ctx, line || 'Live scores, stats and records', qr ? 470 : 600), 64, y); }
  let right = W - 64;
  if (qr && drawQR(ctx, qr, W - 64 - 92, y - 38, 92)) {
    right = W - 64 - 92 - 18;
    ctx.textAlign = 'right'; ctx.fillStyle = 'rgba(255,255,255,.5)'; ctx.font = `800 16px ${FONT}`; ctx.fillText('SCAN TO OPEN', right, y + 26);
  }
  ctx.textAlign = 'right'; ctx.fillStyle = '#FFFFFF'; ctx.font = `900 38px ${FONT}`; ctx.fillText('skor.africa', right, y + (qr ? -4 : 4));
  if (story) {
    ctx.textAlign = 'center'; ctx.fillStyle = LIME; ctx.font = `900 34px ${FONT}`; ctx.fillText('FOLLOW EVERY MATCH ON SKOR', W / 2, POST_H + 150);
    ctx.fillStyle = 'rgba(255,255,255,.55)'; ctx.font = `700 26px ${FONT}`; ctx.fillText('Live scores · player stats · tables', W / 2, POST_H + 195);
  }
}

/** Team crest: logo in a white disc, or initials. */
function crest(ctx, img, name, cx, cy, r) {
  ctx.save();
  if (img) { ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.closePath(); ctx.fillStyle = '#FFFFFF'; ctx.fill(); ctx.clip(); cover(ctx, img, cx - r, cy - r, r * 2, r * 2); }
  else {
    ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fillStyle = 'rgba(255,255,255,.09)'; ctx.fill();
    ctx.strokeStyle = 'rgba(191,254,0,.45)'; ctx.lineWidth = Math.max(2, r / 18); ctx.stroke();
    ctx.fillStyle = '#FFFFFF'; ctx.textAlign = 'center'; ctx.font = `900 ${Math.round(r * 0.72)}px ${FONT}`; ctx.fillText(initials(name), cx, cy + r * 0.26);
  }
  ctx.restore();
}

/** Player portrait in a rounded panel. No photo: initials on a lime-tinted panel with the team crest. */
function portrait(ctx, img, name, x, y, w, h, r, { teamImg, rank } = {}) {
  ctx.save(); rr(ctx, x, y, w, h, r); ctx.clip();
  if (img) { ctx.fillStyle = '#111'; ctx.fillRect(x, y, w, h); cover(ctx, img, x, y, w, h, true); }
  else {
    const g = ctx.createLinearGradient(x, y, x + w, y + h); g.addColorStop(0, '#1C3320'); g.addColorStop(1, '#0B140D');
    ctx.fillStyle = g; ctx.fillRect(x, y, w, h);
    ctx.fillStyle = 'rgba(191,254,0,.10)'; ctx.beginPath(); ctx.arc(x + w / 2, y + h * 0.42, Math.min(w, h) * 0.34, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,.85)'; ctx.textAlign = 'center'; ctx.font = `900 ${Math.round(Math.min(w, h) * 0.26)}px ${FONT}`; ctx.fillText(initials(name), x + w / 2, y + h * 0.42 + Math.min(w, h) * 0.09);
  }
  const shade = ctx.createLinearGradient(0, y + h * 0.45, 0, y + h); shade.addColorStop(0, 'rgba(0,0,0,0)'); shade.addColorStop(1, 'rgba(0,0,0,.82)');
  ctx.fillStyle = shade; ctx.fillRect(x, y, w, h);
  ctx.restore();
  ctx.strokeStyle = 'rgba(255,255,255,.12)'; ctx.lineWidth = 2; rr(ctx, x, y, w, h, r); ctx.stroke();
  if (teamImg) crest(ctx, teamImg, '', x + w - Math.min(44, w * 0.16) - 12, y + Math.min(44, w * 0.16) + 12, Math.min(44, w * 0.16));
  if (rank != null) {
    const s = Math.min(76, w * 0.3);
    rr(ctx, x + 14, y + 14, s, s, s * 0.28); ctx.fillStyle = rank === 1 ? LIME : 'rgba(0,0,0,.72)'; ctx.fill();
    ctx.fillStyle = rank === 1 ? INK : '#FFFFFF'; ctx.textAlign = 'center'; ctx.font = `900 ${Math.round(s * 0.56)}px ${FONT}`; ctx.fillText(String(rank), x + 14 + s / 2, y + 14 + s * 0.71);
  }
}

const fmtDate = (d, opts = { weekday: 'long', day: 'numeric', month: 'long' }) => { if (!d) return ''; const x = new Date(`${String(d).slice(0, 10)}T12:00:00`); return Number.isNaN(x.getTime()) ? String(d) : x.toLocaleDateString('en-GB', opts); };
const hhmm = (t) => (t ? String(t).slice(0, 5) : 'TBC');

/* ---------- cards ---------- */

/** Matchday fixtures (up to 8 per card). fixtures: [{ home, away, home_logo, away_logo, time, venue }] */
export async function renderFixturesCard({ competition, logo, date, round, fixtures = [], format = 'post', sponsor, qr }) {
  const { c, ctx, story } = frame(format);
  await head(ctx, { kicker: round ? `Fixtures · ${round}` : 'Fixtures', competition, logo });
  ctx.textAlign = 'left'; ctx.fillStyle = '#FFFFFF'; ctx.font = `900 96px ${FONT}`; ctx.fillText(date ? fmtDate(date, { weekday: 'long' }).toUpperCase() : 'MATCHDAY', 64, 280);
  ctx.fillStyle = LIME; ctx.font = `900 40px ${FONT}`; ctx.fillText(date ? fmtDate(date, { day: 'numeric', month: 'long', year: 'numeric' }) : '', 64, 334);
  const list = fixtures.slice(0, 8);
  const imgs = await Promise.all(list.flatMap((f) => [loadImage(f.home_logo, 2500), loadImage(f.away_logo, 2500)]));
  const rowH = Math.min(112, Math.floor(860 / Math.max(1, list.length)));
  list.forEach((f, i) => {
    const y = 380 + i * rowH, h = rowH - 14, mid = y + h / 2;
    rr(ctx, 64, y, W - 128, h, 22); ctx.fillStyle = 'rgba(255,255,255,.055)'; ctx.fill();
    const r = Math.min(30, h * 0.32);
    crest(ctx, imgs[i * 2], f.home, 440, mid, r); crest(ctx, imgs[i * 2 + 1], f.away, 640, mid, r);
    const fsz = h > 80 ? [30, 28, 26, 24, 22] : [26, 24, 22, 20];
    ctx.fillStyle = '#FFFFFF';
    ctx.textAlign = 'right'; ctx.fillText(shrink(ctx, f.home, 300, fsz), 396, mid + 10);
    ctx.textAlign = 'left'; ctx.fillText(shrink(ctx, f.away, 300, fsz), 684, mid + 10);
    rr(ctx, 494, mid - 22, 92, 44, 12); ctx.fillStyle = LIME; ctx.fill();
    ctx.fillStyle = INK; ctx.textAlign = 'center'; ctx.font = `900 24px ${FONT}`; ctx.fillText(hhmm(f.time), 540, mid + 9);
  });
  if (fixtures.length > list.length) { ctx.textAlign = 'center'; ctx.fillStyle = 'rgba(255,255,255,.55)'; ctx.font = `700 26px ${FONT}`; ctx.fillText(`+ ${fixtures.length - list.length} more fixtures`, W / 2, 380 + list.length * rowH + 24); }
  await foot(ctx, { qr, line: list[0]?.venue ? `Venue: ${list[0].venue}` : 'Follow live on SKOR Africa', sponsor, story });
  return blob(c);
}

/** All results of a day (up to 8 per card). results: [{ home, away, home_score, away_score, home_pens, away_pens, home_logo, away_logo }] */
export async function renderResultsCard({ competition, logo, date, round, results = [], format = 'post', sponsor, qr }) {
  const { c, ctx, story } = frame(format);
  await head(ctx, { kicker: round ? `Results · ${round}` : 'Results', competition, logo });
  ctx.textAlign = 'left'; ctx.fillStyle = '#FFFFFF'; ctx.font = `900 96px ${FONT}`; ctx.fillText('FULL TIME', 64, 280);
  ctx.fillStyle = LIME; ctx.font = `900 40px ${FONT}`; ctx.fillText(date ? fmtDate(date) : '', 64, 334);
  const list = results.slice(0, 8);
  const imgs = await Promise.all(list.flatMap((f) => [loadImage(f.home_logo, 2500), loadImage(f.away_logo, 2500)]));
  const rowH = Math.min(112, Math.floor(860 / Math.max(1, list.length)));
  list.forEach((f, i) => {
    const y = 380 + i * rowH, h = rowH - 14, mid = y + h / 2;
    rr(ctx, 64, y, W - 128, h, 22); ctx.fillStyle = 'rgba(255,255,255,.055)'; ctx.fill();
    const hs = Number(f.home_score ?? 0), as = Number(f.away_score ?? 0);
    const hw = hs > as || (hs === as && Number(f.home_pens) > Number(f.away_pens)), aw = as > hs || (hs === as && Number(f.away_pens) > Number(f.home_pens));
    const r = Math.min(30, h * 0.32);
    crest(ctx, imgs[i * 2], f.home, 430, mid, r); crest(ctx, imgs[i * 2 + 1], f.away, 650, mid, r);
    const fsz = h > 80 ? [30, 28, 26, 24, 22] : [26, 24, 22, 20];
    ctx.textAlign = 'right'; ctx.fillStyle = hw ? '#FFFFFF' : 'rgba(255,255,255,.66)'; ctx.fillText(shrink(ctx, f.home, 300, fsz), 386, mid + 10);
    ctx.textAlign = 'left'; ctx.fillStyle = aw ? '#FFFFFF' : 'rgba(255,255,255,.66)'; ctx.fillText(shrink(ctx, f.away, 300, fsz), 694, mid + 10);
    rr(ctx, 474, mid - 26, 132, 52, 14); ctx.fillStyle = '#FFFFFF'; ctx.fill();
    ctx.fillStyle = INK; ctx.textAlign = 'center'; ctx.font = `900 32px ${FONT}`; ctx.fillText(`${hs} - ${as}`, 540, mid + 11);
    if (f.home_pens != null && f.away_pens != null && hs === as) { ctx.fillStyle = LIME; ctx.font = `800 18px ${FONT}`; ctx.fillText(`${f.home_pens}-${f.away_pens} pens`, 540, mid + 44); }
  });
  if (results.length > list.length) { ctx.textAlign = 'center'; ctx.fillStyle = 'rgba(255,255,255,.55)'; ctx.font = `700 26px ${FONT}`; ctx.fillText(`+ ${results.length - list.length} more results`, W / 2, 380 + list.length * rowH + 24); }
  await foot(ctx, { qr, line: 'Match reports and stats on SKOR Africa', sponsor, story });
  return blob(c);
}

/** Player of the match. match: { home, away, home_score, away_score } */
export async function renderMotmCard({ competition, logo, name, team, team_logo, photo, match, date, line, format = 'post', sponsor, qr, title = 'Player of the match' }) {
  const { c, ctx, story } = frame(format);
  await head(ctx, { kicker: title, competition, logo, sub: date ? fmtDate(date, { day: 'numeric', month: 'short' }) : '' });
  const [pImg, tImg] = await Promise.all([loadImage(photo, 4000), loadImage(team_logo, 2500)]);
  portrait(ctx, pImg, name, 64, 184, W - 128, 760, 40, { teamImg: tImg });
  // Title band over the photo
  ctx.textAlign = 'left'; ctx.fillStyle = LIME; ctx.font = `900 30px ${FONT}`; ctx.fillText(String(title).toUpperCase(), 108, 800);
  ctx.fillStyle = '#FFFFFF'; ctx.font = `900 84px ${FONT}`;
  const lines = wrap(ctx, String(name || '').toUpperCase(), W - 216, 2); const sz = lines.length > 1 ? 70 : 84; ctx.font = `900 ${sz}px ${FONT}`;
  wrap(ctx, String(name || '').toUpperCase(), W - 216, 2).forEach((l, i, arr) => ctx.fillText(l, 108, 900 - (arr.length - 1 - i) * sz * 1.02));
  // Match strip
  if (match) {
    rr(ctx, 64, 976, W - 128, 150, 30); ctx.fillStyle = 'rgba(255,255,255,.06)'; ctx.fill();
    ctx.font = `900 34px ${FONT}`; ctx.fillStyle = '#FFFFFF';
    ctx.textAlign = 'right'; ctx.fillText(fit(ctx, match.home, 340), 440, 1064);
    ctx.textAlign = 'left'; ctx.fillText(fit(ctx, match.away, 340), 640, 1064);
    rr(ctx, 470, 1022, 140, 60, 16); ctx.fillStyle = LIME; ctx.fill();
    ctx.fillStyle = INK; ctx.textAlign = 'center'; ctx.font = `900 38px ${FONT}`; ctx.fillText(`${match.home_score ?? 0} - ${match.away_score ?? 0}`, 540, 1065);
    if (team || line) { ctx.fillStyle = 'rgba(255,255,255,.6)'; ctx.font = `700 24px ${FONT}`; ctx.fillText(fit(ctx, [team, line].filter(Boolean).join(' · '), W - 200), 540, 1108); }
  } else if (team || line) {
    ctx.textAlign = 'center'; ctx.fillStyle = 'rgba(255,255,255,.75)'; ctx.font = `800 36px ${FONT}`; ctx.fillText(fit(ctx, [team, line].filter(Boolean).join(' · '), W - 160), W / 2, 1050);
  }
  await foot(ctx, { qr, line: 'Every player has a profile on SKOR', sponsor, story });
  return blob(c);
}

/**
 * Top scorers: the leader in a large portrait, 2nd to 5th in smaller portraits, 6th to 10th as a list.
 * rows: [{ name, team, team_logo, photo, value }] sorted, up to 10.
 */
export async function renderTopScorersCard({ competition, logo, rows = [], unit = 'Goals', title = 'Top scorers', format = 'post', sponsor, qr, updated }) {
  const { c, ctx, story } = frame(format);
  await head(ctx, { kicker: title, competition, logo, sub: updated ? `Updated ${fmtDate(updated, { day: 'numeric', month: 'short' })}` : '' });
  const top = rows.slice(0, 5), rest = rows.slice(5, 10);
  const imgs = await Promise.all(top.map((r) => loadImage(r.photo, 4000)));
  const crests = await Promise.all(top.map((r) => loadImage(r.team_logo, 2500)));
  const u = String(unit).toUpperCase();

  // #1: large portrait with name, team and total.
  const lead = top[0];
  if (lead) {
    rr(ctx, 64, 176, W - 128, 410, 36); ctx.fillStyle = 'rgba(191,254,0,.08)'; ctx.fill();
    ctx.strokeStyle = 'rgba(191,254,0,.35)'; ctx.lineWidth = 3; rr(ctx, 64, 176, W - 128, 410, 36); ctx.stroke();
    portrait(ctx, imgs[0], lead.name, 84, 196, 360, 370, 28, { rank: 1 });
    ctx.textAlign = 'left'; ctx.fillStyle = LIME; ctx.font = `900 26px ${FONT}`; ctx.fillText('LEADING SCORER', 480, 252);
    ctx.fillStyle = '#FFFFFF'; ctx.font = `900 54px ${FONT}`;
    const nl = wrap(ctx, String(lead.name || '').toUpperCase(), 520, 2); nl.forEach((l, i) => ctx.fillText(l, 480, 318 + i * 58));
    const ty = 318 + nl.length * 58 - 8;
    if (crests[0]) crest(ctx, crests[0], lead.team, 498, ty + 4, 18);
    ctx.fillStyle = 'rgba(255,255,255,.65)'; ctx.font = `800 28px ${FONT}`; ctx.fillText(fit(ctx, lead.team || '', crests[0] ? 470 : 500), crests[0] ? 526 : 480, ty + 14);
    ctx.fillStyle = LIME; ctx.font = `900 150px ${FONT}`; ctx.fillText(String(lead.value ?? 0), 476, 552);
    const vw = ctx.measureText(String(lead.value ?? 0)).width;
    ctx.fillStyle = '#FFFFFF'; ctx.font = `900 30px ${FONT}`; ctx.fillText(u, 476 + vw + 18, 548);
  }

  // #2-#5: four portraits.
  const gw = (W - 128 - 3 * 20) / 4, gy = 612, gh = 318;
  top.slice(1).forEach((r, k) => {
    const i = k + 1, x = 64 + k * (gw + 20);
    portrait(ctx, imgs[i], r.name, x, gy, gw, 226, 22, { rank: i + 1, teamImg: crests[i] });
    ctx.textAlign = 'right'; ctx.fillStyle = LIME; ctx.font = `900 54px ${FONT}`; ctx.fillText(String(r.value ?? 0), x + gw - 14, gy + 212);
    ctx.textAlign = 'left'; ctx.fillStyle = '#FFFFFF'; ctx.font = `900 24px ${FONT}`;
    wrap(ctx, r.name, gw - 8, 2).forEach((l, j) => ctx.fillText(l, x + 4, gy + 260 + j * 27));
    ctx.fillStyle = 'rgba(255,255,255,.5)'; ctx.font = `700 18px ${FONT}`; ctx.fillText(fit(ctx, r.team || '', gw - 8), x + 4, gy + 316);
  });

  // #6-#10: list.
  const ly = 958, lh = 54;
  rest.forEach((r, k) => {
    const y = ly + k * lh;
    if (k % 2 === 0) { rr(ctx, 64, y, W - 128, lh - 4, 14); ctx.fillStyle = 'rgba(255,255,255,.045)'; ctx.fill(); }
    ctx.textAlign = 'left'; ctx.fillStyle = 'rgba(255,255,255,.55)'; ctx.font = `900 26px ${FONT}`; ctx.fillText(String(k + 6), 88, y + 35);
    ctx.fillStyle = '#FFFFFF'; ctx.font = `800 27px ${FONT}`; ctx.fillText(fit(ctx, r.name, 440), 140, y + 35);
    ctx.fillStyle = 'rgba(255,255,255,.5)'; ctx.font = `700 22px ${FONT}`; ctx.fillText(fit(ctx, r.team || '', 300), 600, y + 35);
    ctx.textAlign = 'right'; ctx.fillStyle = LIME; ctx.font = `900 30px ${FONT}`; ctx.fillText(String(r.value ?? 0), W - 88, y + 36);
  });
  if (!rest.length && top.length < 2) { ctx.textAlign = 'center'; ctx.fillStyle = 'rgba(255,255,255,.5)'; ctx.font = `700 28px ${FONT}`; ctx.fillText('More scorers appear as goals are recorded', W / 2, 1060); }
  await foot(ctx, { qr, line: `${u.charAt(0)}${u.slice(1).toLowerCase()} from official match records`, sponsor, story });
  return blob(c);
}

/** League or group table. rows: [{ team, logo, played, won, drawn, lost, gd, points }] (sorted). */
export async function renderStandingsCard({ competition, logo, group, rows = [], format = 'post', sponsor, qr, highlight = [], updated }) {
  const { c, ctx, story } = frame(format);
  await head(ctx, { kicker: group ? `Table · ${group}` : 'League table', competition, logo, sub: updated ? `After ${fmtDate(updated, { day: 'numeric', month: 'short' })}` : '' });
  const list = rows.slice(0, 20);
  const crests = await Promise.all(list.map((r) => loadImage(r.logo, 2500)));
  const top = 236, rowH = Math.min(74, Math.floor(1000 / Math.max(6, list.length + 1)));
  const cols = [['P', 640], ['W', 710], ['D', 770], ['L', 830], ['GD', 910], ['PTS', W - 84]];
  ctx.font = `900 22px ${FONT}`; ctx.fillStyle = 'rgba(255,255,255,.45)';
  ctx.textAlign = 'left'; ctx.fillText('#', 84, top); ctx.fillText('TEAM', 190, top);
  ctx.textAlign = 'right'; cols.forEach(([l, x]) => ctx.fillText(l, x, top));
  const fs = rowH >= 64 ? 30 : rowH >= 52 ? 26 : 22;
  list.forEach((r, i) => {
    const y = top + 18 + i * rowH, mid = y + rowH / 2;
    const hl = highlight.includes(r.team_id);
    if (hl || i % 2 === 0) { rr(ctx, 64, y, W - 128, rowH - 6, 14); ctx.fillStyle = hl ? 'rgba(191,254,0,.16)' : 'rgba(255,255,255,.045)'; ctx.fill(); }
    if (i === 0) { ctx.fillStyle = LIME; ctx.fillRect(64, y, 6, rowH - 6); }
    ctx.textAlign = 'left'; ctx.fillStyle = i === 0 ? LIME : 'rgba(255,255,255,.7)'; ctx.font = `900 ${fs}px ${FONT}`; ctx.fillText(String(r.rank || i + 1), 84, mid + fs * 0.32);
    crest(ctx, crests[i], r.team, 150, mid - 3, Math.min(22, rowH * 0.32));
    ctx.fillStyle = '#FFFFFF'; ctx.font = `800 ${fs}px ${FONT}`; ctx.fillText(fit(ctx, r.team, 400), 190, mid + fs * 0.32);
    ctx.textAlign = 'right'; ctx.font = `700 ${fs - 2}px ${FONT}`; ctx.fillStyle = 'rgba(255,255,255,.75)';
    const gd = Number(r.gd ?? 0);
    [r.played, r.won, r.drawn, r.lost, `${gd > 0 ? '+' : ''}${gd}`].forEach((v, j) => ctx.fillText(String(v ?? 0), cols[j][1], mid + fs * 0.32));
    ctx.fillStyle = LIME; ctx.font = `900 ${fs + 2}px ${FONT}`; ctx.fillText(String(r.points ?? 0), W - 84, mid + fs * 0.32);
  });
  if (rows.length > list.length) { ctx.textAlign = 'center'; ctx.fillStyle = 'rgba(255,255,255,.5)'; ctx.font = `700 22px ${FONT}`; ctx.fillText(`Full table on skor.africa`, W / 2, top + 18 + list.length * rowH + 26); }
  await foot(ctx, { qr, line: 'Tables update live from match results', sponsor, story });
  return blob(c);
}

/** Individual award (Golden Boot, Best Goalkeeper, Player of the Tournament…). */
export async function renderAwardWinnerCard({ competition, logo, award, name, team, team_logo, photo, value, season, format = 'post', sponsor, qr }) {
  const { c, ctx, story } = frame(format);
  await head(ctx, { kicker: 'Award', competition, logo, sub: season || '' });
  const [pImg, tImg] = await Promise.all([loadImage(photo, 4000), loadImage(team_logo, 2500)]);
  // Award title
  ctx.textAlign = 'center'; ctx.fillStyle = LIME; ctx.font = `900 64px ${FONT}`;
  const al = wrap(ctx, String(award || 'Award').toUpperCase(), W - 160, 2); const asz = al.length > 1 ? 54 : 64; ctx.font = `900 ${asz}px ${FONT}`;
  al.forEach((l, i) => ctx.fillText(l, W / 2, 248 + i * asz * 1.05));
  const py = 248 + al.length * asz * 1.05 + 10;
  const pw = 560, ph = Math.min(620, 1080 - py - 120);
  // Laurel glow behind the portrait
  const glow = ctx.createRadialGradient(W / 2, py + ph / 2, 40, W / 2, py + ph / 2, 480); glow.addColorStop(0, 'rgba(191,254,0,.22)'); glow.addColorStop(1, 'rgba(191,254,0,0)');
  ctx.fillStyle = glow; ctx.fillRect(0, py - 60, W, ph + 120);
  portrait(ctx, pImg, name, (W - pw) / 2, py, pw, ph, 40, { teamImg: tImg });
  ctx.textAlign = 'center'; ctx.fillStyle = '#FFFFFF'; ctx.font = `900 66px ${FONT}`;
  const nl = wrap(ctx, String(name || '').toUpperCase(), W - 140, 2); const nsz = nl.length > 1 ? 56 : 66; ctx.font = `900 ${nsz}px ${FONT}`;
  nl.forEach((l, i) => ctx.fillText(l, W / 2, py + ph + 74 + i * nsz * 1.04));
  const ty = py + ph + 74 + (nl.length - 1) * nsz * 1.04 + 52;
  ctx.fillStyle = 'rgba(255,255,255,.7)'; ctx.font = `800 32px ${FONT}`; ctx.fillText(fit(ctx, [team, value].filter(Boolean).join(' · '), W - 160), W / 2, ty);
  await foot(ctx, { qr, line: 'Congratulations from SKOR Africa', sponsor, story });
  return blob(c);
}

/** True when an image already has its background removed (transparent corners and edges). */
function hasCutout(img) {
  try {
    const s = 64, cv = doc().createElement('canvas'); cv.width = s; cv.height = s;
    const x = cv.getContext('2d'); x.drawImage(img, 0, 0, s, s);
    const d = x.getImageData(0, 0, s, s).data; let clear = 0, edge = 0;
    for (let i = 0; i < s; i += 1) for (const [px, py] of [[i, 0], [0, i], [s - 1, i]]) { edge += 1; if (d[(py * s + px) * 4 + 3] < 40) clear += 1; }
    return clear / edge > 0.6;
  } catch { return false; }
}
async function loadAwardFonts(weights) {
  if (!globalThis.FontFace || !doc().fonts) return;
  await Promise.all(weights.map(async ([family, file, weight]) => {
    try { const face = new globalThis.FontFace(family, `url(/fonts/${file}-latin-${weight}-normal.woff2)`, { weight: String(weight) }); doc().fonts.add(await face.load()); } catch { /* system font */ }
  }));
}
function spaced(ctx, value, x, y, spacing, align = 'left') {
  const t = String(value ?? '');
  if ('letterSpacing' in ctx) { ctx.letterSpacing = `${spacing}px`; const w = ctx.measureText(t).width; ctx.textAlign = 'left'; ctx.fillText(t, align === 'center' ? x - (w - spacing) / 2 : align === 'right' ? x - w + spacing : x, y); ctx.letterSpacing = '0px'; return; }
  ctx.textAlign = align; ctx.fillText(t, x, y);
}

/**
 * Individual nomination in the SKOR awards style (gold on black, competition colour halo).
 * A photo with a transparent background is drawn as a cut-out that breaks out of the gold frame; an ordinary photo is
 * graded and framed inside it. stats: { appearances, motm, goals } fill the bottom row when no highlight is given.
 */
export async function renderAwardNominationCard({ competition, logo, award, name, team, position, photo, cutout, highlight, stats, accent, format = 'post' }) {
  const M = 'Award Montserrat';
  const [player, crestImg, skor] = await Promise.all([
    loadImage(cutout || photo, 6000), loadImage(logo), loadImage('/icon-192.png'),
    loadAwardFonts([[M, 'montserrat', 200], [M, 'montserrat', 500], [M, 'montserrat', 700]]),
  ]);
  const { c, ctx, story } = frame(format);
  const ink = '#030604', gold = '#E9C57C', top = story ? -250 : 0;
  const tint = /^#[0-9a-f]{6}$/i.test(accent || '') ? accent : '#188F00';
  const rgba = (a) => `rgba(${parseInt(tint.slice(1, 3), 16)},${parseInt(tint.slice(3, 5), 16)},${parseInt(tint.slice(5, 7), 16)},${a})`;
  const font = (weight, size) => `${weight} ${size}px "${M}", Arial, sans-serif`;
  ctx.fillStyle = ink; ctx.fillRect(0, top, W, c.height);
  const halo = ctx.createRadialGradient(540, 640, 30, 540, 660, 620); halo.addColorStop(0, rgba(0.38)); halo.addColorStop(0.6, rgba(0.1)); halo.addColorStop(1, rgba(0));
  ctx.fillStyle = halo; ctx.fillRect(0, 250, W, 900);

  // Name: thin given names over a bold surname, in brushed gold, shrunk to fit the frame width.
  const metal = ctx.createLinearGradient(0, 95, 0, 320);
  metal.addColorStop(0, '#FFF4CF'); metal.addColorStop(0.38, '#F0CF86'); metal.addColorStop(0.62, '#B8893D'); metal.addColorStop(1, '#F6DC96');
  const parts = String(name || '').trim().toUpperCase().split(/\s+/).filter(Boolean);
  const last = parts.length > 1 ? parts.at(-1) : parts[0] || '';
  const first = parts.length > 1 ? parts.slice(0, -1).join(' ') : '';
  const sized = (text, weight, size) => { let s = size; ctx.font = font(weight, s); while (s > 48 && ctx.measureText(text).width > 888) { s -= 4; ctx.font = font(weight, s); } return s; };
  ctx.fillStyle = metal; ctx.textAlign = 'left';
  if (first) { sized(first, 200, 104); ctx.fillText(first, 94, 176); }
  sized(last, 700, 132); ctx.fillText(last, 92, first ? 312 : 290);

  // Gold frame with a warm spotlight and a touch of the competition colour.
  const PX = 96, PY = 420, PW = 888, PH = 690;
  ctx.save(); ctx.shadowColor = 'rgba(233,197,124,.28)'; ctx.shadowBlur = 60; ctx.fillStyle = '#050805'; ctx.fillRect(PX, PY, PW, PH); ctx.restore();
  const spot = ctx.createRadialGradient(PX + PW * 0.72, PY + PH * 0.16, 10, PX + PW * 0.6, PY + PH * 0.4, PW * 0.78);
  spot.addColorStop(0, 'rgba(170,140,90,.92)'); spot.addColorStop(0.42, 'rgba(70,62,44,.72)'); spot.addColorStop(1, 'rgba(8,12,10,.97)');
  ctx.fillStyle = spot; ctx.fillRect(PX, PY, PW, PH);
  const corner = ctx.createRadialGradient(PX, PY + PH, 0, PX, PY + PH, PW * 0.6); corner.addColorStop(0, rgba(0.5)); corner.addColorStop(1, rgba(0));
  ctx.fillStyle = corner; ctx.fillRect(PX, PY, PW, PH);
  ctx.fillStyle = 'rgba(255,255,255,.035)';
  for (let i = 0; i < 2600; i += 1) { const nx = PX + ((i * 7919) % PW), ny = PY + ((i * 104729) % PH); ctx.fillRect(nx, ny, 2, 2); }

  const cut = player && (cutout || hasCutout(player));
  if (cut) {
    // Cut-out: stands in front of the frame, head above its top edge.
    const h = 800, w = Math.min(880, player.width * (h / player.height));
    const dh = player.height * (w / player.width) > h ? h : player.height * (w / player.width);
    ctx.save(); ctx.shadowColor = 'rgba(0,0,0,.6)'; ctx.shadowBlur = 40; ctx.shadowOffsetY = 30;
    ctx.drawImage(player, 470 - w / 2, 1110 - dh, w, dh); ctx.restore();
  } else if (player) {
    // Ordinary photo: graded to sit inside the frame, fading into the spotlight.
    ctx.save(); ctx.beginPath(); ctx.rect(PX + 2, PY + 2, PW - 4, PH - 4); ctx.clip();
    ctx.globalAlpha = 0.92; ctx.filter = 'saturate(.8) contrast(1.08) brightness(.92)';
    cover(ctx, player, PX + 40, PY, 640, PH, true); ctx.filter = 'none'; ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'soft-light'; ctx.fillStyle = 'rgba(233,197,124,.45)'; ctx.fillRect(PX, PY, PW, PH);
    ctx.globalCompositeOperation = 'source-over';
    const l = ctx.createLinearGradient(PX + 40, 0, PX + 200, 0); l.addColorStop(0, 'rgba(5,8,5,.95)'); l.addColorStop(1, 'rgba(5,8,5,0)');
    ctx.fillStyle = l; ctx.fillRect(PX + 40, PY, 160, PH); ctx.fillStyle = 'rgba(5,8,5,.95)'; ctx.fillRect(PX, PY, 40, PH);
    const r = ctx.createLinearGradient(PX + 520, 0, PX + 680, 0); r.addColorStop(0, 'rgba(5,8,5,0)'); r.addColorStop(1, 'rgba(5,8,5,.9)');
    ctx.fillStyle = r; ctx.fillRect(PX + 520, PY, 160, PH); ctx.fillStyle = 'rgba(5,8,5,.9)'; ctx.fillRect(PX + 680, PY, PW - 680, PH);
    ctx.restore();
  } else {
    // No photo: large gold initials.
    const ig = ctx.createLinearGradient(0, 640, 0, 860); ig.addColorStop(0, '#FFF4CF'); ig.addColorStop(0.5, '#D8AE62'); ig.addColorStop(1, '#F6DC96');
    ctx.fillStyle = ig; ctx.font = font(200, 260); ctx.textAlign = 'center'; ctx.fillText(initials(name), 450, 860);
  }
  ctx.strokeStyle = 'rgba(233,197,124,.75)'; ctx.lineWidth = 2;
  if (cut) { ctx.beginPath(); ctx.moveTo(PX, PY + PH); ctx.lineTo(PX, PY); ctx.lineTo(PX + PW, PY); ctx.lineTo(PX + PW, PY + PH); ctx.stroke(); } else ctx.strokeRect(PX, PY, PW, PH);
  const fade = ctx.createLinearGradient(0, 930, 0, 1110); fade.addColorStop(0, 'rgba(3,6,4,0)'); fade.addColorStop(0.85, ink);
  ctx.fillStyle = fade; ctx.fillRect(PX + 2, 930, PW - 4, 182);

  // Award badge: crest, award name, NOMINEE.
  ctx.font = font(500, 21); const lines = wrap(ctx, String(award || 'Award').toUpperCase(), 176, 3);
  const BX = W - 66 - 200, BY = 470, crestH = crestImg ? 122 : 24, BH = crestH + lines.length * 25 + 18 + 50;
  ctx.fillStyle = 'rgba(3,6,4,.9)'; ctx.fillRect(BX, BY, 200, BH); ctx.strokeStyle = 'rgba(233,197,124,.85)'; ctx.strokeRect(BX, BY, 200, BH);
  if (crestImg) { const s = Math.min(96 / crestImg.width, 90 / crestImg.height); ctx.drawImage(crestImg, BX + 100 - crestImg.width * s / 2, BY + 18 + (90 - crestImg.height * s) / 2, crestImg.width * s, crestImg.height * s); }
  ctx.fillStyle = gold; lines.forEach((t, i) => { ctx.font = font(500, 21); spaced(ctx, t, BX + 100, BY + crestH + 18 + i * 25, 1, 'center'); });
  const dy = BY + BH - 50; ctx.beginPath(); ctx.moveTo(BX, dy); ctx.lineTo(BX + 200, dy); ctx.stroke();
  ctx.font = font(700, 16); spaced(ctx, 'NOMINEE', BX + 100, dy + 31, 4, 'center');

  // Bottom row: position and matches | team | Man of the Match (or the organiser's highlight).
  const n = (v) => Number(v || 0);
  const cols = [
    { a: position, b: n(stats?.appearances) ? `${n(stats.appearances)} match${n(stats.appearances) === 1 ? '' : 'es'}` : '' },
    { a: team, b: '' },
    highlight ? { a: highlight, b: '' }
      : n(stats?.motm) ? { a: 'Man of the Match', b: `${n(stats.motm)} award${n(stats.motm) === 1 ? '' : 's'}` }
        : n(stats?.goals) ? { a: 'Goals', b: String(n(stats.goals)) } : null,
  ].filter((x) => x && (x.a || x.b));
  const cw = 888 / Math.max(cols.length, 1);
  cols.forEach((col, i) => {
    const align = cols.length === 1 ? 'center' : i === 0 ? 'left' : i === cols.length - 1 ? 'right' : 'center';
    const x = align === 'left' ? 96 : align === 'right' ? 984 : 96 + (i + 0.5) * cw;
    if (i) { ctx.fillStyle = 'rgba(233,197,124,.6)'; ctx.fillRect(96 + i * cw, 1150, 2, 96); }
    ctx.fillStyle = gold; ctx.textAlign = align;
    const room = cw - 36;
    const fitSize = (t, w) => { let sz = 32; ctx.font = font(w, sz); while (sz > 22 && ctx.measureText(t).width > room) { sz -= 1; ctx.font = font(w, sz); } return sz; };
    ctx.font = font(500, 32); const single = String(col.a || ''); const top2 = col.b || ctx.measureText(single).width <= room * 1.35 ? [single] : wrap(ctx, single, room, 2);
    const all = [...top2.map((t) => [t, 500]), ...(col.b ? [[col.b, 700]] : [])];
    all.forEach(([t, w], j) => { ctx.font = font(w, fitSize(t, w)); ctx.fillText(fit(ctx, t, room), x, 1198 + (j - (all.length - 1) / 2) * 40); });
  });

  // Footer
  ctx.font = font(700, 18); ctx.fillStyle = 'rgba(243,215,158,.6)';
  const label = `SKOR AFRICA · ${String(competition || '').toUpperCase()} AWARDS`;
  const lw = Math.min(ctx.measureText(label).width + label.length * 4, 860);
  if (skor) { ctx.save(); rr(ctx, 540 - lw / 2 - 44, 1290, 32, 32, 7); ctx.clip(); ctx.drawImage(skor, 540 - lw / 2 - 44, 1290, 32, 32); ctx.restore(); }
  spaced(ctx, label, 540 + 0, 1313, 4, 'center');
  return blob(c);
}

/** Group award graphic for three to six finalists, in the organiser's selection order. */
export async function renderAwardFinalistsCard({ competition, logo, award, players, format = 'post' }) {
  if (players.length < 3 || players.length > 6) throw new Error('Select three to six finalists.');
  const [competitionLogo, photos] = await Promise.all([
    loadImage(logo || '/icon-192.png'),
    Promise.all(players.map((player) => loadImage(player.photo))),
    ...[['Award Oswald', 'oswald'], ['Award Montserrat', 'montserrat']].map(async ([family, file]) => {
      if (!globalThis.FontFace || !doc().fonts) return;
      try {
        const face = new globalThis.FontFace(family, `url(/fonts/${file}-latin-700-normal.woff2)`, { weight: '700' });
        doc().fonts.add(await face.load());
      } catch { /* Use the system font when the bundled font is unavailable. */ }
    }),
  ]);
  const { c, ctx, story } = frame(format);
  const top = story ? -250 : 0;
  const gold = '#E9C57C', ink = '#050705';
  ctx.fillStyle = ink; ctx.fillRect(0, top, W, c.height);
  const glow = ctx.createRadialGradient(265, 390, 25, 400, 545, 760);
  glow.addColorStop(0, '#23421A'); glow.addColorStop(1, ink);
  ctx.fillStyle = glow; ctx.fillRect(0, top, W, c.height);
  ctx.strokeStyle = 'rgba(233,197,124,.09)';
  ctx.beginPath();
  for (let x = -c.height; x <= W + c.height; x += 48) {
    ctx.moveTo(x, top); ctx.lineTo(x + c.height * 0.55, top + c.height);
    ctx.moveTo(x, top); ctx.lineTo(x - c.height * 0.55, top + c.height);
  }
  ctx.stroke();
  const text = (value, x, y, max, size, { align = 'left', color = gold, family = 'Award Montserrat' } = {}) => {
    ctx.font = `700 ${size}px "${family}", Arial, sans-serif`;
    ctx.fillStyle = color; ctx.textAlign = align;
    ctx.fillText(value, x, y, max);
  };

  if (competitionLogo) {
    const scale = 88 / Math.max(competitionLogo.width, competitionLogo.height);
    ctx.drawImage(competitionLogo, 60, 44, competitionLogo.width * scale, competitionLogo.height * scale);
  }
  text(competition.toUpperCase(), 166, 80, 760, 27);
  text('AWARDS', 166, 117, 250, 23);
  ctx.fillStyle = gold; ctx.fillRect(315, 109, 644, 1); ctx.fillRect(959, 89, 1, 41);

  const singleRow = players.length === 3;
  const heroX = singleRow ? 230 : 180, heroY = singleRow ? 366 : 260;
  const radius = singleRow ? 142 : 83;
  const metal = ctx.createLinearGradient(heroX - radius, 0, heroX + radius, 0);
  metal.addColorStop(0, '#64461D'); metal.addColorStop(.53, '#F6DC96'); metal.addColorStop(1, '#705023');
  const orb = ctx.createRadialGradient(heroX - radius * .32, heroY - radius * .35, 2, heroX, heroY, radius);
  orb.addColorStop(0, '#FFF1BF'); orb.addColorStop(.5, '#C99A48'); orb.addColorStop(1, '#5A3E18');
  ctx.fillStyle = orb; ctx.beginPath(); ctx.arc(heroX, heroY, radius, 0, 2 * Math.PI); ctx.fill();
  ctx.fillStyle = metal; ctx.beginPath();
  ctx.moveTo(heroX - radius * .25, heroY + radius * .95); ctx.lineTo(heroX + radius * .25, heroY + radius * .95);
  ctx.lineTo(heroX + radius * .48, heroY + radius * 1.63); ctx.lineTo(heroX - radius * .48, heroY + radius * 1.63);
  ctx.closePath(); ctx.fill();
  ctx.fillRect(heroX - radius * .64, heroY + radius * 1.63, radius * 1.28, radius * .16);

  const titleX = singleRow ? 440 : 318;
  const titleSize = singleRow ? 95 : 68;
  const titleWidth = 1020 - titleX;
  const titleMaxLines = singleRow ? 3 : 2;
  ctx.font = `700 ${titleSize}px "Award Oswald", Arial, sans-serif`;
  const titleLines = wrap(ctx, award.toUpperCase(), titleWidth, 8);
  const lines = titleLines.length <= titleMaxLines ? titleLines : [award.toUpperCase()];
  const step = titleSize * 1.02;
  const titleTop = (singleRow ? 413 : 316) - (lines.length - 1) * step;
  const titleGold = ctx.createLinearGradient(0, titleTop - titleSize, 0, titleTop + lines.length * step);
  titleGold.addColorStop(0, '#FFF3C8'); titleGold.addColorStop(.65, '#BC8B3E'); titleGold.addColorStop(1, '#F5D996');
  const titleStyle = { family: 'Award Oswald', color: titleGold };
  lines.forEach((line, i) => text(line, titleX, titleTop + step * i, titleWidth, titleSize, titleStyle));
  text('FINALISTS', titleX, titleTop + lines.length * step, titleWidth, titleSize, titleStyle);

  const columns = players.length === 4 ? 2 : 3;
  const gap = 25, width = (960 - (columns - 1) * gap) / columns;
  const height = singleRow ? 483 : 356;
  const gridTop = singleRow ? 648 : 447;
  players.forEach((player, i) => {
    const row = Math.floor(i / columns);
    const rowCount = Math.min(columns, players.length - row * columns);
    const x = (W - rowCount * width - (rowCount - 1) * gap) / 2 + (i % columns) * (width + gap);
    const y = gridTop + row * (height + gap);
    const photoHeight = height - 88;
    const photo = photos[i];
    const lighting = ctx.createRadialGradient(x + width / 2, y + 80, 15, x + width / 2, y + 100, height * .85);
    lighting.addColorStop(0, '#7D6537'); lighting.addColorStop(1, '#10100B');
    ctx.save();
    rr(ctx, x, y, width, height, 14); ctx.clip();
    ctx.fillStyle = lighting; ctx.fillRect(x, y, width, height);
    ctx.save(); ctx.beginPath(); ctx.rect(x, y, width, photoHeight); ctx.clip();
    if (photo) cover(ctx, photo, x, y, width, photoHeight, true);
    else text(initials(player.name), x + width / 2, y + photoHeight * .64, width - 50, 78, { align: 'center' });
    ctx.restore();
    const shade = ctx.createLinearGradient(0, y + photoHeight - 110, 0, y + photoHeight);
    shade.addColorStop(0, 'rgba(5,7,5,0)'); shade.addColorStop(1, ink);
    ctx.fillStyle = shade; ctx.fillRect(x, y + photoHeight - 110, width, 110);
    if (player.team) {
      ctx.fillStyle = '#228300'; ctx.fillRect(x + 16, y + 16, 48, 29);
      text(initials(player.team), x + 40, y + 37, 40, 17, { align: 'center', color: '#FFFFFF' });
    }
    rr(ctx, x + 10, y + photoHeight, width - 20, 78, 8);
    ctx.fillStyle = '#090A06'; ctx.fill(); ctx.strokeStyle = 'rgba(233,197,124,.55)'; ctx.stroke();
    ctx.font = '700 22px "Award Montserrat", Arial, sans-serif';
    const names = wrap(ctx, player.name.toUpperCase(), width - 48);
    names.forEach((line, j) => text(line, x + 24, y + photoHeight + 29 + j * 21, width - 48, 22, { color: '#FFF0CF' }));
    if (player.team) text(player.team.toUpperCase(), x + 24, y + photoHeight + 69, width - 48, 15);
    ctx.restore();
    rr(ctx, x, y, width, height, 14); ctx.strokeStyle = 'rgba(233,197,124,.7)'; ctx.stroke();
  });
  text('SKOR AFRICA  ·  SKOR.AFRICA', W / 2, 1284, 940, 27, { align: 'center' });
  return blob(c);
}

/** Matchday hype for one fixture (single match). */
export async function renderMatchdayCard({ competition, logo, home, away, home_logo, away_logo, date, time, venue, round, format = 'post', sponsor, qr }) {
  const { c, ctx, story } = frame(format);
  await head(ctx, { kicker: round ? `Matchday · ${round}` : 'Matchday', competition, logo });
  const [h, a] = await Promise.all([loadImage(home_logo, 3000), loadImage(away_logo, 3000)]);
  crest(ctx, h, home, 280, 480, 150); crest(ctx, a, away, W - 280, 480, 150);
  ctx.fillStyle = LIME; ctx.textAlign = 'center'; ctx.font = `900 96px ${FONT}`; ctx.fillText('VS', W / 2, 512);
  ctx.fillStyle = '#FFFFFF'; ctx.font = `900 44px ${FONT}`;
  wrap(ctx, String(home || '').toUpperCase(), 400, 2).forEach((l, i) => ctx.fillText(l, 280, 700 + i * 48));
  wrap(ctx, String(away || '').toUpperCase(), 400, 2).forEach((l, i) => ctx.fillText(l, W - 280, 700 + i * 48));
  rr(ctx, 140, 860, W - 280, 190, 36); ctx.fillStyle = 'rgba(255,255,255,.07)'; ctx.fill();
  ctx.fillStyle = '#FFFFFF'; ctx.font = `900 56px ${FONT}`; ctx.fillText([date ? fmtDate(date, { weekday: 'short', day: 'numeric', month: 'short' }) : 'Date TBC', time ? hhmm(time) : null].filter(Boolean).join(' · '), W / 2, 946);
  if (venue) { ctx.fillStyle = 'rgba(255,255,255,.6)'; ctx.font = `700 32px ${FONT}`; ctx.fillText(fit(ctx, venue, W - 340), W / 2, 1004); }
  await foot(ctx, { qr, line: 'Follow it live on SKOR Africa', sponsor, story });
  return blob(c);
}

/* ---------- per-player and season cards ---------- */

function statTiles(ctx, stats, x, y, w, h) {
  const list = stats.filter((s) => s && s.value != null && s.value !== '').slice(0, 4); if (!list.length) return;
  const gap = 16, tw = (w - gap * (list.length - 1)) / list.length;
  list.forEach((s, i) => {
    const tx = x + i * (tw + gap);
    rr(ctx, tx, y, tw, h, 22); ctx.fillStyle = i === 0 ? LIME : 'rgba(255,255,255,.07)'; ctx.fill();
    ctx.textAlign = 'center'; ctx.fillStyle = i === 0 ? INK : '#FFFFFF'; ctx.font = `900 ${h > 120 ? 64 : 52}px ${FONT}`; ctx.fillText(String(s.value), tx + tw / 2, y + h * 0.58);
    ctx.fillStyle = i === 0 ? 'rgba(7,16,8,.7)' : 'rgba(255,255,255,.55)'; ctx.font = `900 20px ${FONT}`; ctx.fillText(String(s.label).toUpperCase(), tx + tw / 2, y + h - 20);
  });
}
function matchStrip(ctx, match, y, sub) {
  if (!match) return;
  rr(ctx, 64, y, W - 128, 110, 26); ctx.fillStyle = 'rgba(255,255,255,.06)'; ctx.fill();
  ctx.fillStyle = '#FFFFFF'; ctx.textAlign = 'right'; ctx.fillText(shrink(ctx, match.home, 330, [32, 28, 26, 24]), 446, y + (sub ? 56 : 66));
  ctx.textAlign = 'left'; ctx.fillText(shrink(ctx, match.away, 330, [32, 28, 26, 24]), 634, y + (sub ? 56 : 66));
  rr(ctx, 470, y + (sub ? 22 : 30), 140, 52, 14); ctx.fillStyle = LIME; ctx.fill();
  ctx.fillStyle = INK; ctx.textAlign = 'center'; ctx.font = `900 34px ${FONT}`; ctx.fillText(`${match.home_score ?? 0} - ${match.away_score ?? 0}`, 540, y + (sub ? 60 : 68));
  if (sub) { ctx.fillStyle = 'rgba(255,255,255,.55)'; ctx.font = `700 22px ${FONT}`; ctx.fillText(fit(ctx, sub, W - 200), 540, y + 96); }
}

/** One player's match: headline (e.g. "2 GOALS"), stat tiles and the match. stats: [{ label, value }] */
export async function renderPlayerMatchCard({ competition, logo, name, team, team_logo, photo, match, date, headline, stats = [], format = 'post', sponsor, qr }) {
  const { c, ctx, story } = frame(format);
  await head(ctx, { kicker: 'Match performance', competition, logo, sub: date ? fmtDate(date, { day: 'numeric', month: 'short' }) : '' });
  const [pImg, tImg] = await Promise.all([loadImage(photo, 4000), loadImage(team_logo, 2500)]);
  portrait(ctx, pImg, name, 64, 180, W - 128, 600, 40, { teamImg: tImg });
  ctx.textAlign = 'left';
  if (headline) { ctx.font = `900 34px ${FONT}`; rr(ctx, 104, 600, Math.min(W - 208, ctx.measureText(String(headline).toUpperCase()).width + 40), 58, 16); ctx.fillStyle = LIME; ctx.fill(); ctx.fillStyle = INK; ctx.font = `900 34px ${FONT}`; ctx.fillText(String(headline).toUpperCase(), 124, 642); }
  ctx.fillStyle = '#FFFFFF'; const nl = wrap(ctx, String(name || '').toUpperCase(), W - 216, 2); const sz = nl.length > 1 ? 58 : 72; ctx.font = `900 ${sz}px ${FONT}`;
  wrap(ctx, String(name || '').toUpperCase(), W - 216, 2).forEach((l, i, arr) => ctx.fillText(l, 104, 750 - (arr.length - 1 - i) * sz * 1.02));
  statTiles(ctx, stats, 64, 806, W - 128, 150);
  matchStrip(ctx, match, 984, team || '');
  await foot(ctx, { qr, line: 'Every player has a profile on SKOR', sponsor, story });
  return blob(c);
}

/** Milestone: hat-trick, 10th goal of the season, etc. big = "10", label = "Goals this season". */
export async function renderMilestoneCard({ competition, logo, name, team, team_logo, photo, big, label, sub, format = 'post', sponsor, qr }) {
  const { c, ctx, story } = frame(format);
  await head(ctx, { kicker: 'Milestone', competition, logo });
  const [pImg, tImg] = await Promise.all([loadImage(photo, 4000), loadImage(team_logo, 2500)]);
  // giant number behind the portrait
  ctx.save(); ctx.globalAlpha = 0.18; ctx.fillStyle = LIME; ctx.textAlign = 'center'; ctx.font = `900 620px ${FONT}`; ctx.fillText(String(big ?? ''), W / 2, 760); ctx.restore();
  portrait(ctx, pImg, name, (W - 520) / 2, 200, 520, 600, 40, { teamImg: tImg });
  ctx.textAlign = 'center'; ctx.fillStyle = LIME; ctx.font = `900 150px ${FONT}`; ctx.fillText(String(big ?? ''), W / 2, 960);
  ctx.fillStyle = '#FFFFFF'; ctx.font = `900 40px ${FONT}`; ctx.fillText(fit(ctx, String(label || '').toUpperCase(), W - 140), W / 2, 1020);
  ctx.font = `900 56px ${FONT}`; ctx.fillText(fit(ctx, String(name || '').toUpperCase(), W - 140), W / 2, 1096);
  ctx.fillStyle = 'rgba(255,255,255,.62)'; ctx.font = `700 28px ${FONT}`; ctx.fillText(fit(ctx, [team, sub].filter(Boolean).join(' · '), W - 160), W / 2, 1142);
  await foot(ctx, { qr, line: 'Records kept on SKOR', sponsor, story });
  return blob(c);
}

/** Team of the Week on a pitch (4-3-3). players: [{ name, team, position: GK|DEF|MID|FWD, score }] (11, best first per line). */
export async function renderTeamOfWeekCard({ competition, logo, players = [], period, star, format = 'post', sponsor, qr }) {
  const { c, ctx, story } = frame(format);
  await head(ctx, { kicker: 'Team of the week', competition, logo, sub: period || '' });
  // pitch
  const px = 64, py = 176, pw = W - 128, ph = 990;
  const g = ctx.createLinearGradient(0, py, 0, py + ph); g.addColorStop(0, 'rgba(46,110,40,.55)'); g.addColorStop(1, 'rgba(20,60,22,.55)');
  rr(ctx, px, py, pw, ph, 36); ctx.fillStyle = g; ctx.fill();
  ctx.save(); rr(ctx, px, py, pw, ph, 36); ctx.clip();
  for (let i = 0; i < 8; i += 1) if (i % 2) { ctx.fillStyle = 'rgba(255,255,255,.03)'; ctx.fillRect(px, py + (ph / 8) * i, pw, ph / 8); }
  ctx.strokeStyle = 'rgba(255,255,255,.22)'; ctx.lineWidth = 3;
  ctx.strokeRect(px + 30, py + 30, pw - 60, ph - 60);
  ctx.beginPath(); ctx.moveTo(px + 30, py + ph / 2); ctx.lineTo(px + pw - 30, py + ph / 2); ctx.stroke();
  ctx.beginPath(); ctx.arc(W / 2, py + ph / 2, 90, 0, Math.PI * 2); ctx.stroke();
  ctx.strokeRect(W / 2 - 200, py + ph - 30 - 150, 400, 150); ctx.strokeRect(W / 2 - 200, py + 30, 400, 150);
  ctx.restore();
  // lines: FWD top, MID, DEF, GK bottom
  const by = (k) => players.filter((p) => p.position === k);
  let gk = by('GK').slice(0, 1), def = by('DEF'), mid = by('MID'), fwd = by('FWD');
  const rest = players.filter((p) => !['GK', 'DEF', 'MID', 'FWD'].includes(p.position));
  mid = [...mid, ...rest];
  // rebalance into 4-3-3 when positions are missing
  const pool = [...fwd.slice(3), ...mid.slice(3), ...def.slice(4)];
  fwd = fwd.slice(0, 3); mid = mid.slice(0, 3); def = def.slice(0, 4);
  for (const line of [def, mid, fwd]) while (line.length < (line === def ? 4 : 3) && pool.length) line.push(pool.shift());
  if (!gk.length && pool.length) gk = [pool.shift()];
  const rows = [[fwd, py + 160], [mid, py + 400], [def, py + 640], [gk, py + 845]];
  const all = [...gk, ...def, ...mid, ...fwd];
  const crests = await Promise.all(all.map((p) => loadImage(p.team_logo, 2500)));
  const crestOf = new Map(all.map((p, i) => [p, crests[i]]));
  for (const [line, yy] of rows) {
    const n = line.length; if (!n) continue;
    line.forEach((p, i) => {
      const cx = px + (pw / (n + 1)) * (i + 1), isStar = star && p.player_id === star;
      crest(ctx, crestOf.get(p), p.team || p.name, cx, yy, 46);
      if (isStar) { ctx.strokeStyle = LIME; ctx.lineWidth = 6; ctx.beginPath(); ctx.arc(cx, yy, 54, 0, Math.PI * 2); ctx.stroke(); }
      const label = String(p.name || '').split(/\s+/).slice(-1)[0] || p.name;
      ctx.font = `900 24px ${FONT}`; const tw = Math.min(220, ctx.measureText(label).width + 28);
      rr(ctx, cx - tw / 2, yy + 58, tw, 40, 12); ctx.fillStyle = isStar ? LIME : 'rgba(0,0,0,.72)'; ctx.fill();
      ctx.fillStyle = isStar ? INK : '#FFFFFF'; ctx.textAlign = 'center'; ctx.fillText(fit(ctx, label.toUpperCase(), 200), cx, yy + 86);
      if (p.score != null) { ctx.fillStyle = LIME; ctx.font = `900 20px ${FONT}`; ctx.fillText(String(p.score), cx, yy + 120); }
    });
  }
  await foot(ctx, { qr, line: 'Picked from official match records', sponsor, story });
  return blob(c);
}

/** Season recap for a player. stats: [{ label, value }] up to 8; lines: short highlights. */
export async function renderPlayerRecapCard({ competition, logo, name, team, team_logo, photo, season, stats = [], lines = [], format = 'post', sponsor, qr }) {
  const { c, ctx, story } = frame(format);
  await head(ctx, { kicker: 'Season recap', competition, logo, sub: season || '' });
  const [pImg, tImg] = await Promise.all([loadImage(photo, 4000), loadImage(team_logo, 2500)]);
  portrait(ctx, pImg, name, 64, 180, 400, 480, 32, { teamImg: tImg });
  ctx.textAlign = 'left'; ctx.fillStyle = LIME; ctx.font = `900 26px ${FONT}`; ctx.fillText('MY SEASON', 500, 236);
  ctx.fillStyle = '#FFFFFF'; ctx.font = `900 56px ${FONT}`;
  const nl = wrap(ctx, String(name || '').toUpperCase(), 520, 3); nl.forEach((l, i) => ctx.fillText(l, 500, 302 + i * 60));
  ctx.fillStyle = 'rgba(255,255,255,.65)'; ctx.font = `800 28px ${FONT}`; ctx.fillText(fit(ctx, team || '', 520), 500, 302 + nl.length * 60 + 4);
  lines.slice(0, 4).forEach((l, i) => { ctx.fillStyle = i === 0 ? LIME : 'rgba(255,255,255,.85)'; ctx.font = `800 26px ${FONT}`; ctx.fillText(`• ${fit(ctx, l, 480)}`, 500, 302 + nl.length * 60 + 60 + i * 40); });
  const list = stats.slice(0, 8); const cols = 4, tw = (W - 128 - 3 * 16) / cols, th = 170;
  list.forEach((s, i) => {
    const x = 64 + (i % cols) * (tw + 16), y = 700 + Math.floor(i / cols) * (th + 16);
    rr(ctx, x, y, tw, th, 22); ctx.fillStyle = i === 0 ? LIME : 'rgba(255,255,255,.07)'; ctx.fill();
    ctx.textAlign = 'center'; ctx.fillStyle = i === 0 ? INK : '#FFFFFF'; ctx.font = `900 68px ${FONT}`; ctx.fillText(String(s.value ?? 0), x + tw / 2, y + 98);
    ctx.fillStyle = i === 0 ? 'rgba(7,16,8,.7)' : 'rgba(255,255,255,.55)'; ctx.font = `900 20px ${FONT}`; ctx.fillText(String(s.label).toUpperCase(), x + tw / 2, y + 140);
  });
  await foot(ctx, { qr, line: 'Full career record on SKOR', sponsor, story });
  return blob(c);
}

/** Season recap for a club. */
export async function renderClubRecapCard({ competition, logo, team, team_logo, season, position, stats = [], lines = [], format = 'post', sponsor, qr }) {
  const { c, ctx, story } = frame(format);
  await head(ctx, { kicker: 'Season recap', competition, logo, sub: season || '' });
  const tImg = await loadImage(team_logo, 3000);
  crest(ctx, tImg, team, W / 2, 330, 120);
  ctx.textAlign = 'center'; ctx.fillStyle = '#FFFFFF'; ctx.font = `900 60px ${FONT}`;
  const nl = wrap(ctx, String(team || '').toUpperCase(), W - 160, 2); nl.forEach((l, i) => ctx.fillText(l, W / 2, 520 + i * 64));
  const py = 520 + nl.length * 64;
  if (position) { ctx.fillStyle = LIME; ctx.font = `900 34px ${FONT}`; ctx.fillText(`FINISHED ${position}`, W / 2, py); }
  const list = stats.slice(0, 8); const cols = 4, tw = (W - 128 - 3 * 16) / cols, th = 150;
  list.forEach((s, i) => {
    const x = 64 + (i % cols) * (tw + 16), y = py + 40 + Math.floor(i / cols) * (th + 16);
    rr(ctx, x, y, tw, th, 22); ctx.fillStyle = i === 0 ? LIME : 'rgba(255,255,255,.07)'; ctx.fill();
    ctx.textAlign = 'center'; ctx.fillStyle = i === 0 ? INK : '#FFFFFF'; ctx.font = `900 60px ${FONT}`; ctx.fillText(String(s.value ?? 0), x + tw / 2, y + 86);
    ctx.fillStyle = i === 0 ? 'rgba(7,16,8,.7)' : 'rgba(255,255,255,.55)'; ctx.font = `900 20px ${FONT}`; ctx.fillText(String(s.label).toUpperCase(), x + tw / 2, y + 124);
  });
  const ly = py + 40 + Math.ceil(list.length / cols) * (th + 16) + 30;
  lines.slice(0, 3).forEach((l, i) => { ctx.textAlign = 'center'; ctx.fillStyle = 'rgba(255,255,255,.85)'; ctx.font = `800 28px ${FONT}`; ctx.fillText(fit(ctx, l, W - 160), W / 2, ly + i * 44); });
  await foot(ctx, { qr, line: 'Club record on SKOR', sponsor, story });
  return blob(c);
}

export const CARD_FORMATS = [['post', 'Post 4:5'], ['story', 'Story 9:16']];
