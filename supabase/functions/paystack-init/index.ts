import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.107.0";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization,apikey,content-type,x-client-info",
  "Access-Control-Allow-Methods": "POST,OPTIONS",
};
const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });
const admin = createClient(Deno.env.get("SUPABASE_URL") || "", Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "", { auth: { persistSession: false, autoRefreshToken: false } });

async function secret() {
  const fromEnv = Deno.env.get("PAYSTACK_SECRET_KEY");
  if (fromEnv) return fromEnv;
  const { data } = await admin.rpc("get_platform_integration_secret", { p_integration: "paystack", p_secret_key: "SECRET_KEY" });
  return String(data || "").trim();
}
function safeCallback(value: unknown) {
  const fallback = "https://skor.africa/";
  try {
    const url = new URL(String(value || fallback));
    const allowed = url.hostname === "skor.africa" || url.hostname.endsWith(".skor.africa") || url.hostname === "localhost" || url.hostname === "127.0.0.1";
    return allowed && ["https:", "http:"].includes(url.protocol) ? url.toString() : fallback;
  } catch { return fallback; }
}
async function canManageClub(clubId: string, userId: string, email: string) {
  const [{ data: club }, { data: role }] = await Promise.all([
    admin.from("clubs").select("id,owner_user_id").eq("id", clubId).maybeSingle(),
    admin.from("club_roles").select("id,role,status").eq("club_id", clubId).eq("status", "active").or(`user_id.eq.${userId},user_email.eq.${email}`).limit(1).maybeSingle(),
  ]);
  if (!club) return false;
  return String(club.owner_user_id || "") === userId || !!role;
}

async function initializeClubSubscription(body: any, user: any, paystackKey: string) {
  const clubId = String(body.club_id || "").trim();
  const planCode = String(body.plan_code || "").trim().toLowerCase();
  if (!clubId || !["club_pro", "club_pro_plus"].includes(planCode)) return reply({ success: false, error: "club_id and a self-service Club Pro plan are required" }, 400);
  const email = String(user.email || "").trim().toLowerCase();
  if (!email || !(await canManageClub(clubId, user.id, email))) return reply({ success: false, error: "Club payment access denied" }, 403);
  const { data: plan, error: planError } = await admin.from("club_subscription_plans").select("code,name,monthly_price_minor,currency,checkout_enabled,is_active").eq("code", planCode).maybeSingle();
  if (planError) throw planError;
  if (!plan || !plan.is_active || !plan.checkout_enabled || Number(plan.monthly_price_minor || 0) <= 0) return reply({ success: false, error: "This club plan is not available for checkout" }, 400);
  if (String(plan.currency || "NGN").toUpperCase() !== "NGN") return reply({ success: false, error: "Paystack checkout is only enabled for NGN club plans" }, 400);
  const amountMinor = Number(plan.monthly_price_minor);
  const payload = {
    email,
    amount: amountMinor,
    currency: "NGN",
    callback_url: safeCallback(body.callback_url || `https://skor.africa/clubs/${encodeURIComponent(clubId)}?subscription=processing`),
    metadata: { payment_type: "club_subscription", club_id: clubId, plan_code: planCode, user_id: user.id, source: "skor-africa-club-pro-v72.9" },
  };
  const response = await fetch("https://api.paystack.co/transaction/initialize", { method: "POST", headers: { Authorization: `Bearer ${paystackKey}`, "Content-Type": "application/json" }, body: JSON.stringify(payload) });
  const data = await response.json().catch(() => ({}));
  if (!response.ok || data?.status !== true || !data?.data?.reference) throw new Error(data?.message || "Paystack initialization failed");
  const reference = String(data.data.reference);
  const { error: paymentError } = await admin.from("club_subscription_payments").insert({
    club_id: clubId, payer_user_id: user.id, payer_email: email, plan_code: planCode, provider: "paystack", provider_reference: reference,
    amount_minor: amountMinor, currency: "NGN", status: "pending", metadata: { source: "paystack-init", access_code: data.data.access_code || null },
  });
  if (paymentError) throw paymentError;
  return reply({ success: true, ...data.data, payment_type: "club_subscription", club_id: clubId, plan_code: planCode, amount_minor: amountMinor, currency: "NGN" });
}

async function initializeRegistration(body: any, user: any, paystackKey: string) {
  const teamId = String(body.team_id || "").trim();
  const tournamentId = String(body.tournament_id || "").trim();
  if (!teamId || !tournamentId) return reply({ success: false, error: "team_id and tournament_id are required" }, 400);
  const [{ data: team, error: teamError }, { data: tournament, error: tournamentError }, { data: appUser }] = await Promise.all([
    admin.from("teams").select("id,tournament_id,manager_user_id,manager_email,payer_email,amount_due,amount_paid,payment_status").eq("id", teamId).maybeSingle(),
    admin.from("tournaments").select("id,registration_fee,currency_code,paystack_subaccount,created_by").eq("id", tournamentId).maybeSingle(),
    admin.from("app_users").select("role").eq("id", user.id).maybeSingle(),
  ]);
  if (teamError) throw teamError; if (tournamentError) throw tournamentError;
  if (!team || !tournament || String(team.tournament_id || "") !== tournamentId) return reply({ success: false, error: "Registration record not found" }, 404);
  const role = String(appUser?.role || "user").toLowerCase(); const email = String(user.email || "").toLowerCase();
  const ownsTeam = String(team.manager_user_id || "") === user.id || String(team.manager_email || "").toLowerCase() === email || String(team.payer_email || "").toLowerCase() === email;
  const managesTournament = String(tournament.created_by || "") === user.id;
  if (!ownsTeam && !managesTournament && !["admin","super_admin","platform_admin"].includes(role)) return reply({ success: false, error: "Payment access denied" }, 403);
  const amountDue = Number(team.amount_due ?? tournament.registration_fee ?? 0), amountPaid = Number(team.amount_paid || 0), outstandingMajor = Math.max(0, amountDue - amountPaid);
  if (!Number.isFinite(outstandingMajor) || outstandingMajor <= 0) return reply({ success: false, error: "No outstanding registration fee" }, 400);
  const amountMinor = Math.round(outstandingMajor * 100), currency = String(tournament.currency_code || "NGN").toUpperCase();
  if (currency !== "NGN") return reply({ success: false, error: "Paystack checkout is only enabled for NGN competitions" }, 400);
  const payerEmail = String(team.payer_email || team.manager_email || user.email || "").trim().toLowerCase();
  if (!payerEmail || !payerEmail.includes("@")) return reply({ success: false, error: "A valid payer email is required" }, 400);
  const payload: Record<string, unknown> = { email: payerEmail, amount: amountMinor, currency: "NGN", callback_url: safeCallback(body.callback_url), metadata: { payment_type: "competition_registration", team_id: teamId, tournament_id: tournamentId, user_id: user.id, source: "skor-africa" } };
  if (tournament.paystack_subaccount) payload.subaccount = tournament.paystack_subaccount;
  const response = await fetch("https://api.paystack.co/transaction/initialize", { method: "POST", headers: { Authorization: `Bearer ${paystackKey}`, "Content-Type": "application/json" }, body: JSON.stringify(payload) });
  const data = await response.json().catch(() => ({}));
  if (!response.ok || data?.status !== true) throw new Error(data?.message || "Paystack initialization failed");
  return reply({ success: true, ...data.data, payment_type: "competition_registration", amount_minor: amountMinor, currency: "NGN" });
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return reply({ success: false, error: "Method not allowed" }, 405);
  try {
    const token = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
    if (!token) return reply({ success: false, error: "Authentication required" }, 401);
    const { data: authData, error: authError } = await admin.auth.getUser(token);
    if (authError || !authData.user) return reply({ success: false, error: "Authentication required" }, 401);
    const body = await req.json().catch(() => ({}));
    const paystackKey = await secret(); if (!paystackKey) return reply({ success: false, error: "Paystack is not configured" }, 503);
    return String(body.payment_type || body.mode || "").toLowerCase() === "club_subscription"
      ? await initializeClubSubscription(body, authData.user, paystackKey)
      : await initializeRegistration(body, authData.user, paystackKey);
  } catch (error) {
    console.error("paystack-init", error);
    return reply({ success: false, error: error instanceof Error ? error.message : "Payment initialization failed" }, 400);
  }
});
