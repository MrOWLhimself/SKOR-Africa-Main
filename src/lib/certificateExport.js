import capture from '@/lib/captureNode';
import { saveImageToDevice } from '@/lib/saveImage';
import { markDownloaded, verifyUrl } from '@/lib/certificates';

const fileBase = (c) => `${String(c.player_name || 'certificate').replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '')}-${c.code}`;

/** PNG to Photos (phone) or Downloads (computer). */
export async function saveCertificatePng(node, cert) {
  const canvas = await capture(node, { scale: 2, backgroundColor: '#ffffff' });
  const how = await saveImageToDevice(canvas, `${fileBase(cert)}.png`);
  markDownloaded(cert.code);
  return how;
}

/** A4 landscape PDF, ready to print. */
export async function saveCertificatePdf(node, cert) {
  const canvas = await capture(node, { scale: 2.5, backgroundColor: '#ffffff' });
  const { jsPDF } = await import('jspdf');
  const pdf = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  pdf.addImage(canvas.toDataURL('image/jpeg', 0.92), 'JPEG', 0, 0, 297, 210);
  pdf.setProperties({ title: `${cert.player_name} - ${cert.competition}`, subject: `SKOR certificate ${cert.code}` });
  pdf.save(`${fileBase(cert)}.pdf`);
  markDownloaded(cert.code);
}

/** Share text + link (WhatsApp or the phone's share sheet). */
export async function shareCertificate(cert, node) {
  const url = verifyUrl(cert.code);
  const text = `${cert.kind === 'participation' ? 'My certificate' : `My ${String(cert.honour || 'award').split(' — ')[0]} certificate`} from the ${cert.competition} 🏆`;
  try {
    if (node && navigator.canShare) {
      const canvas = await capture(node, { scale: 1.5, backgroundColor: '#ffffff' });
      const blob = await new Promise((r) => canvas.toBlob(r, 'image/png'));
      const file = new File([blob], `${fileBase(cert)}.png`, { type: 'image/png' });
      if (navigator.canShare({ files: [file] })) { await navigator.share({ files: [file], text: `${text}\n${url}` }); return 'shared'; }
    }
    if (navigator.share) { await navigator.share({ title: text, text, url }); return 'shared'; }
  } catch (e) { if (e?.name === 'AbortError') return 'cancelled'; }
  window.open(`https://wa.me/?text=${encodeURIComponent(`${text}\n${url}`)}`, '_blank', 'noopener');
  return 'whatsapp';
}
