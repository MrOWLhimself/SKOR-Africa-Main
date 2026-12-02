import { serve } from "https://deno.land/std@0.168.0/http/server.ts"
import { requireUser, canManageMatch, serviceClient, corsHeaders } from "./auth.ts"

const handler = async (req: Request): Promise<Response> => {
  try {
    const supabase = serviceClient()
    const body = await req.json()
    const user = await requireUser(req, supabase)
    if (!(await canManageMatch(supabase, user, body.match_id))) {
      return new Response(JSON.stringify({ success: false, error: "Forbidden" }), { status: 403 })
    }

    const { match_id, action, side, game_clock_seconds, shot_clock_remaining_seconds } = body

    const { data: match } = await supabase.from("matches").select("*").eq("id", match_id).single()
    if (!match) return new Response(JSON.stringify({ success: false, error: "Match not found" }), { status: 404 })

    let { data: bm } = await supabase.from("basketball_matches").select("*").eq("match_id", match_id).maybeSingle()
    if (!bm) {
      const { data: created } = await supabase.from("basketball_matches").insert({ match_id, tournament_id: match.tournament_id, match_status: match.status || "Scheduled" }).select().single()
      bm = created
    }

    const notifyTelegram = async (text: string) => {
      if (!match.tournament_id) return
      await fetch(`${Deno.env.get("SUPABASE_URL")}/functions/v1/telegram-notify`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Internal-Secret": Deno.env.get("TELEGRAM_WEBHOOK_SECRET") ?? ""
        },
        body: JSON.stringify({ tournament_id: match.tournament_id, text })
      }).catch(() => null)
    }

    if (action === "start") {
      await supabase.from("matches").update({ status: "Live" }).eq("id", match_id)
      await supabase.from("basketball_matches").update({ match_status: "Live", current_quarter: 1, home_team_fouls_this_quarter: 0, away_team_fouls_this_quarter: 0 }).eq("id", bm.id)
      await notifyTelegram(`\ud83c\udfc0 <b>Tip-off!</b>\n${match.home_team_name} vs ${match.away_team_name}`)
    } else if (action === "next_quarter") {
      await supabase.from("basketball_matches").update({
        current_quarter: (bm.current_quarter || 1) + 1,
        home_team_fouls_this_quarter: 0,
        away_team_fouls_this_quarter: 0,
      }).eq("id", bm.id)
    } else if (action === "timeout") {
      const field = side === "home" ? "home_timeouts_remaining" : "away_timeouts_remaining"
      const current = bm[field] ?? 5
      await supabase.from("basketball_matches").update({ [field]: Math.max(0, current - 1) }).eq("id", bm.id)
      await supabase.from("basketball_events").insert({
        match_id, tournament_id: match.tournament_id,
        team_id: side === "home" ? match.home_team_id : match.away_team_id,
        team_name: side === "home" ? match.home_team_name : match.away_team_name,
        quarter: bm.current_quarter || 1, event_type: "timeout", created_by: user.id,
      })
    } else if (action === "set_clock") {
      await supabase.from("basketball_matches").update({
        game_clock_seconds: game_clock_seconds ?? bm.game_clock_seconds,
        shot_clock_remaining_seconds: shot_clock_remaining_seconds ?? bm.shot_clock_remaining_seconds,
      }).eq("id", bm.id)
    } else if (action === "complete") {
      await supabase.from("matches").update({ status: "Completed" }).eq("id", match_id)
      await supabase.from("basketball_matches").update({ match_status: "Completed" }).eq("id", bm.id)
      const authHeader = req.headers.get("Authorization") ?? ""
      await fetch(`${Deno.env.get("SUPABASE_URL")}/functions/v1/recalculate_standings`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: authHeader },
        body: JSON.stringify({ tournament_id: match.tournament_id, competition_id: match.competition_id, season_id: match.season_id, performed_by: user.id }),
      }).catch(() => null)
      await notifyTelegram(`\ud83c\udfc1 <b>Final buzzer</b>\n${match.home_team_name} <b>${match.home_score ?? 0} - ${match.away_score ?? 0}</b> ${match.away_team_name}`)
    } else {
      return new Response(JSON.stringify({ success: false, error: `Unknown action: ${action}` }), { status: 400 })
    }

    await supabase.from("audit_logs").insert({
      action_type: "basketball_game_action", entity_type: "basketball_match", entity_id: bm.id,
      tournament_id: match.tournament_id, match_id, performed_by: user.id,
      summary: `Basketball action: ${action}${side ? ` (${side})` : ""}`,
    })

    return new Response(JSON.stringify({ success: true }), { headers: { "Content-Type": "application/json" } })
  } catch (err: any) {
    if (err.message === "UNAUTHORIZED") return new Response(JSON.stringify({ success: false, error: "Authentication required" }), { status: 401 })
    return new Response(JSON.stringify({ success: false, error: err.message }), { status: 500 })
  }
}

// Browser calls need CORS: answer the pre-flight and add the headers to every response.
const withCors = (res: Response) => {
  const h = new Headers(res.headers)
  for (const [k, v] of Object.entries(corsHeaders)) h.set(k, v)
  if (!h.has("Content-Type")) h.set("Content-Type", "application/json")
  return new Response(res.body, { status: res.status, headers: h })
}
serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders })
  return withCors(await handler(req))
})
