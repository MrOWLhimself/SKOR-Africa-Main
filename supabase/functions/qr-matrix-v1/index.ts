// QR matrix for server-drawn SKOR cards (news-card.php). Only skor.africa links are encoded.
// GET ?text=https://skor.africa/... -> { size, modules: "0101..." } (row by row, 1 = dark).
import QRCode from 'npm:qrcode@1.5.4';

const headers = { 'content-type': 'application/json', 'cache-control': 'public, max-age=86400', 'access-control-allow-origin': '*' };
Deno.serve((req) => {
  const text = new URL(req.url).searchParams.get('text') || '';
  if (!/^https:\/\/skor\.africa\/[\w\-./?=&%]{0,300}$/.test(text)) return new Response(JSON.stringify({ error: 'Only skor.africa links' }), { status: 400, headers });
  const qr = QRCode.create(text, { errorCorrectionLevel: 'M' });
  const size = qr.modules.size; let modules = '';
  for (let i = 0; i < size * size; i++) modules += qr.modules.data[i] ? '1' : '0';
  return new Response(JSON.stringify({ size, modules }), { headers });
});
