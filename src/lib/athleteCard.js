// Athlete share cards drawn on the device: square 1080×1080 (feed) and story 1080×1920 (Status / Stories).
// Platform brand colours; Bebas Neue for the name, Inter for the rest.

const LIME = "#BFFE00";
const doc = () => globalThis.document;
const RC = (r) => (r == null ? "#2A3135" : r >= 9 ? LIME : r >= 7 ? "#7BD88F" : "#F5B82E");

function loadImage(src, ms = 5000) {
  return new Promise((resolve) => {
    if (!src) { resolve(null); return; }
    const img = new globalThis.Image(); img.crossOrigin = "anonymous";
    const t = globalThis.setTimeout(() => resolve(null), ms);
    img.onload = () => { globalThis.clearTimeout(t); resolve(img); };
    img.onerror = () => { globalThis.clearTimeout(t); resolve(null); };
    img.src = src;
  });
}
function rr(ctx, x, y, w, h, r) { ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); }
function fit(ctx, text, max) { let t = String(text ?? ""); while (t.length > 3 && ctx.measureText(t).width > max) t = `${t.slice(0, -2)}…`; return t; }
function nameLines(ctx, name, max, sizes) {
  const words = String(name || "").toUpperCase().split(/\s+/).filter(Boolean);
  for (const size of sizes) {
    ctx.font = `400 ${size}px "Bebas Neue", Impact, sans-serif`;
    const lines = [];
    for (const w of words) { const l = lines[lines.length - 1]; if (l && ctx.measureText(`${l} ${w}`).width <= max) lines[lines.length - 1] = `${l} ${w}`; else lines.push(w); }
    if (lines.length <= 2 && lines.every((l) => ctx.measureText(l).width <= max)) return { lines, size };
  }
  const size = sizes[sizes.length - 1]; ctx.font = `400 ${size}px "Bebas Neue", Impact, sans-serif`;
  return { lines: [fit(ctx, words.join(" "), max)], size };
}

/**
 * format: "square" | "story". stats: up to 4 [{label, value}]. honour: e.g. "GOLDEN BOOT · IHFL S6".
 */
export async function renderAthleteCard({ format = "square", name, position, number, team, competition, rating, stats = [], honour, photo, verified = false }) {
  const W = 1080, H = format === "story" ? 1920 : 1080;
  try { await doc().fonts?.load?.('400 100px "Bebas Neue"'); } catch { /* system font fallback */ }
  const c = doc().createElement("canvas"); c.width = W; c.height = H;
  const ctx = c.getContext("2d");
  ctx.fillStyle = "#07090A"; ctx.fillRect(0, 0, W, H);
  const glow = ctx.createRadialGradient(W * 0.78, H * 0.18, 10, W * 0.78, H * 0.18, W * 0.85);
  glow.addColorStop(0, "rgba(191,254,0,.22)"); glow.addColorStop(1, "rgba(191,254,0,0)");
  ctx.fillStyle = glow; ctx.fillRect(0, 0, W, H);


  const pad = 72;
  const story = format === "story";
  // Photo
  const pw = story ? W - pad * 2 : 440, ph = story ? 900 : 550;
  const px = story ? pad : W - pad - pw, py = story ? 220 : 120;
  const img = await loadImage(photo);
  ctx.save(); rr(ctx, px, py, pw, ph, 36); ctx.clip();
  ctx.fillStyle = "#111416"; ctx.fillRect(px, py, pw, ph);
  if (img) { const s = Math.max(pw / img.width, ph / img.height); const dw = img.width * s, dh = img.height * s; ctx.drawImage(img, px + (pw - dw) / 2, py + (ph - dh) * 0.2, dw, dh); }
  else { ctx.fillStyle = "rgba(191,254,0,.5)"; ctx.font = '400 220px "Bebas Neue", Impact, sans-serif'; ctx.textAlign = "center"; ctx.fillText(String(name || "?").split(/\s+/).map((w) => w[0]).join("").slice(0, 2).toUpperCase(), px + pw / 2, py + ph / 2 + 80); }
  const fade = ctx.createLinearGradient(0, py + ph * 0.55, 0, py + ph); fade.addColorStop(0, "rgba(7,9,10,0)"); fade.addColorStop(1, "rgba(7,9,10,.85)");
  ctx.fillStyle = fade; ctx.fillRect(px, py, pw, ph);
  ctx.restore();

  // Top bar: brand + verified
  ctx.textAlign = "left"; ctx.fillStyle = LIME; ctx.font = '400 56px "Bebas Neue", Impact, sans-serif'; ctx.fillText("SKOR", pad, story ? 130 : 110);
  ctx.fillStyle = "#9AA3A8"; ctx.font = "700 24px Inter, Arial, sans-serif";
  ctx.fillText(verified ? "SKOR VERIFIED RECORD" : "SKOR MATCH RECORD", pad, story ? 168 : 148);

  // Rating badge
  if (rating != null && Number.isFinite(Number(rating))) {
    const bx = story ? W - pad - 236 : pad, by = story ? py + 40 : 200;
    if (story) { ctx.save(); rr(ctx, bx, by, 200, 168, 28); ctx.fillStyle = "rgba(7,9,10,.82)"; ctx.fill(); ctx.restore(); }
    ctx.textAlign = story ? "center" : "left"; ctx.fillStyle = RC(Number(rating));
    ctx.font = `400 ${story ? 104 : 170}px "Bebas Neue", Impact, sans-serif`;
    ctx.fillText(Number(rating).toFixed(1), story ? bx + 100 : bx - 6, story ? by + 110 : by + 150);
    ctx.fillStyle = "#C9D0D3"; ctx.font = `800 ${story ? 16 : 24}px Inter, Arial, sans-serif`;
    ctx.fillText("AVG SKOR RATING", story ? bx + 100 : bx, story ? by + 146 : by + 192);
  }

  // Square: stats 2×2 under the rating (left), honour pill, then name. Story: honour and stats below the name.
  const cols = stats.slice(0, 4);
  const tile = (s, x, y0, cw, ch, big, small) => {
    ctx.save(); rr(ctx, x, y0, cw, ch, 20); ctx.fillStyle = "#111416"; ctx.fill(); ctx.strokeStyle = "#1C2124"; ctx.lineWidth = 2; ctx.stroke(); ctx.restore();
    ctx.textAlign = "center"; ctx.fillStyle = s.hi ? LIME : "#F4F6F5"; ctx.font = `400 ${big}px "Bebas Neue", Impact, sans-serif`;
    ctx.fillText(String(s.value ?? 0), x + cw / 2, y0 + ch * 0.6);
    ctx.fillStyle = "#9AA3A8"; ctx.font = `800 ${small}px Inter, Arial, sans-serif`; ctx.fillText(String(s.label).toUpperCase(), x + cw / 2, y0 + ch * 0.86);
  };
  const pill = (text, y0) => {
    ctx.font = "800 24px Inter, Arial, sans-serif"; ctx.textAlign = "left";
    const tw = Math.min(W - pad * 2, ctx.measureText(text).width + 48);
    ctx.save(); rr(ctx, pad, y0, tw, 52, 26); ctx.fillStyle = "rgba(191,254,0,.14)"; ctx.fill(); ctx.restore();
    ctx.fillStyle = LIME; ctx.fillText(fit(ctx, text, tw - 48), pad + 24, y0 + 35);
  };
  if (!story) {
    const colW = px - pad - 32, cw = (colW - 16) / 2, ch = 112;
    cols.forEach((s, i) => tile(s, pad + (i % 2) * (cw + 16), 440 + Math.floor(i / 2) * (ch + 16), cw, ch, 64, 17));
    ctx.textAlign = "right"; ctx.fillStyle = "#F4F6F5"; ctx.font = "800 28px Inter, Arial, sans-serif"; ctx.fillText("skor.africa", W - pad, 92);
    if (honour) pill(honour, 700);
  }
  const nameTop = story ? py + ph + 120 : (honour ? 850 : 810);
  ctx.textAlign = "left"; ctx.fillStyle = "#F4F6F5";
  const { lines, size } = nameLines(ctx, name, W - pad * 2, story ? [150, 128, 108, 92] : [116, 100, 88, 76]);
  lines.forEach((l, i) => ctx.fillText(l, pad, nameTop + i * size * 0.92));
  let y = nameTop + (lines.length - 1) * size * 0.92 + 52;
  ctx.fillStyle = "#C9D0D3"; ctx.font = "700 30px Inter, Arial, sans-serif";
  ctx.fillText(fit(ctx, [position, number ? `#${number}` : null, team].filter(Boolean).join(" · "), W - pad * 2), pad, y);
  if (competition) { y += 40; ctx.fillStyle = "#9AA3A8"; ctx.font = "600 26px Inter, Arial, sans-serif"; ctx.fillText(fit(ctx, competition, W - pad * 2), pad, y); }
  if (story) {
    if (honour) pill(honour, y + 36);
    const gap = 16, cw = (W - pad * 2 - gap * (cols.length - 1)) / Math.max(1, cols.length);
    cols.forEach((s, i) => tile(s, pad + i * (cw + gap), H - 330, cw, 170, 96, 22));
    ctx.textAlign = "right"; ctx.fillStyle = "#F4F6F5"; ctx.font = "800 30px Inter, Arial, sans-serif"; ctx.fillText("skor.africa", W - pad, H - 80);
  }
  return new Promise((resolve) => c.toBlob((b) => resolve(b), "image/png"));
}
