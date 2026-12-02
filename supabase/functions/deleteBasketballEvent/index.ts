import { serve } from "https://deno.land/std@0.168.0/http/server.ts"
import { requireUser, canManageMatch, serviceClient, corsHeaders } from "./auth.ts"

const POINTS_FOR: Record<string, number> = { free_throw_made: 1, two_point_made: 2, three_point_made: 3 }
const SCORING = new Set(Object.keys(POINTS_FOR))
const SHOT_ATTEMPT: Record<string, string> = {
  free_throw_made: "ft", free_throw_missed: "ft",
  two_point_made: "2p", two_point_missed: "2p",
  three_point_made: "3p", three_point_missed: "3p",
}

const handler = async (req: Request): Promise<Response> => {
  try {
    const supabase = serviceClient()
    const body = await req.json()
    const user = await requireUser(req, supabase)

    const { event_id } = body
    const { data: event, error: fetchError } = await supabase.from("basketball_events").select("*").eq("id", event_id).single()
    if (fetchError || !event) return new Response(JSON.stringify({ success: false, error: "Event not found" }), { status: 404 })

    if (!(await canManageMatch(supabase, user, event.match_id))) {
      return new Response(JSON.stringify({ success: false, error: "Forbidden" }), { status: 403 })
    }

    const { data: match } = await supabase.from("matches").select("*").eq("id", event.match_id).single()

    const { error: deleteError } = await supabase.from("basketball_events").delete().eq("id", event_id)
    if (deleteError) return new Response(JSON.stringify({ success: false, error: deleteError.message }), { status: 400 })

    const points = event.points || POINTS_FOR[event.event_type] || 0
    const isHome = match && event.team_id === match.home_team_id

    if (match && SCORING.has(event.event_type)) {
      await supabase.from("matches").update({
        home_score: Math.max(0, (match.home_score || 0) - (isHome ? points : 0)),
        away_score: Math.max(0, (match.away_score || 0) - (!isHome ? points : 0)),
        updated_at: new Date().toISOString(),
      }).eq("id", event.match_id)
    }

    if (event.player_id) {
      const { data: ps } = await supabase.from("basketball_player_stats").select("*").eq("match_id", event.match_id).eq("player_id", event.player_id).maybeSingle()
      if (ps) {
        const shot = SHOT_ATTEMPT[event.event_type]
        const payload: any = {
          points: Math.max(0, (ps.points || 0) - points),
          fgm: Math.max(0, (ps.fgm || 0) - (event.event_type === "two_point_made" || event.event_type === "three_point_made" ? 1 : 0)),
          fga: Math.max(0, (ps.fga || 0) - (shot === "2p" || shot === "3p" ? 1 : 0)),
          two_pm: Math.max(0, (ps.two_pm || 0) - (event.event_type === "two_point_made" ? 1 : 0)),
          two_pa: Math.max(0, (ps.two_pa || 0) - (shot === "2p" ? 1 : 0)),
          three_pm: Math.max(0, (ps.three_pm || 0) - (event.event_type === "three_point_made" ? 1 : 0)),
          three_pa: Math.max(0, (ps.three_pa || 0) - (shot === "3p" ? 1 : 0)),
          ftm: Math.max(0, (ps.ftm || 0) - (event.event_type === "free_throw_made" ? 1 : 0)),
          fta: Math.max(0, (ps.fta || 0) - (shot === "ft" ? 1 : 0)),
          oreb: Math.max(0, (ps.oreb || 0) - (event.event_type === "rebound_offensive" ? 1 : 0)),
          dreb: Math.max(0, (ps.dreb || 0) - (event.event_type === "rebound_defensive" ? 1 : 0)),
          ast: Math.max(0, (ps.ast || 0) - (event.event_type === "assist" ? 1 : 0)),
          stl: Math.max(0, (ps.stl || 0) - (event.event_type === "steal" ? 1 : 0)),
          blk: Math.max(0, (ps.blk || 0) - (event.event_type === "block" ? 1 : 0)),
          turnovers: Math.max(0, (ps.turnovers || 0) - (event.event_type === "turnover" ? 1 : 0)),
          pf: Math.max(0, (ps.pf || 0) - (event.event_type === "foul" ? 1 : 0)),
        }
        payload.reb = payload.oreb + payload.dreb
        await supabase.from("basketball_player_stats").update(payload).eq("id", ps.id)
      }
    }

    if (event.team_id) {
      const { data: ts } = await supabase.from("basketball_team_stats").select("*").eq("match_id", event.match_id).eq("team_id", event.team_id).maybeSingle()
      if (ts) {
        await supabase.from("basketball_team_stats").update({
          points: Math.max(0, (ts.points || 0) - points),
          team_fouls: Math.max(0, (ts.team_fouls || 0) - (event.event_type === "foul" ? 1 : 0)),
        }).eq("id", ts.id)
      }
    }

    await supabase.from("audit_logs").insert({
      action_type: "delete_basketball_event", entity_type: "basketball_event", entity_id: event.id,
      tournament_id: event.tournament_id, match_id: event.match_id, performed_by: user.id,
      old_value: event, summary: `${event.event_type} event deleted`,
    })

    return new Response(JSON.stringify({ success: true, deleted_event: event }), { headers: { "Content-Type": "application/json" } })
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
