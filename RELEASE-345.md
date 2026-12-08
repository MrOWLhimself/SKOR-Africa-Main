# Release 74.6.345: paid certificate PDF

The certificate image stays free. The print-ready A4 PDF costs ₦2,000, and once paid it downloads as many times as wanted for 7 days. After 7 days a new pass is ₦2,000.

## Setup (in this order)
1. Database: run `supabase/migrations/20261208150000_cert_pdf_pass.sql` in the Supabase SQL editor. Every value in the final check row should be `true`.
2. Payment function: deploy `supabase/functions/cert-pdf-checkout` (JWT verification on). It uses the same Paystack secret as the other payment functions (`PAYSTACK_SECRET_KEY`, or the platform integration secret).
3. Upload the web build.

If the web build goes live first, the PDF button shows the price but payment says "still being switched on". Nothing breaks.

## How it works
- On the certificate page (/certificate/CODE), "PDF to print" shows "₦2,000 · 7 days". Tapping it explains what you get and opens Paystack (card, transfer, USSD).
- After paying, Paystack returns the buyer to the same page. The payment is confirmed with Paystack on the server and the button becomes "Download PDF · Unlocked until …". The buyer also gets a notification.
- The pass belongs to the account that paid, for that one certificate.
- The competition's organisers and SKOR admins download PDFs free, for award nights.
- The price and length are set in one place in the database (`private.cert_pdf_terms`), never by the browser.
- The organiser share is recorded at the competition's print commission rate (10% by default), the same as framed prints.
- Admin total: `skor_admin_cert_pdf_sales(days)`.

## Limits
The PDF is still drawn on the phone from the certificate design, so the pass controls the download button, not the design itself. Someone determined could screenshot the free image, which is already allowed.
