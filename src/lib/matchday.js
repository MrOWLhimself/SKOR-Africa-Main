// Match day data access: fan MOTM, player passes, gate, fan check-in, attendance. QR codes are made on the device.
import { supabase } from '@/lib/supabase';
import { deviceId } from '@/lib/polls';

const rpc = async (name, args) => { const { data, error } = await supabase.rpc(name, args); if (error) throw new Error(error.message); return data; };
const via = () => { try { return new globalThis.URLSearchParams(globalThis.location?.search || '').get('via'); } catch { return null; } };
export const origin = () => globalThis.location?.origin || 'https://skor.africa';

export const getFanMotm = (matchId) => rpc('skor_fan_motm', { p_match: String(matchId), p_session: deviceId() });
export const voteFanMotm = (matchId, playerId) => rpc('skor_fan_motm_vote', { p_match: String(matchId), p_player: playerId, p_session: deviceId(), p_channel: via() });
export const controlFanMotm = (matchId, { openHours = null, close = false } = {}) => rpc('skor_fan_motm_control', { p_match: String(matchId), p_open_hours: openHours, p_close: close });
export const setFanMotmEnabled = (tournamentId, enabled) => rpc('skor_set_fan_motm_enabled', { p_tournament_id: tournamentId, p_enabled: enabled });

export const getPlayerPass = (code) => rpc('skor_player_pass', { p_code: code });
export const passScan = (code) => rpc('skor_pass_scan', { p_code: code });
export const myPlayerPasses = () => rpc('skor_my_player_passes', {});
export const reissuePass = (playerId) => rpc('skor_reissue_player_pass', { p_player_id: playerId });
export const teamPasses = (tournamentId, teamId = null) => rpc('skor_team_passes', { p_tournament_id: tournamentId, p_team_id: teamId });

export const gateBoard = (matchId) => rpc('skor_gate_board', { p_match: String(matchId) });
export const gateScan = (matchId, scan, { record = true, override = false } = {}) => rpc('skor_gate_scan', { p_match: String(matchId), p_scan: scan, p_record: record, p_override: override });
export const gateMark = (matchId, playerId, status, reason = null) => rpc('skor_gate_mark', { p_match: String(matchId), p_player: playerId, p_status: status, p_reason: reason });

export const fanCheckin = (matchId, key, side = null) => rpc('skor_fan_checkin', { p_match: String(matchId), p_key: key, p_session: deviceId(), p_side: side });
export const attendanceReport = (tournamentId) => rpc('skor_attendance_report', { p_tournament_id: tournamentId });

/** PNG data URL for a QR code, generated locally (no third-party service sees the code). */
export async function qrDataUrl(text, { size = 320, dark = '#071008', light = '#FFFFFF' } = {}) {
  const QR = (await import('qrcode')).default;
  return QR.toDataURL(text, { width: size, margin: 1, errorCorrectionLevel: 'M', color: { dark, light } });
}

/** Player adds their own photo (only where none is set). Compressed on the device, stored in SKOR storage. */
export async function addMyPlayerPhoto(file) {
  const { compressImage } = await import('@/lib/mediaUtils');
  const { skor } = await import('@/api/skorClient');
  const small = await compressImage(file, 900, 0.85);
  const { file_url: url } = await skor.integrations.Core.UploadFile({ file: small });
  return rpc('skor_add_my_player_photo', { p_url: url });
}
