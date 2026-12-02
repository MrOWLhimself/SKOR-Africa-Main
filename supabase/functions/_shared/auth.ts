import { createClient } from "https://esm.sh/@supabase/supabase-js@2.107.0";

export const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

export function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

export function serviceClient() {
  return createClient(
    Deno.env.get("SUPABASE_URL") ?? "",
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "",
    { auth: { persistSession: false, autoRefreshToken: false } },
  );
}

export async function requireUser(req: Request, admin = serviceClient()) {
  const authorization = req.headers.get("Authorization") ?? "";
  if (!authorization.startsWith("Bearer ")) throw new Error("UNAUTHORIZED");
  const token = authorization.slice(7);
  const { data, error } = await admin.auth.getUser(token);
  if (error || !data.user) throw new Error("UNAUTHORIZED");
  return data.user;
}

async function isPlatformAdmin(admin: ReturnType<typeof serviceClient>, userId: string) {
  const { data } = await admin.from("app_users").select("role").eq("id", userId).maybeSingle();
  return ["admin", "super_admin"].includes(String(data?.role || "").toLowerCase());
}

export async function canManageTournament(
  admin: ReturnType<typeof serviceClient>,
  user: { id: string; email?: string | null },
  tournamentId?: string | null,
) {
  if (!tournamentId) return false;
  if (await isPlatformAdmin(admin, user.id)) return true;
  const { data: tournament } = await admin
    .from("tournaments")
    .select("created_by")
    .eq("id", tournamentId)
    .maybeSingle();
  if (String(tournament?.created_by || "") === user.id) return true;
  const { data: moderator } = await admin
    .from("tournament_moderators")
    .select("id")
    .eq("tournament_id", tournamentId)
    .eq("status", "active")
    .or(`user_id.eq.${user.id}${user.email ? `,user_email.eq.${user.email}` : ""}`)
    .limit(1);
  return Boolean(moderator?.length);
}

export async function canManageMatch(
  admin: ReturnType<typeof serviceClient>,
  user: { id: string; email?: string | null },
  matchId?: string | null,
) {
  if (!matchId) return false;
  if (await isPlatformAdmin(admin, user.id)) return true;
  const { data: match } = await admin
    .from("matches")
    .select("created_by,tournament_id")
    .eq("id", matchId)
    .maybeSingle();
  if (!match) return false;
  if (String(match.created_by || "") === user.id) return true;
  return canManageTournament(admin, user, match.tournament_id);
}

export async function canManageScope(
  admin: ReturnType<typeof serviceClient>,
  user: { id: string; email?: string | null },
  scope: { tournament_id?: string | null; competition_id?: string | null; season_id?: string | null },
) {
  if (scope.tournament_id) return canManageTournament(admin, user, scope.tournament_id);
  if (await isPlatformAdmin(admin, user.id)) return true;
  if (scope.season_id) {
    const { data } = await admin.from("seasons").select("created_by").eq("id", scope.season_id).maybeSingle();
    if (String(data?.created_by || "") === user.id) return true;
  }
  if (scope.competition_id) {
    const { data } = await admin.from("competitions").select("created_by").eq("id", scope.competition_id).maybeSingle();
    if (String(data?.created_by || "") === user.id) return true;
    const { data: access } = await admin.from("competition_access").select("id")
      .eq("competition_id", scope.competition_id).eq("status", "active")
      .or(`user_id.eq.${user.id}${user.email ? `,user_email.eq.${user.email}` : ""}`).limit(1);
    if (access?.length) return true;
  }
  return false;
}

export function authError(error: unknown) {
  const message = error instanceof Error ? error.message : String(error);
  if (message === "UNAUTHORIZED") return json({ success: false, error: "Authentication required" }, 401);
  if (message === "FORBIDDEN") return json({ success: false, error: "You do not have permission for this action" }, 403);
  return json({ success: false, error: message }, 500);
}
