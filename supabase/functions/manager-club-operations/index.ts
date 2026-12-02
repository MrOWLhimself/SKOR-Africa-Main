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

const operations = {
  buy_player: { rpc: "buy_manager_player_internal", required: "listingId", parameter: "p_listing_id" },
  sell_player: { rpc: "sell_manager_player_internal", required: "playerId", parameter: "p_player_id" },
  renew_contract: { rpc: "renew_manager_contract_internal", required: "playerId", parameter: "p_player_id" },
  train: { rpc: "run_manager_training_internal", required: "focus", parameter: "p_focus" },
  start_next_season: { rpc: "start_manager_next_season_internal", required: null, parameter: null },
} as const;

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json(405, { error: "Method not allowed" });

  const authHeader = req.headers.get("Authorization");
  if (!authHeader?.startsWith("Bearer ")) return json(401, { error: "SKOR authentication required" });
  const skorAuth = createClient(SKOR_AUTH_URL, SKOR_PUBLISHABLE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: userData, error: userError } = await skorAuth.auth.getUser(authHeader.slice(7));
  if (userError || !userData.user) return json(401, { error: "Your SKOR session is invalid or has expired" });

  let input: Record<string, unknown>;
  try { input = await req.json(); } catch { return json(400, { error: "An operation is required" }); }
  if (typeof input.action !== "string" || !(input.action in operations)) return json(400, { error: "Choose a valid club operation" });
  const operation = operations[input.action as keyof typeof operations];
  if (operation.required && typeof input[operation.required] !== "string") return json(400, { error: `${operation.required} is required` });

  const managerUrl = Deno.env.get("SUPABASE_URL") ?? "";
  const secretKey = managerSecretKey();
  if (!managerUrl || !secretKey) return json(500, { error: "Manager service configuration is incomplete" });
  const admin = createClient(managerUrl, secretKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const parameters: Record<string, string> = { p_user_id: userData.user.id };
  if (operation.required && operation.parameter) parameters[operation.parameter] = input[operation.required] as string;
  const { data, error } = await admin.rpc(operation.rpc, parameters);
  if (error) {
    console.error("manager club operation failed", { action: input.action, code: error.code });
    return json(400, { error: error.message || "The club operation could not be completed" });
  }
  return json(200, { completed: true, action: input.action, result: data });
});
