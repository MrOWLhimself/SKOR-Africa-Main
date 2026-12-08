// Certificate PDF pass (v345): ₦2,000 unlocks the print-ready PDF of one certificate for 7 days.
// POST { action: "init", code, callback_url }  -> { authorization_url, reference }
// POST { action: "verify", reference }          -> { status, expires_at, code }
// The price comes from the database (skor_cert_pdf_pass_create), never from the browser.
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.107.0";

const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization,apikey,content-type,x-client-info", "Access-Control-Allow-Methods": "POST,OPTIONS" };
const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });
const URL_ = Deno.env.get("SUPABASE_URL") || "";
const admin = createClient(URL_, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "", { auth: { persistSession: false, autoRefreshToken: false } });

async function paystackKey() {
  const k = Deno.env.get("PAYSTACK_SECRET_KEY");
  if (k) return k;
  const { data, error } = await admin.rpc("get_platform_integration_secret", { p_integration: "paystack", p_secret_key: "SECRET_KEY" });
  return error ? "" : String(data || "").trim();
}

function safeCallback(value: unknown, code: string) {
  const fallback = `https://skor.africa/certificate/${encodeURIComponent(code)}`;
  try {
    const url = new URL(String(value || fallback));
    const ok = url.hostname === "skor.africa" || url.hostname.endsWith(".skor.africa") || url.hostname === "localhost" || url.hostname === "127.0.0.1";
    return ok && ["https:", "http:"].includes(url.protocol) ? url.toString() : fallback;
  } catch { return fallback; }
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return reply({ success: false, error: "Method not allowed" }, 405);
  try {
    const token = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
    const { data: auth } = token ? await admin.auth.getUser(token) : { data: null };
    const user = auth?.user;
    if (!user) return reply({ success: false, error: "Sign in to buy the PDF" }, 401);
    const body = await req.json().catch(() => ({}));
    const key = await paystackKey();
    if (!key) return reply({ success: false, error: "Payments are not set up yet" }, 503);

    if (body.action === "init") {
      const code = String(body.code || "").trim().toUpperCase();
      if (!code) return reply({ success: false, error: "Certificate code is required" }, 400);
      // Run as the user so the database knows who is buying.
      const asUser = createClient(URL_, Deno.env.get("SUPABASE_ANON_KEY") || "", { global: { headers: { Authorization: `Bearer ${token}` } }, auth: { persistSession: false } });
      const { data: pass, error } = await asUser.rpc("skor_cert_pdf_pass_create", { p_code: code });
      if (error) return reply({ success: false, error: error.message }, 400);
      const email = String(user.email || "").trim().toLowerCase() || `${user.id}@users.skor.africa`;
      const r = await fetch("https://api.paystack.co/transaction/initialize", {
        method: "POST", headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
        body: JSON.stringify({ email, amount: pass.amount_minor, currency: pass.currency || "NGN", reference: pass.reference,
          callback_url: safeCallback(body.callback_url, code),
          metadata: { payment_type: "cert_pdf_pass", pass_id: pass.pass_id, certificate_code: code, user_id: user.id,
            custom_fields: [{ display_name: "Item", variable_name: "item", value: `Certificate PDF (${pass.days} days): ${pass.certificate}` }] } }),
      });
      const p = await r.json().catch(() => ({}));
      if (!r.ok || p?.status !== true || !p?.data?.authorization_url) return reply({ success: false, error: p?.message || "Could not start payment" }, 502);
      return reply({ success: true, authorization_url: p.data.authorization_url, reference: pass.reference });
    }

    if (body.action === "verify") {
      const reference = String(body.reference || body.trxref || "").trim();
      if (!reference.startsWith("SKPDF-")) return reply({ success: false, error: "Payment reference is required" }, 400);
      const { data: pass, error } = await admin.from("cert_pdf_passes").select("id,user_id,amount_minor,currency,status,expires_at").eq("paystack_reference", reference).maybeSingle();
      if (error) throw error;
      if (!pass) return reply({ success: false, error: "Payment not found" }, 404);
      if (pass.user_id !== user.id) return reply({ success: false, error: "This payment belongs to another account" }, 403);
      if (pass.status === "paid") return reply({ success: true, status: "already_processed", expires_at: pass.expires_at });
      const vr = await fetch(`https://api.paystack.co/transaction/verify/${encodeURIComponent(reference)}`, { headers: { Authorization: `Bearer ${key}` } });
      const vp = await vr.json().catch(() => ({})), v = vp?.data || {};
      if (!vr.ok || vp?.status !== true) return reply({ success: false, status: "verification_failed", error: vp?.message || "Paystack could not confirm the payment" }, 400);
      if (String(v.status || "").toLowerCase() !== "success" || String(v.reference || "") !== reference) return reply({ success: false, status: String(v.status || "not_paid"), error: "Payment not completed yet" }, 409);
      if (String(v.metadata?.payment_type || "") !== "cert_pdf_pass" || String(v.metadata?.pass_id || "") !== pass.id) return reply({ success: false, error: "Payment details do not match" }, 400);
      if (Number(v.amount) !== Number(pass.amount_minor) || String(v.currency || "").toUpperCase() !== String(pass.currency || "NGN").toUpperCase()) return reply({ success: false, error: "Paid amount does not match" }, 400);
      const { data: done, error: markError } = await admin.rpc("skor_cert_pdf_mark_paid", { p_reference: reference, p_amount_minor: Number(v.amount), p_paid_at: v.paid_at || v.paidAt || new Date().toISOString() });
      if (markError) throw markError;
      return reply({ success: true, ...done });
    }

    return reply({ success: false, error: "Unknown action" }, 400);
  } catch (e) {
    console.error("cert-pdf-checkout", e);
    return reply({ success: false, error: e instanceof Error ? e.message : "Payment failed" }, 500);
  }
});
