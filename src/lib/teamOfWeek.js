// Team of the Week data access and the 1080x1350 share image.
import { supabase } from '@/lib/supabase';
import { deviceId } from '@/lib/polls';
import { formationLabel, pitchRows } from '@/lib/teamOfWeekRules';

const rpc = async (name, args) => { const { data, error } = await supabase.rpc(name, args); if (error) throw new Error(error.message); return data; };
const via = () => { try { return new globalThis.URLSearchParams(globalThis.location?.search || '').get('via'); } catch { return null; } };

export const getTotw = (tournamentId, roundNo = null) => rpc('skor_totw_public', { p_tournament_id: tournamentId, p_round_no: roundNo, p_session: deviceId() });
export const voteTotw = (roundId, picks) => rpc('skor_totw_vote', { p_round_id: roundId, p_picks: picks, p_session: deviceId(), p_channel: via() });
export const getTotwAdmin = (tournamentId) => rpc('skor_totw_admin', { p_tournament_id: tournamentId });
export const getTotwRound = (roundId) => rpc('skor_totw_round_admin', { p_round_id: roundId });
export const generateTotw = (tournamentId, roundNo, formation, openVoting = true, hours = 48) =>
  rpc('skor_totw_generate', { p_tournament_id: tournamentId, p_round_no: roundNo, p_formation: formation, p_open_voting: openVoting, p_hours: hours });
export const updateTotw = (roundId, { statsWeight = null, openHours = null, close = false } = {}) =>
  rpc('skor_totw_update', { p_round_id: roundId, p_stats_weight: statsWeight, p_open_hours: openHours, p_close: close });
export const publishTotw = (roundId, finalIds = null, potw = null, note = null) => rpc('skor_totw_publish', { p_round_id: roundId, p_final: finalIds, p_potw: potw, p_note: note });
export const setTotwAuto = (tournamentId, auto) => rpc('skor_set_totw_auto', { p_tournament_id: tournamentId, p_auto: auto });

export const totwUrl = (tournamentId, roundNo, channel) => {
  const base = `${globalThis.location?.origin || 'https://skor.africa'}/team-of-the-week/${encodeURIComponent(tournamentId)}`;
  const q = new globalThis.URLSearchParams();
  if (roundNo != null) q.set('round', roundNo);
  if (channel) q.set('via', channel);
  return q.toString() ? `${base}?${q}` : base;
};

const loadImage = (src) => new Promise((resolve) => {
  if (!src) { resolve(null); return; }
  const img = new globalThis.Image();
  img.crossOrigin = 'anonymous';
  img.onload = () => resolve(img);
  img.onerror = () => resolve(null);
  img.src = src;
});
const shortName = (n) => { const p = String(n || '').trim().split(/\s+/); return (p.length > 1 ? `${p[0][0]}. ${p.slice(1).join(' ')}` : p[0] || '').toUpperCase(); };
function fitText(ctx, text, max) { let t = text; while (t.length > 3 && ctx.measureText(t).width > max) t = `${t.slice(0, -2)}…`; return t; }

/** Draws the published XI as a portrait share image and returns a PNG blob. */
export async function renderTotwImage({ competition, label, formation, players, potw, brand = '#BFFE00' }) {
  const W = 1080, H = 1350;
  const c = globalThis.document.createElement('canvas'); c.width = W; c.height = H;
  const ctx = c.getContext('2d');
  // Background and pitch
  const bg = ctx.createLinearGradient(0, 0, 0, H); bg.addColorStop(0, '#06120B'); bg.addColorStop(1, '#0B2C1D');
  ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
  const px = 60, py = 250, pw = W - 120, ph = 900;
  for (let i = 0; i < 10; i++) { ctx.fillStyle = i % 2 ? '#0F6A3E' : '#0D5A35'; ctx.fillRect(px, py + (ph / 10) * i, pw, ph / 10); }
  ctx.strokeStyle = 'rgba(255,255,255,.28)'; ctx.lineWidth = 4;
  ctx.strokeRect(px + 20, py + 20, pw - 40, ph - 40);
  ctx.beginPath(); ctx.moveTo(px + 20, py + ph / 2); ctx.lineTo(px + pw - 20, py + ph / 2); ctx.stroke();
  ctx.beginPath(); ctx.arc(W / 2, py + ph / 2, 90, 0, Math.PI * 2); ctx.stroke();
  ctx.strokeRect(W / 2 - 180, py + ph - 20 - 150, 360, 150);
  // Header
  ctx.fillStyle = brand; ctx.font = '900 30px Inter, Arial, sans-serif'; ctx.textAlign = 'left';
  ctx.fillText('TEAM OF THE WEEK', 60, 92);
  ctx.fillStyle = '#FFFFFF'; ctx.font = '900 58px Inter, Arial, sans-serif';
  ctx.fillText(fitText(ctx, competition || '', W - 120), 60, 160);
  ctx.fillStyle = 'rgba(255,255,255,.65)'; ctx.font = '700 30px Inter, Arial, sans-serif';
  ctx.fillText(`${label || ''} · ${formationLabel(formation)}`, 60, 212);
  // Players
  const rows = pitchRows(players, formation);
  const rowY = [py + 120, py + 340, py + 560, py + 780];
  const imgs = await Promise.all(players.map((p) => loadImage(p.photo_url)));
  const imgFor = new Map(players.map((p, i) => [p.id, imgs[i]]));
  rows.forEach((row, ri) => {
    const n = row.players.length; if (!n) return;
    const gap = pw / (n + 1);
    row.players.forEach((p, i) => {
      const x = px + gap * (i + 1), y = rowY[ri], r = 52;
      ctx.save(); ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.closePath();
      ctx.fillStyle = p.team_color || brand; ctx.fill();
      const img = imgFor.get(p.id);
      if (img) { ctx.clip(); ctx.drawImage(img, x - r, y - r, r * 2, r * 2); }
      ctx.restore();
      ctx.lineWidth = 5; ctx.strokeStyle = p.id === potw?.id ? brand : '#FFFFFF'; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.stroke();
      if (!img) { ctx.fillStyle = '#071008'; ctx.font = '900 40px Inter, Arial, sans-serif'; ctx.textAlign = 'center'; ctx.fillText(p.jersey != null ? String(p.jersey) : '•', x, y + 14); }
      if (p.id === potw?.id) { ctx.fillStyle = brand; ctx.beginPath(); ctx.arc(x + 40, y - 40, 20, 0, Math.PI * 2); ctx.fill(); ctx.fillStyle = '#071008'; ctx.font = '900 22px Inter, Arial, sans-serif'; ctx.textAlign = 'center'; ctx.fillText('★', x + 40, y - 32); }
      ctx.font = '900 24px Inter, Arial, sans-serif'; ctx.textAlign = 'center';
      const name = fitText(ctx, shortName(p.name), gap - 12);
      const tw = ctx.measureText(name).width + 24;
      ctx.fillStyle = 'rgba(0,0,0,.78)'; ctx.fillRect(x - tw / 2, y + r + 10, tw, 36);
      ctx.fillStyle = '#FFFFFF'; ctx.fillText(name, x, y + r + 37);
      ctx.fillStyle = 'rgba(255,255,255,.75)'; ctx.font = '700 19px Inter, Arial, sans-serif';
      ctx.fillText(fitText(ctx, p.team_short || p.team || '', gap - 12), x, y + r + 66);
    });
  });
  // Footer
  if (potw) { ctx.textAlign = 'left'; ctx.fillStyle = brand; ctx.font = '900 26px Inter, Arial, sans-serif'; ctx.fillText('★ PLAYER OF THE WEEK', 60, 1222); ctx.fillStyle = '#FFFFFF'; ctx.font = '900 40px Inter, Arial, sans-serif'; ctx.fillText(fitText(ctx, `${potw.name}${potw.team ? ` · ${potw.team}` : ''}`, W - 120), 60, 1270); }
  ctx.textAlign = 'right'; ctx.fillStyle = 'rgba(255,255,255,.55)'; ctx.font = '800 24px Inter, Arial, sans-serif'; ctx.fillText('skor.africa', W - 60, 1320);
  return new Promise((resolve) => c.toBlob((b) => resolve(b), 'image/png'));
}

export async function shareTotwImage(blob, { title, url }) {
  const file = new globalThis.File([blob], 'team-of-the-week.png', { type: 'image/png' });
  if (globalThis.navigator.canShare?.({ files: [file] })) { try { await globalThis.navigator.share({ files: [file], title, text: `${title}\n${url}` }); return 'shared'; } catch { /* fall back to download */ } }
  const a = globalThis.document.createElement('a'); a.href = globalThis.URL.createObjectURL(blob); a.download = 'team-of-the-week.png'; a.click();
  globalThis.setTimeout(() => globalThis.URL.revokeObjectURL(a.href), 4000);
  return 'downloaded';
}
