import { createClient } from "npm:@supabase/supabase-js@2.95.0";

const SKOR_AUTH_URL = "https://cqnvtzzenifzeojeotcx.supabase.co";
const SKOR_PUBLISHABLE_KEY = "sb_publishable_L-bP2QP1aGs0faAZAtpwyg_fpoi080X";
const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function json(status: number, body: Record<string, unknown>) {
  return new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });
}

function managerSecretKey(): string {
  const dictionary = Deno.env.get("SUPABASE_SECRET_KEYS");
  if (dictionary) {
    try {
      const parsed = JSON.parse(dictionary);
      if (typeof parsed.default === "string" && parsed.default.length > 0) return parsed.default;
    } catch { /* Legacy service-role fallback below. */ }
  }
  return Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json(405, { error: "Method not allowed" });

  const authHeader = req.headers.get("Authorization");
  if (!authHeader?.startsWith("Bearer ")) return json(401, { error: "SKOR authentication required" });

  const skorAuth = createClient(SKOR_AUTH_URL, SKOR_PUBLISHABLE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: userData, error: userError } = await skorAuth.auth.getUser(authHeader.slice(7));
  if (userError || !userData.user) return json(401, { error: "Your SKOR session is invalid or has expired" });

  let input: Record<string, unknown>;
  try { input = await req.json(); } catch { return json(400, { error: "A valid team sheet is required" }); }

  const starters = Array.isArray(input.starters) ? input.starters : [];
  const substitutes = Array.isArray(input.substitutes) ? input.substitutes : [];
  if (typeof input.fixtureId !== "string" || typeof input.formationCode !== "string" || starters.length !== 11 || substitutes.length > 7) {
    return json(400, { error: "Choose a fixture, formation, 11 starters and up to 7 substitutes" });
  }

  const managerUrl = Deno.env.get("SUPABASE_URL") ?? "";
  const secretKey = managerSecretKey();
  if (!managerUrl || !secretKey) return json(500, { error: "Manager service configuration is incomplete" });
  const admin = createClient(managerUrl, secretKey, { auth: { persistSession: false, autoRefreshToken: false } });

  const { data, error } = await admin.rpc("save_manager_team_internal", {
    p_user_id: userData.user.id,
    p_fixture_id: input.fixtureId,
    p_formation_code: input.formationCode,
    p_starters: starters,
    p_substitutes: substitutes,
    p_mentality: input.mentality ?? "balanced",
    p_passing_style: input.passingStyle ?? "mixed",
    p_tempo: input.tempo ?? "normal",
    p_pressing: input.pressing ?? "standard",
    p_defensive_line: input.defensiveLine ?? "normal",
    p_tackling: input.tackling ?? "normal",
    p_captain_player_id: input.captainPlayerId ?? null,
    p_penalty_taker_player_id: input.penaltyTakerPlayerId ?? null,
    p_free_kick_taker_player_id: input.freeKickTakerPlayerId ?? null,
  });
  if (error) {
    console.error("save manager team failed", { code: error.code });
    return json(400, { error: error.message || "The team sheet could not be saved" });
  }
  return json(200, { saved: true, team: data });
});
