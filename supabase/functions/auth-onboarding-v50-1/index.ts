import { createClient } from "https://esm.sh/@supabase/supabase-js@2.107.0";

function corsFor(req: Request) {
  const origin = req.headers.get("origin") || "";
  let allowed = "";
  if (origin) {
    try {
      const u = new URL(origin);
      const extra = (Deno.env.get("SKOR_ALLOWED_ORIGINS") || "").split(",").map(x => x.trim()).filter(Boolean);
      if (u.protocol === "https:" && (u.hostname === "skor.africa" || u.hostname.endsWith(".skor.africa") || extra.includes(origin))) allowed = origin;
    } catch (error) { console.warn('[SKOR recovery] supabase/functions/auth-onboarding-v50-1/index.ts', error); }
  }
  return {
    ...(allowed ? { "Access-Control-Allow-Origin": allowed, "Vary": "Origin" } : {}),
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
  };
}

const json = (body: unknown, status = 200, headers: Record<string,string> = {}) => new Response(JSON.stringify(body), { status, headers: { ...headers, "Content-Type": "application/json" } });

Deno.serve(async (req: Request) => {
  const cors = corsFor(req);
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    const admin = createClient(Deno.env.get("SUPABASE_URL") ?? "", Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "", { auth: { persistSession: false, autoRefreshToken: false } });
    const authHeader = req.headers.get("Authorization") || "";
    if (!authHeader.startsWith("Bearer ")) return json({ success: false, error: "Authentication required" }, 401, cors);
    const { data: authData, error: authError } = await admin.auth.getUser(authHeader.slice(7));
    if (authError || !authData.user) return json({ success: false, error: "Authentication required" }, 401, cors);
    const user = authData.user;
    const body = await req.json().catch(() => ({}));
    const action = String(body.action || "syncUserProfile");
    const provider = String(user.app_metadata?.provider || user.identities?.[0]?.provider || "email");
    const email = String(user.email || "").trim().toLowerCase();
    const metadataName = String(user.user_metadata?.full_name || user.user_metadata?.name || "").trim();

    if (action === "syncUserProfile") {
      const { data: current } = await admin.from("app_users").select("role").eq("id", user.id).maybeSingle();
      const role = ["fan","player","organizer","referee","club_manager","coach","scout","admin","super_admin"].includes(String(current?.role || "").toLowerCase()) ? String(current.role).toLowerCase() : "fan";
      const { error } = await admin.from("app_users").upsert({ id: user.id, email, full_name: metadataName || null, auth_provider: provider, role, updated_at: new Date().toISOString() }, { onConflict: "id" });
      if (error) throw error;
      return json({ success: true, user_id: user.id, role, full_name: metadataName, email, provider }, 200, cors);
    }

    if (action === "completeUserOnboarding") {
      const requestedRole = String(body.role || "fan").toLowerCase();
      const allowed = ["fan", "player", "organizer", "referee", "club_manager", "coach", "scout"];
      if (!allowed.includes(requestedRole)) return json({ success: false, error: "Invalid signup role" }, 400, cors);
      const fullName = String(body.full_name || metadataName || "").trim();
      const { data: current } = await admin.from("app_users").select("role,onboarding_completed").eq("id", user.id).maybeSingle();
      if (current?.onboarding_completed && current?.role && String(current.role).toLowerCase() !== requestedRole) {
        return json({ success: false, error: "Account role is already set." }, 409, cors);
      }
      const { error } = await admin.from("app_users").upsert({ id: user.id, email, full_name: fullName || null, auth_provider: provider, role: requestedRole, onboarding_completed: true, updated_at: new Date().toISOString() }, { onConflict: "id" });
      if (error) throw error;
      const { error: updateError } = await admin.auth.admin.updateUserById(user.id, {
        user_metadata: { ...user.user_metadata, full_name: fullName || metadataName, name: fullName || metadataName },
        app_metadata: { ...user.app_metadata, role: requestedRole },
      });
      if (updateError) throw updateError;
      return json({ success: true, user_id: user.id, role: requestedRole, full_name: fullName, email, provider }, 200, cors);
    }

    return json({ success: false, error: "Unknown action" }, 400, cors);
  } catch (err) {
    return json({ success: false, error: err instanceof Error ? err.message : "Unexpected error" }, 500, corsFor(req));
  }
});
