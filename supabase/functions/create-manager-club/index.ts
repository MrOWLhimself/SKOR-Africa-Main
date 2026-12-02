import { createClient } from "npm:@supabase/supabase-js@2.95.0";

const SKOR_AUTH_URL = "https://cqnvtzzenifzeojeotcx.supabase.co";
const SKOR_PUBLISHABLE_KEY = "sb_publishable_L-bP2QP1aGs0faAZAtpwyg_fpoi080X";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

type ClubRequest = {
  displayName?: string;
  clubName?: string;
  shortName?: string;
  city?: string;
  primaryColor?: string;
  secondaryColor?: string;
  badgeKey?: string | null;
  stadiumName?: string | null;
};

function json(status: number, body: Record<string, unknown>) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

function cleanText(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function managerSecretKey(): string {
  const dictionary = Deno.env.get("SUPABASE_SECRET_KEYS");
  if (dictionary) {
    try {
      const parsed = JSON.parse(dictionary);
      if (typeof parsed.default === "string" && parsed.default.length > 0) {
        return parsed.default;
      }
    } catch {
      // Use the legacy server key only while the project transitions key formats.
    }
  }
  return Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json(405, { error: "Method not allowed" });

  const authHeader = req.headers.get("Authorization");
  if (!authHeader?.startsWith("Bearer ")) {
    return json(401, { error: "SKOR authentication required" });
  }

  const token = authHeader.slice(7);
  const skorAuth = createClient(SKOR_AUTH_URL, SKOR_PUBLISHABLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: userData, error: userError } = await skorAuth.auth.getUser(token);
  if (userError || !userData.user) {
    return json(401, { error: "Your SKOR session is invalid or has expired" });
  }

  let body: ClubRequest;
  try {
    body = await req.json();
  } catch {
    return json(400, { error: "Request body must be valid JSON" });
  }

  const displayName = cleanText(body.displayName);
  const clubName = cleanText(body.clubName);
  const shortName = cleanText(body.shortName).toUpperCase();
  const city = cleanText(body.city);
  const primaryColor = cleanText(body.primaryColor || "#8DFC00").toUpperCase();
  const secondaryColor = cleanText(body.secondaryColor || "#111111").toUpperCase();
  const badgeKey = cleanText(body.badgeKey) || null;
  const stadiumName = cleanText(body.stadiumName) || null;

  if (displayName.length < 2 || displayName.length > 50) return json(422, { error: "Display name must be 2 to 50 characters" });
  if (clubName.length < 3 || clubName.length > 40) return json(422, { error: "Club name must be 3 to 40 characters" });
  if (!/^[A-Z0-9]{2,5}$/.test(shortName)) return json(422, { error: "Short name must be 2 to 5 letters or numbers" });
  if (city.length < 2 || city.length > 60) return json(422, { error: "City must be 2 to 60 characters" });
  if (!/^#[0-9A-F]{6}$/.test(primaryColor) || !/^#[0-9A-F]{6}$/.test(secondaryColor)) {
    return json(422, { error: "Club colours must be valid six-digit hex values" });
  }
  if (stadiumName && (stadiumName.length < 3 || stadiumName.length > 60)) {
    return json(422, { error: "Stadium name must be 3 to 60 characters" });
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
  const secretKey = managerSecretKey();
  if (!supabaseUrl || !secretKey) return json(500, { error: "Manager service configuration is incomplete" });

  const managerAdmin = createClient(supabaseUrl, secretKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data, error } = await managerAdmin.rpc("create_manager_club_internal", {
    p_user_id: userData.user.id,
    p_display_name: displayName,
    p_club_name: clubName,
    p_short_name: shortName,
    p_city: city,
    p_primary_color: primaryColor,
    p_secondary_color: secondaryColor,
    p_badge_key: badgeKey,
    p_stadium_name: stadiumName,
  });

  if (error) {
    if (error.code === "23505") {
      const message = error.message.includes("already owns")
        ? "You already manage a club"
        : "That club name or short name is already in use";
      return json(409, { error: message });
    }
    if (error.code === "22023") return json(422, { error: error.message });
    console.error("create-manager-club failed", { code: error.code, skorUserId: userData.user.id });
    return json(500, { error: "The club could not be created" });
  }

  return json(201, { club: data });
});
