import { saveImageToDevice } from "@/lib/saveImage";
// Shareable 1080x1350 images (WhatsApp Status / Instagram): match result, league table, top scorers, award winner.
// Drawn on the device with canvas; no third-party service sees the data.

const W = 1080, H = 1350, LIME = '#BFFE00';
const doc = () => globalThis.document;

function canvas() {
  const c = doc().createElement('canvas'); c.width = W; c.height = H;
  const ctx = c.getContext('2d');
  const bg = ctx.createLinearGradient(0, 0, 0, H); bg.addColorStop(0, '#06120B'); bg.addColorStop(1, '#0B2C1D');
  ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = 'rgba(191,254,0,.06)'; ctx.beginPath(); ctx.arc(W - 120, 160, 360, 0, Math.PI * 2); ctx.fill();
  return { c, ctx };
}
function fit(ctx, text, max) { let t = String(text ?? ''); while (t.length > 3 && ctx.measureText(t).width > max) t = `${t.slice(0, -2)}…`; return t; }
function header(ctx, kicker, title, sub) {
  ctx.textAlign = 'left';
  ctx.fillStyle = LIME; ctx.font = '900 30px Inter, Arial, sans-serif'; ctx.fillText(kicker.toUpperCase(), 64, 100);
  ctx.fillStyle = '#FFFFFF'; ctx.font = '900 56px Inter, Arial, sans-serif'; ctx.fillText(fit(ctx, title, W - 128), 64, 168);
  if (sub) { ctx.fillStyle = 'rgba(255,255,255,.62)'; ctx.font = '700 30px Inter, Arial, sans-serif'; ctx.fillText(fit(ctx, sub, W - 128), 64, 216); }
}
function footer(ctx, sponsor) {
  ctx.textAlign = 'right'; ctx.fillStyle = 'rgba(255,255,255,.55)'; ctx.font = '800 26px Inter, Arial, sans-serif'; ctx.fillText('skor.africa', W - 64, H - 56);
  if (sponsor?.name) { ctx.textAlign = 'left'; ctx.fillStyle = 'rgba(255,255,255,.75)'; ctx.font = '700 24px Inter, Arial, sans-serif'; ctx.fillText(fit(ctx, `Presented by ${sponsor.name}`, 640), 64, H - 56); }
}
const blob = (c) => new Promise((resolve) => c.toBlob((b) => resolve(b), 'image/png'));

/** Final score card with goal scorers. goals: [{ side: 'home'|'away', player, minute }] */
export function renderResultCard({ competition, round, home, away, homeScore, awayScore, goals = [], status = 'FULL TIME', sponsor }) {
  const { c, ctx } = canvas();
  header(ctx, status, competition || 'Match result', round);
  ctx.fillStyle = 'rgba(255,255,255,.05)'; ctx.fillRect(64, 300, W - 128, 420);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#FFFFFF';
  for (const [text, cx] of [[home, 270], [away, W - 270]]) { const { lines, size } = fitLines(ctx, text, 400, { sizes: [46, 40, 34], maxLines: 2 }); const lh = size * 1.1; lines.forEach((l, i) => ctx.fillText(l, cx, 395 - ((lines.length - 1) * lh) / 2 + i * lh)); }
  ctx.fillStyle = LIME; ctx.font = '900 200px Inter, Arial, sans-serif';
  ctx.fillText(String(homeScore ?? '-'), 270, 640); ctx.fillText(String(awayScore ?? '-'), W - 270, 640);
  ctx.fillStyle = 'rgba(255,255,255,.35)'; ctx.font = '900 90px Inter, Arial, sans-serif'; ctx.fillText('–', W / 2, 610);
  ctx.font = '700 30px Inter, Arial, sans-serif';
  const side = (s, x, align) => {
    ctx.textAlign = align; ctx.fillStyle = 'rgba(255,255,255,.85)';
    goals.filter((g) => g.side === s).slice(0, 8).forEach((g, i) => ctx.fillText(fit(ctx, `⚽ ${g.player || 'Goal'} ${g.minute != null ? `${g.minute}'` : ''}`, 440), x, 820 + i * 52));
  };
  side('home', 72, 'left'); side('away', W - 72, 'right');
  footer(ctx, sponsor);
  return blob(c);
}

/** League table, up to 12 rows: [{ team, played, gd, points }] */
export function renderTableCard({ competition, title = 'League table', rows = [], sponsor }) {
  const { c, ctx } = canvas();
  header(ctx, title, competition || '', `Updated ${new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}`);
  const top = 290, rh = 74;
  ctx.font = '800 24px Inter, Arial, sans-serif'; ctx.fillStyle = 'rgba(255,255,255,.5)';
  ctx.textAlign = 'left'; ctx.fillText('#', 72, top); ctx.fillText('TEAM', 140, top);
  ctx.textAlign = 'right'; ctx.fillText('P', 780, top); ctx.fillText('GD', 900, top); ctx.fillText('PTS', W - 72, top);
  rows.slice(0, 12).forEach((r, i) => {
    const y = top + 50 + i * rh;
    if (i % 2 === 0) { ctx.fillStyle = 'rgba(255,255,255,.04)'; ctx.fillRect(56, y - 46, W - 112, rh); }
    ctx.fillStyle = i < 1 ? LIME : '#FFFFFF'; ctx.font = '900 34px Inter, Arial, sans-serif';
    ctx.textAlign = 'left'; ctx.fillText(String(i + 1), 72, y); ctx.font = '800 34px Inter, Arial, sans-serif'; ctx.fillText(fit(ctx, r.team, 560), 140, y);
    ctx.textAlign = 'right'; ctx.font = '700 32px Inter, Arial, sans-serif'; ctx.fillStyle = 'rgba(255,255,255,.75)';
    ctx.fillText(String(r.played ?? 0), 780, y); ctx.fillText(`${Number(r.gd) > 0 ? '+' : ''}${r.gd ?? 0}`, 900, y);
    ctx.fillStyle = LIME; ctx.font = '900 36px Inter, Arial, sans-serif'; ctx.fillText(String(r.points ?? 0), W - 72, y);
  });
  footer(ctx, sponsor);
  return blob(c);
}

/** Top players list (scorers, assists...): [{ name, team, value }] */
export function renderLeadersCard({ competition, title = 'Top scorers', unit = 'goals', rows = [], sponsor }) {
  const { c, ctx } = canvas();
  header(ctx, title, competition || '', null);
  rows.slice(0, 8).forEach((r, i) => {
    const y = 330 + i * 116;
    ctx.fillStyle = i === 0 ? 'rgba(191,254,0,.14)' : 'rgba(255,255,255,.04)'; ctx.fillRect(56, y - 70, W - 112, 100);
    ctx.textAlign = 'left'; ctx.fillStyle = i === 0 ? LIME : 'rgba(255,255,255,.6)'; ctx.font = '900 44px Inter, Arial, sans-serif'; ctx.fillText(String(i + 1), 84, y);
    ctx.fillStyle = '#FFFFFF'; ctx.font = '900 38px Inter, Arial, sans-serif'; ctx.fillText(fit(ctx, r.name, 620), 160, y - 8);
    ctx.fillStyle = 'rgba(255,255,255,.55)'; ctx.font = '700 26px Inter, Arial, sans-serif'; ctx.fillText(fit(ctx, r.team || '', 620), 160, y + 26);
    ctx.textAlign = 'right'; ctx.fillStyle = LIME; ctx.font = '900 54px Inter, Arial, sans-serif'; ctx.fillText(String(r.value), W - 150, y + 6);
    ctx.fillStyle = 'rgba(255,255,255,.5)'; ctx.font = '700 22px Inter, Arial, sans-serif'; ctx.fillText(unit, W - 72, y + 6);
  });
  footer(ctx, sponsor);
  return blob(c);
}

/** Single award winner card (Player of the Month, Golden Boot...). */
export function renderAwardCard({ competition, award, name, team, line, sponsor }) {
  const { c, ctx } = canvas();
  header(ctx, award, competition || '', null);
  ctx.textAlign = 'center';
  ctx.fillStyle = LIME; ctx.beginPath(); ctx.arc(W / 2, 560, 170, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#071008'; ctx.font = '900 150px Inter, Arial, sans-serif'; ctx.fillText('★', W / 2, 615);
  ctx.fillStyle = '#FFFFFF'; ctx.font = '900 76px Inter, Arial, sans-serif'; ctx.fillText(fit(ctx, name, W - 140), W / 2, 860);
  ctx.fillStyle = 'rgba(255,255,255,.7)'; ctx.font = '800 38px Inter, Arial, sans-serif'; ctx.fillText(fit(ctx, team || '', W - 140), W / 2, 920);
  if (line) { ctx.fillStyle = LIME; ctx.font = '800 36px Inter, Arial, sans-serif'; ctx.fillText(fit(ctx, line, W - 140), W / 2, 1000); }
  footer(ctx, sponsor);
  return blob(c);
}

/** Share through the phone's share sheet, or download the PNG. */
/** Wrap into at most `maxLines` lines, shrinking the font until the whole name fits. Returns { lines, size }. */
function fitLines(ctx, text, max, { sizes = [52, 44, 38, 32], maxLines = 3, weight = 900 } = {}) {
  const words = String(text ?? '').split(/\s+/).filter(Boolean);
  for (const size of sizes) {
    ctx.font = `${weight} ${size}px Inter, Arial, sans-serif`;
    const lines = [];
    for (const w of words) { const last = lines[lines.length - 1]; if (last && ctx.measureText(`${last} ${w}`).width <= max) lines[lines.length - 1] = `${last} ${w}`; else lines.push(w); }
    if (lines.length <= maxLines && lines.every((l) => ctx.measureText(l).width <= max)) return { lines, size };
  }
  const size = sizes[sizes.length - 1]; ctx.font = `${weight} ${size}px Inter, Arial, sans-serif`;
  const lines = []; for (const w of words) { const last = lines[lines.length - 1]; if (last && ctx.measureText(`${last} ${w}`).width <= max) lines[lines.length - 1] = `${last} ${w}`; else lines.push(w); }
  const kept = lines.slice(0, maxLines); if (lines.length > maxLines) kept[maxLines - 1] = fit(ctx, `${kept[maxLines - 1]} ${lines.slice(maxLines).join(' ')}`, max);
  return { lines: kept.map((l) => fit(ctx, l, max)), size };
}

/** "What the fans predict" for one fixture: crowd split, most picked score and pick count. */
export function renderFanPredictionsCard({ competition, home, away, date, homePct = 0, drawPct = 0, awayPct = 0, topScore, picks = 0, result, sponsor }) {
  const { c, ctx } = canvas();
  header(ctx, result ? 'Fans predicted' : 'What the fans predict', competition || 'SKOR Predict', date);
  ctx.textAlign = 'center'; ctx.fillStyle = '#FFFFFF';
  const name = (text, cx) => { const { lines, size } = fitLines(ctx, text, 400); const lh = size * 1.12; const top = 390 - ((lines.length - 1) * lh) / 2; lines.forEach((l, i) => ctx.fillText(l, cx, top + i * lh)); };
  name(home, 270); name(away, W - 270);
  ctx.fillStyle = 'rgba(255,255,255,.4)'; ctx.font = '900 44px Inter, Arial, sans-serif'; ctx.fillText('VS', W / 2, 405);
  // split bar
  const x0 = 64, bw = W - 128, y = 540, bh = 56; const total = Math.max(1, homePct + drawPct + awayPct);
  ctx.fillStyle = 'rgba(255,255,255,.08)'; ctx.fillRect(x0, y, bw, bh);
  let x = x0; [[homePct, LIME], [drawPct, 'rgba(255,255,255,.45)'], [awayPct, '#38BDF8']].forEach(([v, col]) => { const w = (bw * v) / total; ctx.fillStyle = col; ctx.fillRect(x, y, w, bh); x += w; });
  const col = [[`${homePct}%`, 'Home win', 72, 'left', LIME], [`${drawPct}%`, 'Draw', W / 2, 'center', '#FFFFFF'], [`${awayPct}%`, 'Away win', W - 72, 'right', '#38BDF8']];
  col.forEach(([v, l, cx, al2, cc]) => { ctx.textAlign = al2; ctx.fillStyle = cc; ctx.font = '900 96px Inter, Arial, sans-serif'; ctx.fillText(v, cx, 720); ctx.fillStyle = 'rgba(255,255,255,.6)'; ctx.font = '800 28px Inter, Arial, sans-serif'; ctx.fillText(l.toUpperCase(), cx, 768); });
  ctx.fillStyle = 'rgba(255,255,255,.05)'; ctx.fillRect(64, 840, W - 128, 250);
  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(255,255,255,.6)'; ctx.font = '800 28px Inter, Arial, sans-serif'; ctx.fillText(result ? 'FINAL SCORE' : 'MOST PICKED SCORE', W / 4 + 16, 910); ctx.fillText('FAN PREDICTIONS', (3 * W) / 4 - 16, 910);
  ctx.fillStyle = LIME; ctx.font = '900 120px Inter, Arial, sans-serif'; ctx.fillText(String(result || topScore || '–'), W / 4 + 16, 1040);
  ctx.fillStyle = '#FFFFFF'; ctx.fillText(Number(picks || 0).toLocaleString(), (3 * W) / 4 - 16, 1040);
  ctx.fillStyle = 'rgba(255,255,255,.8)'; ctx.font = '800 32px Inter, Arial, sans-serif';
  ctx.fillText(result && topScore ? `Most picked: ${topScore} · Make your pick on SKOR Predict` : 'Make your pick on SKOR Predict', W / 2, 1180);
  footer(ctx, sponsor);
  return blob(c);
}

/** Top predictors leaderboard: [{ name, points, picks }] */
export function renderPredictorsCard({ competition, rows = [], sponsor }) {
  return renderLeadersCard({ competition, title: 'Top predictors', unit: 'pts', rows: rows.map((r) => ({ name: r.name, team: `${r.picks || 0} picks`, value: r.points })), sponsor });
}

export async function shareImage(b, { title, url, filename = 'skor.png' }) {
  const File = globalThis.File;
  const file = new File([b], filename, { type: 'image/png' });
  const nav = globalThis.navigator;
  if (nav.canShare?.({ files: [file] })) { try { await nav.share({ files: [file], title, text: url ? `${title}\n${url}` : title }); return 'shared'; } catch { /* fall back */ } }
  return saveImageToDevice(b, filename);
}

const initialsOf = (name) => { const w = String(name || '?').split(/\s+/).filter(Boolean); return ((w.length > 1 ? w.map((x) => x[0]).join('') : w[0] || '?').slice(0, 2)).toUpperCase(); };
function roundRect(ctx, x, y, w, h, r) { ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); }

/**
 * Scoreboard for Status/Instagram/X: live (with minute), half time or full time.
 * goals: [{ side, player, minute, note }], reds: [{ side, player, minute }], motm: { name, team }, pens: { home, away }.
 */
export async function renderScoreboardCard({ competition, round, home, away, homeScore, awayScore, status = 'FULL TIME', minute, info, goals = [], reds = [], motm, pens, sponsor, homeLogo, awayLogo }) {
  const [homeImg, awayImg] = await Promise.all([loadImage(homeLogo, 3000), loadImage(awayLogo, 3000)]);
  const c = doc().createElement('canvas'); c.width = W; c.height = H;
  const ctx = c.getContext('2d');
  const bg = ctx.createLinearGradient(0, 0, W * 0.4, H); bg.addColorStop(0, '#0F1A12'); bg.addColorStop(0.7, '#060906'); bg.addColorStop(1, '#060906');
  ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
  const glow = ctx.createRadialGradient(W / 2, 240, 10, W / 2, 240, 620); glow.addColorStop(0, 'rgba(191,254,0,.30)'); glow.addColorStop(1, 'rgba(191,254,0,0)');
  ctx.fillStyle = glow; ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = 'rgba(255,255,255,.035)'; ctx.lineWidth = 2;
  for (let x = 0; x < W; x += 72) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke(); }
  for (let y = 0; y < H; y += 72) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke(); }

  // Top line
  ctx.textBaseline = 'alphabetic'; ctx.textAlign = 'left'; ctx.font = '900 28px Inter, Arial, sans-serif';
  ctx.fillStyle = LIME; ctx.fillText('SKÔR', 64, 96); const sk = ctx.measureText('SKÔR ').width;
  ctx.fillStyle = 'rgba(255,255,255,.55)'; ctx.fillText('AFRICA', 64 + sk, 96);
  ctx.textAlign = 'right'; ctx.fillText(fit(ctx, String(competition || '').toUpperCase(), 600), W - 64, 96);

  // Status pill
  const live = /live/i.test(status);
  const label = live && minute != null ? `LIVE · ${minute}'` : String(status).toUpperCase();
  ctx.font = '900 30px Inter, Arial, sans-serif'; const pw = ctx.measureText(label).width + 70;
  roundRect(ctx, (W - pw) / 2, 150, pw, 64, 32); ctx.fillStyle = live ? '#FF5060' : LIME; ctx.fill();
  ctx.fillStyle = live ? '#FFFFFF' : '#071008'; ctx.textAlign = 'center'; ctx.fillText(label, W / 2, 193);

  // Crests, names, score
  const crest = (name, cx, color, img) => {
    if (img) {
      roundRect(ctx, cx - 95, 290, 190, 190, 56); ctx.fillStyle = '#FFFFFF'; ctx.fill();
      ctx.save(); roundRect(ctx, cx - 80, 305, 160, 160, 44); ctx.clip();
      const sc = Math.min(160 / img.width, 160 / img.height); const dw = img.width * sc, dh = img.height * sc;
      ctx.drawImage(img, cx - dw / 2, 385 - dh / 2, dw, dh); ctx.restore();
      ctx.textAlign = 'center';
    } else {
      roundRect(ctx, cx - 95, 290, 190, 190, 56); ctx.fillStyle = color; ctx.fill();
      ctx.fillStyle = '#071008'; ctx.font = '900 76px Inter, Arial, sans-serif'; ctx.textAlign = 'center'; ctx.fillText(initialsOf(name), cx, 412);
    }
    ctx.fillStyle = '#FFFFFF';
    const { lines, size } = fitLines(ctx, name, 300, { sizes: [42, 36, 30], maxLines: 2 }); const lh = size * 1.12;
    lines.forEach((l, i) => ctx.fillText(l, cx, 540 + i * lh));
  };
  crest(home, 210, LIME, homeImg); crest(away, W - 210, '#5BC0FF', awayImg);
  ctx.textAlign = 'center'; ctx.fillStyle = '#FFFFFF'; ctx.font = '900 210px Inter, Arial, sans-serif';
  ctx.fillText(String(homeScore ?? 0), W / 2 - 110, 470); ctx.fillText(String(awayScore ?? 0), W / 2 + 110, 470);
  ctx.fillStyle = 'rgba(255,255,255,.25)'; ctx.font = '900 110px Inter, Arial, sans-serif'; ctx.fillText('-', W / 2, 440);
  let y = 640;
  if (pens && pens.home != null && pens.away != null) {
    ctx.fillStyle = LIME; ctx.font = '900 34px Inter, Arial, sans-serif';
    ctx.fillText(`${pens.home} - ${pens.away} on penalties`, W / 2, y); y += 56;
  }
  if (info) { ctx.fillStyle = 'rgba(255,255,255,.55)'; ctx.font = '800 26px Inter, Arial, sans-serif'; ctx.fillText(fit(ctx, String(info).toUpperCase(), W - 128), W / 2, y); y += 30; }

  // Scorers and red cards
  ctx.font = '700 32px Inter, Arial, sans-serif';
  const listY = Math.max(y + 60, 760);
  const side = (s, x, align) => {
    ctx.textAlign = align;
    const rows = [
      ...goals.filter((g) => g.side === s).map((g) => ({ t: `${g.player || 'Goal'} ${g.minute != null ? `${g.minute}'` : ''}${g.note ? ` (${g.note})` : ''}`, m: Number(g.minute) || 0, icon: '⚽' })),
      ...reds.filter((r) => r.side === s).map((r) => ({ t: `${r.player || 'Red card'} ${r.minute != null ? `${r.minute}'` : ''}`, m: Number(r.minute) || 0, icon: '🟥' })),
    ].sort((a, b) => a.m - b.m).slice(0, 7);
    rows.forEach((r, i) => { ctx.fillStyle = 'rgba(255,255,255,.85)'; ctx.fillText(fit(ctx, align === 'left' ? `${r.icon} ${r.t}` : `${r.t} ${r.icon}`, 440), x, listY + i * 50); });
  };
  side('home', 72, 'left'); side('away', W - 72, 'right');

  // Man of the match
  if (motm?.name) {
    roundRect(ctx, 64, H - 290, W - 128, 120, 32); ctx.fillStyle = 'rgba(255,255,255,.06)'; ctx.fill();
    roundRect(ctx, 92, H - 266, 72, 72, 22); ctx.fillStyle = LIME; ctx.fill();
    ctx.fillStyle = '#071008'; ctx.textAlign = 'center'; ctx.font = '900 40px Inter, Arial, sans-serif'; ctx.fillText('★', 128, H - 216);
    ctx.textAlign = 'left'; ctx.fillStyle = 'rgba(255,255,255,.55)'; ctx.font = '800 22px Inter, Arial, sans-serif'; ctx.fillText('MAN OF THE MATCH', 190, H - 238);
    ctx.fillStyle = '#FFFFFF'; ctx.font = '900 36px Inter, Arial, sans-serif'; ctx.fillText(fit(ctx, motm.team ? `${motm.name} · ${motm.team}` : motm.name, W - 300), 190, H - 196);
  }
  // Footer
  ctx.textAlign = 'left'; ctx.fillStyle = 'rgba(255,255,255,.6)'; ctx.font = '700 24px Inter, Arial, sans-serif';
  ctx.fillText(fit(ctx, sponsor?.name ? `Presented by ${sponsor.name}` : (round ? String(round) : 'Live scores & stats at skor.africa'), 700), 64, H - 70);
  ctx.textAlign = 'right'; ctx.fillStyle = '#FFFFFF'; ctx.font = '900 34px Inter, Arial, sans-serif'; ctx.fillText('skor.africa', W - 64, H - 68);
  return blob(c);
}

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

/**
 * Player card for Status/Instagram. stats: [{ label, value }] (up to 4). rating is shown with its level
 * ("BASIC RATING" = goals, assists, cards and results only), so it never claims more than the data supports.
 */
export async function renderPlayerCard({ name, position, number, team, competition, rating, ratingLabel = 'BASIC RATING', stats = [], photo, verified = true }) {
  const c = doc().createElement('canvas'); c.width = W; c.height = H;
  const ctx = c.getContext('2d');
  const bg = ctx.createLinearGradient(0, 0, W * 0.6, H); bg.addColorStop(0, '#16301E'); bg.addColorStop(0.75, '#07100A'); bg.addColorStop(1, '#050806');
  ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
  const glow = ctx.createRadialGradient(W * 0.72, 120, 10, W * 0.72, 120, 760); glow.addColorStop(0, 'rgba(191,254,0,.38)'); glow.addColorStop(1, 'rgba(191,254,0,0)');
  ctx.fillStyle = glow; ctx.fillRect(0, 0, W, H);
  ctx.save(); ctx.globalAlpha = 0.05; ctx.strokeStyle = '#FFFFFF'; ctx.lineWidth = 6;
  for (let x = -H; x < W; x += 46) { ctx.beginPath(); ctx.moveTo(x, H); ctx.lineTo(x + H * 0.47, 0); ctx.stroke(); }
  ctx.restore();
  roundRect(ctx, 40, 40, W - 80, H - 80, 56); ctx.strokeStyle = 'rgba(191,254,0,.45)'; ctx.lineWidth = 4; ctx.stroke();

  // Photo or initials (right)
  const px = W - 110 - 400, py = 120, pw = 400, ph = 470;
  ctx.save(); roundRect(ctx, px, py, pw, ph, 48); ctx.clip();
  const pg = ctx.createLinearGradient(0, py, 0, py + ph); pg.addColorStop(0, '#2B4A33'); pg.addColorStop(1, '#13241A'); ctx.fillStyle = pg; ctx.fillRect(px, py, pw, ph);
  const img = await loadImage(photo);
  if (img) { const s = Math.max(pw / img.width, ph / img.height); const dw = img.width * s, dh = img.height * s; ctx.drawImage(img, px + (pw - dw) / 2, py + (ph - dh) / 2, dw, dh); }
  else { ctx.fillStyle = 'rgba(191,254,0,.85)'; ctx.font = '900 170px Inter, Arial, sans-serif'; ctx.textAlign = 'center'; ctx.fillText(initialsOf(name), px + pw / 2, py + ph / 2 + 60); }
  ctx.restore();

  // Rating (left)
  ctx.textAlign = 'left';
  if (rating != null && Number.isFinite(Number(rating))) {
    ctx.fillStyle = LIME; ctx.font = '900 190px Inter, Arial, sans-serif'; ctx.fillText(Number(rating).toFixed(1), 100, 300);
    ctx.fillStyle = '#FFFFFF'; ctx.font = '900 30px Inter, Arial, sans-serif'; ctx.fillText(ratingLabel, 104, 352);
  } else {
    ctx.fillStyle = LIME; ctx.font = '900 64px Inter, Arial, sans-serif'; ctx.fillText('SKÔR', 100, 260);
  }
  ctx.fillStyle = 'rgba(255,255,255,.6)'; ctx.font = '800 32px Inter, Arial, sans-serif';
  ctx.fillText([position, number != null && number !== '' ? `#${number}` : null].filter(Boolean).join(' · '), 104, 404);

  // Name and team
  ctx.fillStyle = '#FFFFFF';
  const { lines, size } = fitLines(ctx, String(name || 'Player').toUpperCase(), W - 200, { sizes: [104, 88, 74, 62], maxLines: 2 });
  lines.forEach((l, i) => ctx.fillText(l, 100, 720 + i * size * 1.02));
  const after = 720 + (lines.length - 1) * size * 1.02 + 62;
  ctx.fillStyle = 'rgba(255,255,255,.62)'; ctx.font = '700 34px Inter, Arial, sans-serif';
  ctx.fillText(fit(ctx, [team, competition].filter(Boolean).join(' · '), W - 200), 100, after);

  // Stats row
  const sy = Math.max(after + 110, 1000);
  const cols = stats.slice(0, 4); const cw = (W - 200) / Math.max(1, cols.length);
  cols.forEach((s, i) => {
    const cx = 100 + cw * i + cw / 2; ctx.textAlign = 'center';
    ctx.fillStyle = '#FFFFFF'; ctx.font = '900 92px Inter, Arial, sans-serif'; ctx.fillText(String(s.value ?? 0), cx, sy);
    ctx.fillStyle = 'rgba(255,255,255,.55)'; ctx.font = '900 24px Inter, Arial, sans-serif'; ctx.fillText(String(s.label).toUpperCase(), cx, sy + 44);
  });
  ctx.strokeStyle = 'rgba(255,255,255,.12)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(100, H - 170); ctx.lineTo(W - 100, H - 170); ctx.stroke();
  ctx.textAlign = 'left'; ctx.fillStyle = 'rgba(255,255,255,.6)'; ctx.font = '700 26px Inter, Arial, sans-serif';
  ctx.fillText(verified ? '✓ Verified by competition records' : 'Stats from SKOR Africa', 100, H - 112);
  ctx.textAlign = 'right'; ctx.fillStyle = '#FFFFFF'; ctx.font = '900 40px Inter, Arial, sans-serif'; ctx.fillText('skor.africa', W - 100, H - 108);
  return blob(c);
}

function drawCover(ctx, img, x, y, w, h) { const s = Math.max(w / img.width, h / img.height); const dw = img.width * s, dh = img.height * s; ctx.drawImage(img, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh); }

/**
 * Competition registration card: the player's photo, competition, team, number and a QR that opens the live pass check
 * (/pass/<code>). Shows "REGISTERED" only when the registration is approved; otherwise "REGISTRATION PENDING".
 * The QR proves registration only when scanned: gate officials still compare the photo with the person.
 */
export async function renderCompetitionPassCard({ name, photo, number, position, team, teamLogo, competition, competitionLogo, season, passUrl: url, status = 'ok', accent }) {
  const A = /^#[0-9a-f]{6}$/i.test(accent || '') ? accent : LIME;
  const rgb = (a) => { const v = parseInt(A.slice(1), 16); return `rgba(${v >> 16},${(v >> 8) & 255},${v & 255},${a})`; };
  const ink = (() => { const v = parseInt(A.slice(1), 16); return (0.299 * (v >> 16) + 0.587 * ((v >> 8) & 255) + 0.114 * (v & 255)) / 255 > 0.6 ? '#071008' : '#FFFFFF'; })();
  // Text in the competition colour must stay readable on the dark card: lighten dark colours.
  const textA = (() => { const v = parseInt(A.slice(1), 16); const r = v >> 16, g = (v >> 8) & 255, b = v & 255; if ((0.299 * r + 0.587 * g + 0.114 * b) / 255 > 0.45) return A; const up = (x) => Math.round(x + (255 - x) * 0.5); return `rgb(${up(r)},${up(g)},${up(b)})`; })();
  // Dark background tinted with the competition colour
  const tint = (k) => { const v = parseInt(A.slice(1), 16); const m = (x) => Math.round(x * k).toString(16).padStart(2, '0'); return `#${m(v >> 16)}${m((v >> 8) & 255)}${m(v & 255)}`; };
  const c = doc().createElement('canvas'); c.width = W; c.height = H;
  const ctx = c.getContext('2d');
  const bg = ctx.createLinearGradient(0, 0, W, H); bg.addColorStop(0, tint(0.16)); bg.addColorStop(0.55, '#07100A'); bg.addColorStop(1, '#040705');
  ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
  const glow = ctx.createRadialGradient(260, 380, 10, 260, 380, 720); glow.addColorStop(0, rgb(0.32)); glow.addColorStop(1, rgb(0));
  ctx.fillStyle = glow; ctx.fillRect(0, 0, W, H);
  ctx.save(); ctx.globalAlpha = 0.045; ctx.strokeStyle = '#FFFFFF'; ctx.lineWidth = 5;
  for (let x = -H; x < W; x += 42) { ctx.beginPath(); ctx.moveTo(x, H); ctx.lineTo(x + H * 0.47, 0); ctx.stroke(); }
  ctx.restore();
  roundRect(ctx, 36, 36, W - 72, H - 72, 54); ctx.strokeStyle = rgb(0.6); ctx.lineWidth = 4; ctx.stroke();

  const [photoImg, compImg, teamImg, qrImg] = await Promise.all([
    loadImage(photo), loadImage(competitionLogo, 3000), loadImage(teamLogo, 3000),
    url ? import('qrcode').then((m) => m.default.toDataURL(url, { width: 520, margin: 1, errorCorrectionLevel: 'M', color: { dark: '#071008', light: '#FFFFFF' } })).then((u) => loadImage(u)).catch(() => null) : null,
  ]);

  // Header: competition logo + name
  let hx = 96;
  if (compImg) { ctx.save(); roundRect(ctx, 96, 92, 96, 96, 22); ctx.clip(); ctx.fillStyle = '#FFFFFF'; ctx.fillRect(96, 92, 96, 96); drawCover(ctx, compImg, 96, 92, 96, 96); ctx.restore(); hx = 216; }
  ctx.textAlign = 'left'; ctx.fillStyle = textA; ctx.font = '900 26px Inter, Arial, sans-serif'; ctx.fillText('OFFICIAL PLAYER CARD', hx, 124);
  ctx.fillStyle = '#FFFFFF';
  const comp = fitLines(ctx, String(competition || 'Competition').toUpperCase(), W - hx - 96, { sizes: [44, 38, 32, 28], maxLines: 2 });
  comp.lines.forEach((l, i) => ctx.fillText(l, hx, 170 + i * comp.size * 1.05));
  const headBottom = 170 + (comp.lines.length - 1) * comp.size * 1.05;
  if (season) { ctx.fillStyle = 'rgba(255,255,255,.55)'; ctx.font = '700 26px Inter, Arial, sans-serif'; ctx.fillText(fit(ctx, season, W - hx - 96), hx, headBottom + 40); }

  // Photo (left)
  const px = 96, py = Math.max(270, headBottom + (season ? 76 : 50)), pw = 470, ph = 560;
  ctx.save(); roundRect(ctx, px, py, pw, ph, 44); ctx.clip();
  const pg = ctx.createLinearGradient(0, py, 0, py + ph); pg.addColorStop(0, '#2B4A33'); pg.addColorStop(1, '#13241A'); ctx.fillStyle = pg; ctx.fillRect(px, py, pw, ph);
  if (photoImg) drawCover(ctx, photoImg, px, py, pw, ph);
  else { ctx.fillStyle = rgb(0.9); ctx.font = '900 190px Inter, Arial, sans-serif'; ctx.textAlign = 'center'; ctx.fillText(initialsOf(name), px + pw / 2, py + ph / 2 + 66); }
  const shade = ctx.createLinearGradient(0, py + ph - 160, 0, py + ph); shade.addColorStop(0, 'rgba(0,0,0,0)'); shade.addColorStop(1, 'rgba(0,0,0,.65)'); ctx.fillStyle = shade; ctx.fillRect(px, py + ph - 160, pw, 160);
  ctx.restore();
  roundRect(ctx, px, py, pw, ph, 44); ctx.strokeStyle = 'rgba(255,255,255,.18)'; ctx.lineWidth = 3; ctx.stroke();
  if (number != null && number !== '') { ctx.textAlign = 'left'; ctx.fillStyle = '#FFFFFF'; ctx.font = '900 110px Inter, Arial, sans-serif'; ctx.fillText(`#${number}`, px + 28, py + ph - 30); }

  // Right column: status stamp, team, position, QR
  const rx = px + pw + 44, rw = W - 96 - rx;
  const ok = status !== 'pending' && status !== 'deny';
  roundRect(ctx, rx, py, rw, 74, 20); ctx.fillStyle = ok ? A : (status === 'deny' ? '#EF4444' : '#FCD34D'); ctx.fill();
  ctx.fillStyle = ok ? ink : (status === 'deny' ? '#FFFFFF' : '#071008'); ctx.font = '900 30px Inter, Arial, sans-serif'; ctx.textAlign = 'center';
  ctx.fillText(ok ? '✓ REGISTERED' : status === 'deny' ? 'NOT ELIGIBLE' : 'PENDING APPROVAL', rx + rw / 2, py + 48);
  ctx.textAlign = 'left';
  let ty = py + 134;
  if (teamImg) { ctx.save(); roundRect(ctx, rx, ty - 44, 60, 60, 14); ctx.clip(); ctx.fillStyle = '#FFFFFF'; ctx.fillRect(rx, ty - 44, 60, 60); drawCover(ctx, teamImg, rx, ty - 44, 60, 60); ctx.restore(); }
  const tx = teamImg ? rx + 76 : rx;
  ctx.fillStyle = 'rgba(255,255,255,.5)'; ctx.font = '800 20px Inter, Arial, sans-serif'; ctx.fillText('TEAM', tx, ty - 20);
  ctx.fillStyle = '#FFFFFF'; ctx.font = '900 32px Inter, Arial, sans-serif'; ctx.fillText(fit(ctx, team || '—', rw - (tx - rx)), tx, ty + 14);
  ty += 70;
  ctx.fillStyle = 'rgba(255,255,255,.5)'; ctx.font = '800 20px Inter, Arial, sans-serif'; ctx.fillText('POSITION', rx, ty);
  ctx.fillStyle = '#FFFFFF'; ctx.font = '900 32px Inter, Arial, sans-serif'; ctx.fillText(fit(ctx, position || '—', rw), rx, ty + 36);
  // QR
  const qs = Math.min(rw, py + ph - (ty + 66)); const qy = py + ph - qs;
  roundRect(ctx, rx, qy, rw, qs, 26); ctx.fillStyle = '#FFFFFF'; ctx.fill();
  if (qrImg) { const inner = Math.min(rw, qs) - 36; ctx.drawImage(qrImg, rx + (rw - inner) / 2, qy + (qs - inner) / 2, inner, inner); }

  // Name
  ctx.fillStyle = '#FFFFFF'; ctx.textAlign = 'left';
  const nm = fitLines(ctx, String(name || 'Player').toUpperCase(), W - 192, { sizes: [96, 82, 70, 58], maxLines: 2 });
  const ny = py + ph + 30 + nm.size;
  nm.lines.forEach((l, i) => ctx.fillText(l, 96, ny + i * nm.size * 1.02));
  const after = ny + (nm.lines.length - 1) * nm.size * 1.02;

  // Footer
  const fy = Math.max(after + 70, H - 150);
  ctx.strokeStyle = 'rgba(255,255,255,.12)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(96, fy - 46); ctx.lineTo(W - 96, fy - 46); ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,.62)'; ctx.font = '700 26px Inter, Arial, sans-serif'; ctx.fillText('Scan the QR to verify registration live', 96, fy);
  ctx.fillStyle = 'rgba(255,255,255,.4)'; ctx.font = '700 22px Inter, Arial, sans-serif'; ctx.fillText('Officials compare this photo with the player at the gate', 96, fy + 38);
  ctx.textAlign = 'right'; ctx.fillStyle = '#FFFFFF'; ctx.font = '900 40px Inter, Arial, sans-serif'; ctx.fillText('skor.africa', W - 96, fy + 10);
  return blob(c);
}

// ---------- Fan League share cards ----------
function flBackground(ctx) {
  const bg = ctx.createLinearGradient(0, 0, W * 0.4, H); bg.addColorStop(0, '#13291A'); bg.addColorStop(0.6, '#07100A'); bg.addColorStop(1, '#040705');
  ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
  const glow = ctx.createRadialGradient(W * 0.85, 80, 10, W * 0.85, 80, 700); glow.addColorStop(0, 'rgba(191,254,0,.26)'); glow.addColorStop(1, 'rgba(191,254,0,0)');
  ctx.fillStyle = glow; ctx.fillRect(0, 0, W, H);
  ctx.save(); ctx.globalAlpha = 0.04; ctx.strokeStyle = '#FFFFFF'; ctx.lineWidth = 5;
  for (let x = -H; x < W; x += 44) { ctx.beginPath(); ctx.moveTo(x, H); ctx.lineTo(x + H * 0.47, 0); ctx.stroke(); }
  ctx.restore();
}
async function flHead(ctx, { kicker, league, logo }) {
  const img = await loadImage(logo, 3000);
  let x = 72;
  if (img) { ctx.save(); roundRect(ctx, 72, 64, 84, 84, 20); ctx.clip(); ctx.fillStyle = '#FFFFFF'; ctx.fillRect(72, 64, 84, 84); drawCover(ctx, img, 72, 64, 84, 84); ctx.restore(); x = 176; }
  ctx.textAlign = 'left'; ctx.fillStyle = LIME; ctx.font = '900 26px Inter, Arial, sans-serif'; ctx.fillText(String(kicker).toUpperCase(), x, 96);
  ctx.fillStyle = '#FFFFFF'; ctx.font = '900 38px Inter, Arial, sans-serif'; ctx.fillText(fit(ctx, league, W - x - 72), x, 140);
}
function flFoot(ctx, line) {
  ctx.strokeStyle = 'rgba(255,255,255,.12)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(72, H - 132); ctx.lineTo(W - 72, H - 132); ctx.stroke();
  ctx.textAlign = 'left'; ctx.fillStyle = 'rgba(255,255,255,.65)'; ctx.font = '700 28px Inter, Arial, sans-serif'; ctx.fillText(fit(ctx, line, 640), 72, H - 74);
  ctx.textAlign = 'right'; ctx.fillStyle = '#FFFFFF'; ctx.font = '900 40px Inter, Arial, sans-serif'; ctx.fillText('skor.africa', W - 72, H - 70);
}
function crest(ctx, name, x, y, r) {
  ctx.fillStyle = 'rgba(255,255,255,.08)'; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = 'rgba(191,254,0,.5)'; ctx.lineWidth = 4; ctx.stroke();
  ctx.fillStyle = '#FFFFFF'; ctx.textAlign = 'center'; ctx.font = `900 ${Math.round(r * 0.72)}px Inter, Arial, sans-serif`; ctx.fillText(initialsOf(name), x, y + r * 0.26);
}

/** A Banta post as a shareable card (photo or text, author, team, match, likes). */
export async function renderBantaCard({ league, logo, author, team, kind, body, photo, platform, match, likes = 0, comments = 0 }) {
  const c = doc().createElement('canvas'); c.width = W; c.height = H; const ctx = c.getContext('2d');
  flBackground(ctx);
  await flHead(ctx, { kicker: 'Banta', league, logo });
  let y = 200;
  const img = kind === 'photo' ? await loadImage(photo, 5000) : null;
  if (img) {
    const ph = 640; ctx.save(); roundRect(ctx, 72, y, W - 144, ph, 36); ctx.clip(); drawCover(ctx, img, 72, y, W - 144, ph); ctx.restore(); y += ph + 50;
  } else if (kind === 'video') {
    roundRect(ctx, 72, y, W - 144, 200, 32); ctx.fillStyle = 'rgba(191,254,0,.12)'; ctx.fill();
    ctx.fillStyle = LIME; ctx.beginPath(); ctx.moveTo(150, y + 60); ctx.lineTo(150, y + 140); ctx.lineTo(215, y + 100); ctx.closePath(); ctx.fill();
    ctx.textAlign = 'left'; ctx.fillStyle = '#FFFFFF'; ctx.font = '900 46px Inter, Arial, sans-serif'; ctx.fillText(`Watch on ${platform || 'social'}`, 260, y + 116); y += 250;
  } else { y += 30; }
  ctx.textAlign = 'left'; ctx.fillStyle = '#FFFFFF';
  const room = H - 300 - y;
  if (body) {
    const sizes = img ? [44, 38, 32] : [72, 60, 50, 42, 36];
    const { lines, size } = fitLines(ctx, img ? body : `“${body}”`, W - 144, { sizes, maxLines: Math.max(2, Math.floor(room / ((img ? 44 : 60) * 1.25))), weight: img ? 700 : 900 });
    lines.forEach((l, i) => ctx.fillText(l, 72, y + size + i * size * 1.22)); y += size + lines.length * size * 1.22;
  }
  ctx.fillStyle = LIME; ctx.font = '900 34px Inter, Arial, sans-serif'; ctx.fillText(fit(ctx, author || 'Fan', W - 144), 72, Math.min(y + 60, H - 230));
  ctx.fillStyle = 'rgba(255,255,255,.6)'; ctx.font = '700 28px Inter, Arial, sans-serif';
  ctx.fillText(fit(ctx, [team, match].filter(Boolean).join(' · '), W - 144), 72, Math.min(y + 104, H - 186));
  flFoot(ctx, `♥ ${likes}  ·  💬 ${comments}  ·  Join the conversation on Banta`);
  return blob(c);
}

/** The day's fixtures for a competition, with "predict and win" call to action. fixtures: [{ home, away, time, venue }] */
export async function renderFixturesDayCard({ league, logo, competition, date, fixtures = [], points }) {
  const c = doc().createElement('canvas'); c.width = W; c.height = H; const ctx = c.getContext('2d');
  flBackground(ctx);
  await flHead(ctx, { kicker: competition ? 'Fixtures' : 'Matchday', league: competition || league, logo });
  ctx.textAlign = 'left'; ctx.fillStyle = '#FFFFFF'; ctx.font = '900 92px Inter, Arial, sans-serif';
  const d = date ? new Date(`${date}T12:00:00`) : null;
  ctx.fillText(d ? d.toLocaleDateString('en-GB', { weekday: 'long' }).toUpperCase() : 'TODAY', 72, 290);
  ctx.fillStyle = LIME; ctx.font = '900 44px Inter, Arial, sans-serif'; ctx.fillText(d ? d.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }) : '', 72, 350);
  const list = fixtures.slice(0, 7); const rowH = Math.min(118, Math.floor((H - 560) / Math.max(1, list.length)));
  list.forEach((f, i) => {
    const y = 410 + i * rowH;
    roundRect(ctx, 72, y, W - 144, rowH - 16, 24); ctx.fillStyle = 'rgba(255,255,255,.06)'; ctx.fill();
    const mid = y + (rowH - 16) / 2;
    ctx.fillStyle = LIME; ctx.textAlign = 'center'; ctx.font = '900 34px Inter, Arial, sans-serif'; ctx.fillText(f.time ? String(f.time).slice(0, 5) : 'TBC', 160, mid + 12);
    ctx.fillStyle = '#FFFFFF'; ctx.font = '900 34px Inter, Arial, sans-serif';
    ctx.textAlign = 'right'; ctx.fillText(fit(ctx, f.home, 330), 600, mid + (f.venue ? 2 : 12));
    ctx.textAlign = 'center'; ctx.fillStyle = 'rgba(255,255,255,.4)'; ctx.font = '900 28px Inter, Arial, sans-serif'; ctx.fillText('VS', 650, mid + (f.venue ? 2 : 12));
    ctx.textAlign = 'left'; ctx.fillStyle = '#FFFFFF'; ctx.font = '900 34px Inter, Arial, sans-serif'; ctx.fillText(fit(ctx, f.away, 270), 700, mid + (f.venue ? 2 : 12));
    if (f.venue) { ctx.textAlign = 'center'; ctx.fillStyle = 'rgba(255,255,255,.45)'; ctx.font = '700 22px Inter, Arial, sans-serif'; ctx.fillText(fit(ctx, f.venue, 600), 650, mid + 36); }
  });
  if (fixtures.length > list.length) { ctx.textAlign = 'center'; ctx.fillStyle = 'rgba(255,255,255,.55)'; ctx.font = '700 26px Inter, Arial, sans-serif'; ctx.fillText(`+ ${fixtures.length - list.length} more`, W / 2, 410 + list.length * rowH + 20); }
  flFoot(ctx, points ? `Predict the scores · exact score = ${points} pts` : 'Predict the scores on SKOR Africa');
  return blob(c);
}

/** One fixture as a "predict this match" card. */
export async function renderFixtureCard({ league, logo, competition, home, away, homeLogo, awayLogo, date, time, venue, round, points, predictions }) {
  const c = doc().createElement('canvas'); c.width = W; c.height = H; const ctx = c.getContext('2d');
  flBackground(ctx);
  await flHead(ctx, { kicker: round ? `Fixture · ${round}` : 'Fixture', league: competition || league, logo });
  const [hl, al] = await Promise.all([loadImage(homeLogo, 3000), loadImage(awayLogo, 3000)]);
  const drawSide = (img, name, cx) => {
    if (img) { ctx.save(); ctx.beginPath(); ctx.arc(cx, 470, 130, 0, Math.PI * 2); ctx.clip(); ctx.fillStyle = '#FFFFFF'; ctx.fillRect(cx - 130, 340, 260, 260); drawCover(ctx, img, cx - 130, 340, 260, 260); ctx.restore(); }
    else crest(ctx, name, cx, 470, 130);
    ctx.fillStyle = '#FFFFFF'; ctx.textAlign = 'center';
    const { lines, size } = fitLines(ctx, String(name || '').toUpperCase(), 380, { sizes: [52, 44, 38, 32], maxLines: 2 });
    lines.forEach((l, i) => ctx.fillText(l, cx, 680 + i * size * 1.1));
  };
  drawSide(hl, home, 270); drawSide(al, away, W - 270);
  ctx.fillStyle = LIME; ctx.textAlign = 'center'; ctx.font = '900 96px Inter, Arial, sans-serif'; ctx.fillText('VS', W / 2, 500);
  const d = date ? new Date(`${date}T12:00:00`) : null;
  roundRect(ctx, 150, 830, W - 300, 170, 36); ctx.fillStyle = 'rgba(255,255,255,.07)'; ctx.fill();
  ctx.fillStyle = '#FFFFFF'; ctx.font = '900 54px Inter, Arial, sans-serif';
  ctx.fillText([d ? d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' }) : 'Date TBC', time ? String(time).slice(0, 5) : null].filter(Boolean).join(' · '), W / 2, 905);
  if (venue) { ctx.fillStyle = 'rgba(255,255,255,.6)'; ctx.font = '700 32px Inter, Arial, sans-serif'; ctx.fillText(fit(ctx, venue, W - 360), W / 2, 960); }
  roundRect(ctx, 200, 1040, W - 400, 96, 48); ctx.fillStyle = LIME; ctx.fill();
  ctx.fillStyle = '#071008'; ctx.font = '900 38px Inter, Arial, sans-serif'; ctx.fillText(points ? `PREDICT & WIN ${points} PTS` : 'PREDICT THE SCORE', W / 2, 1102);
  flFoot(ctx, predictions ? `${predictions} fans have predicted · ${league}` : league);
  return blob(c);
}


// Calm cinematic backdrop: deep base, soft stage light behind the score, faint cool counter-light, vignette, fine grain.
function cinematicBackground(ctx) {
  const base = ctx.createLinearGradient(0, 0, 0, H); base.addColorStop(0, '#0B120D'); base.addColorStop(0.55, '#060907'); base.addColorStop(1, '#030504');
  ctx.fillStyle = base; ctx.fillRect(0, 0, W, H);
  const stage = ctx.createRadialGradient(W / 2, 330, 0, W / 2, 330, 640); stage.addColorStop(0, 'rgba(191,254,0,.16)'); stage.addColorStop(0.45, 'rgba(120,170,20,.07)'); stage.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = stage; ctx.fillRect(0, 0, W, H);
  const cool = ctx.createRadialGradient(W * 0.92, H * 0.88, 0, W * 0.92, H * 0.88, 620); cool.addColorStop(0, 'rgba(56,189,248,.08)'); cool.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = cool; ctx.fillRect(0, 0, W, H);
  const vig = ctx.createRadialGradient(W / 2, H * 0.45, H * 0.35, W / 2, H * 0.45, H * 0.85); vig.addColorStop(0, 'rgba(0,0,0,0)'); vig.addColorStop(1, 'rgba(0,0,0,.55)');
  ctx.fillStyle = vig; ctx.fillRect(0, 0, W, H);
  const img = ctx.getImageData(0, 0, W, H), d = img.data;
  for (let i = 0; i < d.length; i += 4) { const n = (Math.random() - 0.5) * 10; d[i] += n; d[i + 1] += n; d[i + 2] += n; }
  ctx.putImageData(img, 0, 0);
}
/**
 * Scoreboard card for set sports, tennis and basketball (1080x1350). model: from modelFromPoints / modelFromBasketball.
 * leaders: [{ name, team, line }] (up to 3).
 */
export async function renderSportScoreboardCard({ competition, home, away, homeLogo, awayLogo, model, leaders = [], info }) {
  const [hImg, aImg] = await Promise.all([loadImage(homeLogo, 3000), loadImage(awayLogo, 3000)]);
  const c = doc().createElement('canvas'); c.width = W; c.height = H;
  const ctx = c.getContext('2d');
  cinematicBackground(ctx);
  await flHead(ctx, { kicker: `${model.sport} · ${model.final ? 'Final' : 'Live'}`, league: competition || 'SKOR Africa' });
  // status pill
  ctx.font = '900 26px Inter, Arial, sans-serif'; const pill = model.final ? 'FINAL' : '● LIVE'; const pw = ctx.measureText(pill).width + 44;
  ctx.fillStyle = model.final ? LIME : 'rgba(239,68,68,.22)'; roundRect(ctx, W - 72 - pw, 70, pw, 52, 26); ctx.fill();
  ctx.fillStyle = model.final ? '#000' : '#FCA5A5'; ctx.textAlign = 'center'; ctx.fillText(pill, W - 72 - pw / 2, 105);
  const AWAY = '#7DD3FC';
  const team = (img, name, cx, side) => {
    const r = 104, cy = 360;
    const ring = model.server === side || (model.final && model.winner === side);
    ctx.save(); ctx.beginPath(); ctx.arc(cx, cy, r + 10, 0, Math.PI * 2); ctx.strokeStyle = ring ? (side === 'home' ? LIME : AWAY) : 'rgba(255,255,255,.14)'; ctx.lineWidth = 6; ctx.stroke(); ctx.restore();
    if (img) { ctx.save(); ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.clip(); ctx.fillStyle = '#fff'; ctx.fillRect(cx - r, cy - r, r * 2, r * 2); drawCover(ctx, img, cx - r, cy - r, r * 2, r * 2); ctx.restore(); }
    else crest(ctx, name, cx, cy, r);
    ctx.fillStyle = '#FFFFFF'; ctx.textAlign = 'center';
    const lines = fitLines(ctx, name, 330, { sizes: [40, 34, 30], maxLines: 2, weight: 900 });
    lines.lines.forEach((ln, i) => { ctx.font = `900 ${lines.size}px Inter, Arial, sans-serif`; ctx.fillText(ln, cx, 520 + i * (lines.size + 6)); });
    if (model.server === side) { ctx.fillStyle = side === 'home' ? LIME : AWAY; ctx.font = '900 22px Inter, Arial, sans-serif'; ctx.fillText('● SERVING', cx, 520 + lines.lines.length * (lines.size + 6) + 14); }
    if (model.final && model.winner === side) { ctx.fillStyle = LIME; ctx.font = '900 22px Inter, Arial, sans-serif'; ctx.fillText('WINNER', cx, 520 + lines.lines.length * (lines.size + 6) + 14); }
  };
  team(hImg, home, 230, 'home'); team(aImg, away, W - 230, 'away');
  // main score
  const big = Math.max(Number(model.main.home) || 0, Number(model.main.away) || 0); const msz = big >= 100 ? 92 : big >= 10 ? 116 : 168; const off = big >= 100 ? 96 : big >= 10 ? 90 : 80;
  ctx.textAlign = 'center'; ctx.fillStyle = '#FFFFFF'; ctx.font = `900 ${msz}px Inter, Arial, sans-serif`;
  ctx.fillText(`${model.main.home}`, W / 2 - off, 420); ctx.fillText(`${model.main.away}`, W / 2 + off, 420);
  ctx.fillStyle = 'rgba(255,255,255,.3)'; ctx.font = '900 90px Inter, Arial, sans-serif'; ctx.fillText(':', W / 2, 400);
  ctx.fillStyle = 'rgba(255,255,255,.5)'; ctx.font = '900 22px Inter, Arial, sans-serif'; ctx.fillText(String(model.mainLabel).toUpperCase(), W / 2, 466);
  // current set / quarter
  let y = 650;
  if (model.current) {
    const label = String(model.current.label).toUpperCase(); ctx.font = '900 22px Inter, Arial, sans-serif'; const lw = Math.max(ctx.measureText(label).width + 220, 380);
    ctx.fillStyle = 'rgba(255,255,255,.07)'; roundRect(ctx, W / 2 - lw / 2, y - 58, lw, 84, 26); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,.6)'; ctx.fillText(label, W / 2, y - 8);
    ctx.font = '900 54px Inter, Arial, sans-serif'; ctx.fillStyle = LIME; ctx.fillText(String(model.current.home), W / 2 - lw / 2 + 56, y + 4); ctx.fillStyle = AWAY; ctx.fillText(String(model.current.away), W / 2 + lw / 2 - 56, y + 4);
    y += 70;
  }
  // set strip
  const units = model.units.slice(0, 7);
  if (units.length) {
    const cw = Math.min(104, (W - 144 - 240) / units.length), x0 = 72 + 240;
    ctx.font = '900 22px Inter, Arial, sans-serif'; ctx.fillStyle = 'rgba(255,255,255,.45)';
    units.forEach((u, i) => { ctx.textAlign = 'center'; ctx.fillText(u.label, x0 + i * cw + cw / 2, y + 20); });
    [['home', home, LIME], ['away', away, AWAY]].forEach(([side, name, col], r) => {
      const ry = y + 40 + r * 88;
      ctx.textAlign = 'left'; ctx.fillStyle = 'rgba(255,255,255,.8)'; ctx.font = '800 28px Inter, Arial, sans-serif'; ctx.fillText(fit(ctx, name, 220), 72, ry + 50);
      units.forEach((u, i) => {
        const mine = Number(u[side]), theirs = Number(u[side === 'home' ? 'away' : 'home']); const lead = u.done && mine > theirs;
        ctx.fillStyle = !u.done ? 'rgba(255,255,255,.14)' : lead ? (side === 'home' ? 'rgba(191,254,0,.18)' : 'rgba(125,211,252,.18)') : 'rgba(255,255,255,.05)';
        roundRect(ctx, x0 + i * cw + 6, ry, cw - 12, 74, 16); ctx.fill();
        ctx.textAlign = 'center'; ctx.fillStyle = lead ? col : !u.done ? '#FFFFFF' : 'rgba(255,255,255,.6)'; ctx.font = '900 36px Inter, Arial, sans-serif'; ctx.fillText(String(u[side] ?? '-'), x0 + i * cw + cw / 2, ry + 50);
      });
    });
    y += 40 + 2 * 88 + 30;
  }
  // leaders
  const top = leaders.slice(0, 3);
  if (top.length && y < H - 330) {
    ctx.textAlign = 'left'; ctx.fillStyle = LIME; ctx.font = '900 22px Inter, Arial, sans-serif'; ctx.fillText('TOP PERFORMERS', 72, y + 10);
    top.forEach((p, i) => {
      const ry = y + 34 + i * 70; if (ry > H - 210) return;
      ctx.fillStyle = 'rgba(255,255,255,.05)'; roundRect(ctx, 72, ry, W - 144, 58, 16); ctx.fill();
      ctx.fillStyle = '#FFFFFF'; ctx.font = '800 26px Inter, Arial, sans-serif'; ctx.fillText(fit(ctx, `${p.name}${p.team ? ` · ${p.team}` : ''}`, 560), 96, ry + 38);
      ctx.textAlign = 'right'; ctx.fillStyle = 'rgba(255,255,255,.7)'; ctx.font = '700 24px Inter, Arial, sans-serif'; ctx.fillText(fit(ctx, p.line, 340), W - 96, ry + 38); ctx.textAlign = 'left';
    });
  }
  flFoot(ctx, info || model.footer || '');
  return blob(c);
}

// ---------- Lineup card ----------
const lineRow = (p) => {
  const pos = String(p.position || '').toLowerCase().trim();
  if (p.is_goalkeeper || /^(gk|g|goal)/.test(pos)) return 0;
  if (/(mid|^cm|^cdm|^dm|^am|^cam|^lm|^rm|^m$)/.test(pos)) return 2;
  if (/(def|back|^cb|^lb|^rb|wb|^d$|sweeper)/.test(pos)) return 1;
  if (/(for|str|wing|^st|^cf|^lw|^rw|att|^f$)/.test(pos)) return 3;
  return -1;
};
/** Rows from the goal line up: [keeper], defence, midfield, attack. Unknown positions fill the rows evenly. */
function lineupRows(starters) {
  const gk = starters.filter((p) => lineRow(p) === 0).slice(0, 1);
  const out = starters.filter((p) => !gk.includes(p));
  const known = out.filter((p) => lineRow(p) > 0);
  if (known.length >= out.length / 2) {
    const rows = [[], [], []];
    known.forEach((p) => rows[lineRow(p) - 1].push(p));
    out.filter((p) => lineRow(p) < 0).forEach((p) => { const r = rows.reduce((m, x, i) => (x.length < rows[m].length ? i : m), 0); rows[r].push(p); });
    return [gk, ...rows.filter((r) => r.length)];
  }
  const n = out.length, k = n >= 5 ? 3 : n >= 2 ? 2 : 1, rows = [];
  let i = 0;
  for (let r = 0; r < k; r++) { const size = Math.round((n - i) / (k - r)); rows.push(out.slice(i, i + size)); i += size; }
  return [gk, ...rows];
}
const surname = (name) => { const parts = String(name || '').trim().split(/\s+/); return parts.length > 1 ? parts.slice(1).join(' ') : parts[0] || ''; };

/**
 * Lineup card: team crest, starting players on a pitch (by position) with shirt numbers, captain and keeper, and the bench.
 * players: [{ display_name, jersey_number, position, is_starting, is_captain, is_goalkeeper }]
 */
export async function renderLineupCard({ competition, team, teamLogo, opponent, isHome = true, date, time, venue, players = [], color, status, sponsor }) {
  const { c, ctx } = canvas();
  const kit = /^#[0-9a-f]{6}$/i.test(color || '') ? color : LIME;
  const starters = players.filter((p) => p.is_starting);
  const bench = players.filter((p) => !p.is_starting);
  const comp = competition && competition.length > 34 ? `${competition.slice(0, 33).trim()}…` : competition;
  const kicker = `${starters.length === 11 ? 'Starting XI' : `Starting ${starters.length || ''}`.trim()}${comp ? ` · ${comp}` : ''}`;
  const when = date ? new Date(`${String(date).slice(0, 10)}T12:00:00`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' }) : null;
  header(ctx, kicker, team || 'Lineup', [opponent && `${isHome ? 'vs' : '@'} ${opponent}`, when, time && String(time).slice(0, 5), venue].filter(Boolean).join(' · '));
  const logo = await loadImage(teamLogo);
  if (logo) { ctx.save(); ctx.beginPath(); ctx.arc(W - 124, 150, 62, 0, Math.PI * 2); ctx.closePath(); ctx.fillStyle = '#fff'; ctx.fill(); ctx.clip(); ctx.drawImage(logo, W - 186, 88, 124, 124); ctx.restore(); }
  // Pitch
  const px = 64, py = 262, pw = W - 128, ph = 760;
  const g = ctx.createLinearGradient(0, py, 0, py + ph); g.addColorStop(0, '#0F3D24'); g.addColorStop(1, '#0A2A19');
  ctx.fillStyle = g; ctx.fillRect(px, py, pw, ph);
  for (let s = 0; s < 8; s++) if (s % 2) { ctx.fillStyle = 'rgba(255,255,255,.025)'; ctx.fillRect(px, py + (ph / 8) * s, pw, ph / 8); }
  ctx.strokeStyle = 'rgba(255,255,255,.22)'; ctx.lineWidth = 3;
  ctx.strokeRect(px, py, pw, ph);
  ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(px + pw, py); ctx.stroke();
  ctx.beginPath(); ctx.arc(W / 2, py, 110, 0, Math.PI); ctx.stroke();   // half-way circle at the top edge
  ctx.strokeRect(W / 2 - 230, py + ph - 170, 460, 170); ctx.strokeRect(W / 2 - 110, py + ph - 64, 220, 64);
  // Players
  const rows = lineupRows(starters).filter((r) => r.length);
  const usable = ph - 140, step = rows.length > 1 ? usable / (rows.length - 1) : 0;
  rows.forEach((row, ri) => {
    const y = py + ph - 90 - ri * step;
    row.forEach((p, i) => {
      const x = px + (pw / (row.length + 1)) * (i + 1);
      const gkRow = ri === 0 && (p.is_goalkeeper || lineRow(p) === 0);
      ctx.beginPath(); ctx.arc(x, y, 40, 0, Math.PI * 2); ctx.fillStyle = gkRow ? '#FFD84D' : kit; ctx.fill();
      ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(0,0,0,.35)'; ctx.stroke();
      ctx.textAlign = 'center'; ctx.fillStyle = '#071008'; ctx.font = '900 34px Inter, Arial, sans-serif'; ctx.fillText(p.jersey_number != null ? String(p.jersey_number) : '–', x, y + 12);
      if (p.is_captain) { ctx.beginPath(); ctx.arc(x + 34, y - 30, 16, 0, Math.PI * 2); ctx.fillStyle = '#FFFFFF'; ctx.fill(); ctx.fillStyle = '#071008'; ctx.font = '900 20px Inter, Arial, sans-serif'; ctx.fillText('C', x + 34, y - 23); }
      const maxW = Math.min(240, pw / (row.length + 0.4));
      ctx.fillStyle = '#FFFFFF'; ctx.font = '800 26px Inter, Arial, sans-serif'; ctx.fillText(fit(ctx, surname(p.display_name), maxW), x, y + 76);
    });
  });
  if (!starters.length) { ctx.textAlign = 'center'; ctx.fillStyle = 'rgba(255,255,255,.6)'; ctx.font = '800 34px Inter, Arial, sans-serif'; ctx.fillText('Starting players not marked yet', W / 2, py + ph / 2); }
  // Bench
  if (bench.length) {
    ctx.textAlign = 'left'; ctx.fillStyle = LIME; ctx.font = '900 24px Inter, Arial, sans-serif'; ctx.fillText('SUBSTITUTES', 64, py + ph + 52);
    ctx.font = '700 25px Inter, Arial, sans-serif'; ctx.fillStyle = 'rgba(255,255,255,.85)';
    const colW = (W - 128) / 3;
    bench.slice(0, 12).forEach((p, i) => { const col = i % 3, line = Math.floor(i / 3); ctx.fillText(fit(ctx, `${p.jersey_number ?? '–'}  ${p.display_name}`, colW - 16), 64 + col * colW, py + ph + 92 + line * 36); });
    if (bench.length > 12) { ctx.fillStyle = 'rgba(255,255,255,.5)'; ctx.fillText(`+${bench.length - 12} more`, 64, py + ph + 92 + 4 * 36); }
  }
  if (status) { ctx.textAlign = 'left'; ctx.fillStyle = 'rgba(255,255,255,.45)'; ctx.font = '700 22px Inter, Arial, sans-serif'; ctx.fillText(status, 64, H - 92); }
  footer(ctx, sponsor);
  return blob(c);
}
