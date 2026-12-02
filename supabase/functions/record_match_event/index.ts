import { serve } from "https://deno.land/std@0.168.0/http/server.ts"
import { requireUser, canManageMatch, serviceClient, corsHeaders, json } from "../_shared/auth.ts"

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders })
  const supabase = serviceClient()
  try {
    const body = await req.json()
    const user = await requireUser(req, supabase)
    if (!(await canManageMatch(supabase, user, body.match_id))) return json({ success: false, error: "Forbidden" }, 403)

    const mutationId = body.mutation_id || body.idempotency_key || crypto.randomUUID()
    const { data, error } = await supabase.rpc("record_match_event_internal", {
      p_match_id: body.match_id,
      p_team_id: body.team_id || null,
      p_player_id: body.player_id || null,
      p_profile_id: body.profile_id || null,
      p_player_name: body.player_name || null,
      p_related_player_id: body.assist_player_id || body.related_player_id || null,
      p_related_player_name: body.related_player_name || null,
      p_event_type: body.event_type,
      p_minute: Number(body.minute || 0),
      p_mutation_id: mutationId,
      p_metadata: { ...(body.metadata || {}), mutation_id: mutationId, source: "record_match_event" },
    })
    if (error) return json({ success: false, error: error.message }, 400)

    const event = data?.event || data
    await supabase.from("audit_logs").insert({
      action_type: "record_match_event",
      entity_type: "match_event",
      entity_id: event?.id || mutationId,
      tournament_id: event?.tournament_id || body.tournament_id,
      competition_id: event?.competition_id || body.competition_id,
      match_id: body.match_id,
      performed_by: user.id,
      new_value: event,
      summary: `${body.event_type} recorded for ${body.player_name || "Unknown Player"}`,
    })

    if (["goal", "penalty_goal", "own_goal"].includes(String(body.event_type || "").toLowerCase())) {
      const { data: match } = await supabase.from("matches").select("id,tournament_id,home_team_name,away_team_name,home_score,away_score").eq("id", body.match_id).maybeSingle()
      if (match?.tournament_id) {
        const scorer = body.event_type === "own_goal" ? `${body.player_name || "Own goal"} (OG)` : (body.player_name || "Goal")
        fetch(`${Deno.env.get("SUPABASE_URL")}/functions/v1/telegram-notify`, {
          method: "POST",
          headers: { "Content-Type": "application/json", "X-Internal-Secret": Deno.env.get("TELEGRAM_WEBHOOK_SECRET") ?? "" },
          body: JSON.stringify({ tournament_id: match.tournament_id, team_id: body.team_id, text: `⚽ <b>GOAL!</b> ${scorer}\n${match.home_team_name} <b>${match.home_score ?? 0} - ${match.away_score ?? 0}</b> ${match.away_team_name}` }),
        }).catch(() => null)
      }
    }

    return json({ success: true, event, mutation_id: mutationId, idempotent_replay: Boolean(data?.idempotent_replay) })
  } catch (err: any) {
    if (err?.message === "UNAUTHORIZED") return json({ success: false, error: "Authentication required" }, 401)
    return json({ success: false, error: err?.message || String(err) }, 500)
  }
})
