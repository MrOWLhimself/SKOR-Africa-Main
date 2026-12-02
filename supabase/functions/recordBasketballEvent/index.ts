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
    if (!(await canManageMatch(supabase, user, body.match_id))) {
      return new Response(JSON.stringify({ success: false, error: "Forbidden" }), { status: 403 })
    }

    const { match_id, team_id, team_name, player_id, player_name, event_type, quarter, assist_player_id, assist_player_name } = body
    const points = POINTS_FOR[event_type] || 0

    const { data: match } = await supabase.from("matches").select("*").eq("id", match_id).single()
    if (!match) return new Response(JSON.stringify({ success: false, error: "Match not found" }), { status: 404 })

    const { data: event, error: eventError } = await supabase
      .from("basketball_events")
      .insert({
        match_id, tournament_id: match.tournament_id, competition_id: match.competition_id, season_id: match.season_id,
        team_id, team_name, player_id, player_name, quarter: quarter || 1, event_type, points,
        assisting_player_id: assist_player_id || null, assisting_player_name: assist_player_name || null,
        created_by: user.id,
      })
      .select()
      .single()

    if (eventError) return new Response(JSON.stringify({ success: false, error: eventError.message }), { status: 400 })

    const isHome = team_id === match.home_team_id

    // Match score
    if (SCORING.has(event_type)) {
      await supabase.from("matches").update({
        home_score: (match.home_score || 0) + (isHome ? points : 0),
        away_score: (match.away_score || 0) + (!isHome ? points : 0),
        updated_at: new Date().toISOString(),
      }).eq("id", match_id)
    }

    // Player box score
    if (player_id) {
      const { data: ps } = await supabase.from("basketball_player_stats").select("*").eq("match_id", match_id).eq("player_id", player_id).maybeSingle()
      const cur = ps || { points: 0, fgm: 0, fga: 0, two_pm: 0, two_pa: 0, three_pm: 0, three_pa: 0, ftm: 0, fta: 0, oreb: 0, dreb: 0, ast: 0, stl: 0, blk: 0, turnovers: 0, pf: 0 }
      const shot = SHOT_ATTEMPT[event_type]
      const payload: any = {
        match_id, tournament_id: match.tournament_id, player_id, player_name: player_name || cur.player_name,
        team_id, team_name: team_name || cur.team_name,
        points: (cur.points || 0) + points,
        fgm: (cur.fgm || 0) + (event_type === "two_point_made" || event_type === "three_point_made" ? 1 : 0),
        fga: (cur.fga || 0) + (shot === "2p" || shot === "3p" ? 1 : 0),
        two_pm: (cur.two_pm || 0) + (event_type === "two_point_made" ? 1 : 0),
        two_pa: (cur.two_pa || 0) + (shot === "2p" ? 1 : 0),
        three_pm: (cur.three_pm || 0) + (event_type === "three_point_made" ? 1 : 0),
        three_pa: (cur.three_pa || 0) + (shot === "3p" ? 1 : 0),
        ftm: (cur.ftm || 0) + (event_type === "free_throw_made" ? 1 : 0),
        fta: (cur.fta || 0) + (shot === "ft" ? 1 : 0),
        oreb: (cur.oreb || 0) + (event_type === "rebound_offensive" ? 1 : 0),
        dreb: (cur.dreb || 0) + (event_type === "rebound_defensive" ? 1 : 0),
        ast: (cur.ast || 0) + (event_type === "assist" ? 1 : 0),
        stl: (cur.stl || 0) + (event_type === "steal" ? 1 : 0),
        blk: (cur.blk || 0) + (event_type === "block" ? 1 : 0),
        turnovers: (cur.turnovers || 0) + (event_type === "turnover" ? 1 : 0),
        pf: (cur.pf || 0) + (event_type === "foul" ? 1 : 0),
      }
      payload.reb = payload.oreb + payload.dreb
      payload.fouled_out = payload.pf >= 5 ? true : (ps?.fouled_out || false)

      if (ps?.id) await supabase.from("basketball_player_stats").update(payload).eq("id", ps.id)
      else await supabase.from("basketball_player_stats").insert(payload)

      // Assist credit for the passer, if named on the same scoring event
      if (assist_player_id && SCORING.has(event_type)) {
        const { data: aps } = await supabase.from("basketball_player_stats").select("*").eq("match_id", match_id).eq("player_id", assist_player_id).maybeSingle()
        const acur = aps || { ast: 0 }
        const apayload = { match_id, tournament_id: match.tournament_id, player_id: assist_player_id, player_name: assist_player_name, team_id, team_name, ast: (acur.ast || 0) + 1 }
        if (aps?.id) await supabase.from("basketball_player_stats").update(apayload).eq("id", aps.id)
        else await supabase.from("basketball_player_stats").insert(apayload)
      }
    }

    // Team totals + foul-to-bonus tracking
    const { data: ts } = await supabase.from("basketball_team_stats").select("*").eq("match_id", match_id).eq("team_id", team_id).maybeSingle()
    const tcur = ts || { points: 0, team_fouls: 0 }
    const tpayload: any = {
      match_id, team_id, team_name,
      points: (tcur.points || 0) + points,
      team_fouls: (tcur.team_fouls || 0) + (event_type === "foul" ? 1 : 0),
    }
    if (ts?.id) await supabase.from("basketball_team_stats").update(tpayload).eq("id", ts.id)
    else await supabase.from("basketball_team_stats").insert(tpayload)

    if (event_type === "foul") {
      const { data: bm } = await supabase.from("basketball_matches").select("*").eq("match_id", match_id).maybeSingle()
      if (bm?.id) {
        const field = isHome ? "home_team_fouls_this_quarter" : "away_team_fouls_this_quarter"
        await supabase.from("basketball_matches").update({ [field]: (bm[field] || 0) + 1 }).eq("id", bm.id)
      }
    }

    return new Response(JSON.stringify({ success: true, event }), { headers: { "Content-Type": "application/json" } })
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
