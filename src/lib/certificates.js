// Digital certificates (players, coaches, referees), the gift-box delivery, the player profile checklist and framed prints.
// Everything is decided on the server (who qualifies, held until the profile is complete, prices); these are thin wrappers.
import { supabase } from '@/lib/supabase';

const call = async (name, params) => { const { data, error } = await supabase.rpc(name, params); if (error) throw error; return data; };

// Organiser
export const certOverview = (tournamentId) => call('skor_cert_overview', { p_tournament: tournamentId });
export const certStaffOverview = (tournamentId) => call('skor_cert_staff_overview', { p_tournament: tournamentId });
export const issueCertificates = (p) => call('skor_cert_issue', { p });
export const issueStaffCertificates = (p) => call('skor_cert_issue_staff', { p });
export const remindHeld = (tournamentId) => call('skor_cert_remind', { p_tournament: tournamentId });
export const revokeCertificate = (id, reason) => call('skor_cert_revoke', { p_id: id, p_reason: reason });
export const saveTemplate = (p) => call('skor_cert_template_save', { p });
export const deleteTemplate = (id) => call('skor_cert_template_delete', { p_id: id });
export const listIssued = (tournamentId) => call('skor_cert_list', { p_tournament: tournamentId });
export const notePreview = (tournamentId, message, signOff, kind, showSkor) => call('skor_cert_note_preview', { p_tournament: tournamentId, p_message: message || null, p_sign_off: signOff || null, p_kind: kind || 'participation', p_show_skor: showSkor !== false });
export const printEarnings = (tournamentId) => call('skor_cert_print_earnings', { p_tournament: tournamentId });

// Public / recipient
export const verifyCertificate = (code) => call('skor_cert_verify', { p_code: code });
export const markDownloaded = (code) => call('skor_cert_downloaded', { p_code: code }).catch(() => null);
export const playerCertificates = (ref) => call('skor_player_certificates', { p_ref: ref });
export const openCertificate = (id) => call('skor_cert_open', { p_id: id });
export const myChecklist = () => call('skor_my_profile_checklist');
export const myStaffCertificates = () => call('skor_my_staff_certificates');
export const updateMyIdentity = (profileId, dob, gender) => call('skor_update_my_identity', { p_profile: profileId, p_date_of_birth: dob || null, p_gender: gender || null });
export const saveMyDetails = (profileId, p) => call('skor_save_my_player_details', { p_profile: profileId, p });
export const myPrivateDetails = (profileId) => call('skor_my_private_details', { p_profile: profileId });

// Framed prints
export const printCatalog = () => call('skor_cert_print_catalog');
export const createPrintOrder = (p) => call('skor_cert_print_order_create', { p });
export const myPrintOrders = () => call('skor_my_print_orders');
export const adminPrintOrders = (status) => call('skor_admin_print_orders', { p_status: status || null });
export const adminUpdatePrintOrder = (id, status, note) => call('skor_admin_print_order_update', { p_id: id, p_status: status, p_note: note || null });
export async function payPrintOrder(orderId) {
  const { data, error } = await supabase.functions.invoke('cert-print-checkout', { body: { order_id: orderId, callback_url: `${window.location.origin}/certificates/orders?paid=1` } });
  if (error) throw error;
  if (!data?.success || !data?.authorization_url) throw new Error(data?.error || 'Could not start payment');
  window.location.href = data.authorization_url;
}

// Organiser uploads (design, logo, signatures) go to certificate-templates/<tournament id>/...
export async function uploadTemplateFile(tournamentId, file, kind) {
  if (!file) throw new Error('Choose a file');
  if (!/^image\/(png|jpeg|webp)$/.test(file.type)) throw new Error('Use a PNG, JPG or WebP image');
  if (file.size > 5 * 1024 * 1024) throw new Error('Image must be under 5 MB');
  const ext = file.type === 'image/png' ? 'png' : file.type === 'image/webp' ? 'webp' : 'jpg';
  const path = `${tournamentId}/${kind}-${Date.now()}.${ext}`;
  const { error } = await supabase.storage.from('certificate-templates').upload(path, file, { contentType: file.type, upsert: false, cacheControl: '31536000' });
  if (error) throw error;
  return supabase.storage.from('certificate-templates').getPublicUrl(path).data.publicUrl;
}

/** Turns a photo of a signature on white paper into ink on a transparent background. */
export async function cleanSignature(file) {
  const img = await new Promise((resolve, reject) => { const i = new Image(); i.onload = () => resolve(i); i.onerror = reject; i.src = URL.createObjectURL(file); });
  const scale = Math.min(1, 900 / img.width);
  const c = document.createElement('canvas'); c.width = Math.round(img.width * scale); c.height = Math.round(img.height * scale);
  const ctx = c.getContext('2d'); ctx.drawImage(img, 0, 0, c.width, c.height);
  const d = ctx.getImageData(0, 0, c.width, c.height); const px = d.data;
  for (let i = 0; i < px.length; i += 4) {
    const lum = 0.299 * px[i] + 0.587 * px[i + 1] + 0.114 * px[i + 2];
    const a = lum > 200 ? 0 : lum < 120 ? 255 : Math.round(255 * (200 - lum) / 80);
    px[i] = 18; px[i + 1] = 30; px[i + 2] = 80; px[i + 3] = Math.min(px[i + 3], a); // deep blue ink
  }
  ctx.putImageData(d, 0, 0);
  return new Promise((resolve) => c.toBlob((b) => resolve(new File([b], 'signature.png', { type: 'image/png' })), 'image/png'));
}

export const KIND_LABEL = {
  participation: 'Participation', champion: 'Champions', runner_up: 'Runners-up', third_place: 'Third place', top_scorer: 'Top Scorer',
  best_player: 'Player of the Tournament', best_goalkeeper: 'Best Goalkeeper', best_young_player: 'Best Young Player', fair_play: 'Fair Play', custom: 'Special award',
  coach_recognition: 'Coach recognition', coach_of_tournament: 'Coach of the Tournament', official_service: 'Match official', referee_of_tournament: 'Referee of the Tournament',
};
export const isAward = (kind) => !['participation', 'coach_recognition', 'official_service'].includes(kind);
export const verifyUrl = (code) => `https://skor.africa/certificate/${code}`;

// Print-ready PDF pass (v345): the image is free; the PDF is a paid 7-day pass per certificate.
export const pdfAccess = (code) => call('skor_cert_pdf_access', { p_code: code });
async function pdfCheckout(body) {
  const { data, error } = await supabase.functions.invoke('cert-pdf-checkout', { body });
  if (error) {
    let message = error.message;
    try { message = (await error.context?.json())?.error || message; } catch { /* keep default */ }
    if (/not found|Failed to send/i.test(String(message))) message = 'PDF payments are still being switched on. Try again later.';
    throw new Error(message);
  }
  if (data?.success === false) throw new Error(data.error || 'Payment failed');
  return data;
}
export async function buyPdfPass(code) {
  const data = await pdfCheckout({ action: 'init', code, callback_url: `${window.location.origin}/certificate/${encodeURIComponent(code)}` });
  window.location.href = data.authorization_url;
}
export const verifyPdfPass = (reference) => pdfCheckout({ action: 'verify', reference });
export const naira = (minor) => `₦${(Number(minor || 0) / 100).toLocaleString('en-NG', { maximumFractionDigits: 0 })}`;
