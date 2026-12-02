import { deliveryRecipients, matchSubscriptionScope } from "./recipients.mjs";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.107.0";

const db = () => createClient(Deno.env.get("SUPABASE_URL") || "", Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "", { auth: { persistSession: false, autoRefreshToken: false } });

function inferType(input: unknown, text: string) {
  if (input) return String(input);
  const value = text.toLowerCase();
  if (value.includes("goal")) return "goal";
  if (value.includes("kick-off") || value.includes("kickoff")) return "kickoff";
  if (value.includes("full-time") || value.includes("full time")) return "full_time";
  if (value.includes("standings")) return "standings";
  if (value.includes("reminder")) return "reminder";
  return "general";
}

Deno.serve(async (req: Request) => {
  if (req.method !== "POST") return new Response("ok");
  const internal = Deno.env.get("TELEGRAM_WEBHOOK_SECRET") || Deno.env.get("COMMUNICATIONS_INTERNAL_SECRET") || "";
  if (!internal || req.headers.get("X-Internal-Secret") !== internal) return new Response("forbidden", { status: 403 });
  const client = db();
  try {
    const body = await req.json(), text = String(body.text || "").trim(), type = inferType(body.notification_type, text);
    const {tournamentId,competitionId,gameIds} = await matchSubscriptionScope(client,body);
    const teamId = body.team_id || null, matchId = body.match_id || null;
    let clubId = body.club_id || null, playerId = body.player_id || null;
    if (!text) return Response.json({ success: false, error: "text required" }, { status: 400 });
    if (teamId && !clubId) clubId = (await client.from("teams").select("club_id").eq("id", teamId).maybeSingle()).data?.club_id || null;
    let query = client.from("telegram_subscribers").select("*");
    const scopes: string[] = [];
    if (tournamentId) scopes.push(`tournament_id.eq.${tournamentId}`);
    if (competitionId) scopes.push(`competition_id.eq.${competitionId}`);
    for (const gameId of gameIds) scopes.push(`game_id.eq.${gameId}`);
    if (teamId) scopes.push(`team_id.eq.${teamId}`);
    if (clubId) scopes.push(`club_id.eq.${clubId}`);
    if (playerId) scopes.push(`player_id.eq.${playerId}`);
    if (!scopes.length) return Response.json({ success: false, error: "subscription scope required" }, { status: 400 });
    query = query.or(scopes.join(","));
    const { data, error } = await query;
    if (error) throw error;
    const recipients = deliveryRecipients(data || [],type);
    const result = await fetch(`${Deno.env.get("SUPABASE_URL")}/functions/v1/communications-engine`, { method: "POST", headers: { "Content-Type": "application/json", "X-Internal-Secret": Deno.env.get("COMMUNICATIONS_INTERNAL_SECRET") || internal }, body: JSON.stringify({ action: "emit", event_key: "telegram.broadcast", idempotency_key: body.idempotency_key || `telegram:${type}:${matchId || tournamentId}:${Date.now()}`, recipients, tournament_id: tournamentId, club_id: clubId, match_id: matchId, variables: { title: body.title || "SKOR Africa update", message: text.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim(), target_url: body.target_url || (matchId ? `https://skor.africa/matches/${encodeURIComponent(matchId)}` : competitionId ? `https://skor.africa/competition/${encodeURIComponent(competitionId)}` : `https://skor.africa/tournament?id=${encodeURIComponent(tournamentId)}`) } }) });
    const payload = await result.json().catch(() => ({}));
    if (!result.ok || payload.success === false) return Response.json({ success: false, error: payload.error || "Communication delivery failed" }, { status: 500 });
    return Response.json({ success: true, notification_type: type, notified: payload.processed?.sent || 0, attempted: recipients.length, event_id: payload.event_id });
  } catch (error: any) { return Response.json({ success: false, error: error?.message || String(error) }, { status: 500 }); }
});

