import { serve } from "https://deno.land/std@0.168.0/http/server.ts"
import { requireUser, canManageMatch, serviceClient, corsHeaders, json } from "../_shared/auth.ts"

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders })
  const supabase = serviceClient()
  try {
    const body = await req.json()
    const eventId = body.event_id || body.match_event_id
    if (!eventId) return json({ success: false, error: "event_id is required" }, 400)
    const user = await requireUser(req, supabase)
    const { data: event, error: fetchError } = await supabase.from("match_events").select("id,match_id,tournament_id,competition_id,event_type,player_name").eq("id", eventId).maybeSingle()
    if (fetchError || !event) return json({ success: false, error: "Match event not found" }, 404)
    if (!(await canManageMatch(supabase, user, event.match_id))) return json({ success: false, error: "Forbidden" }, 403)
    const { data, error } = await supabase.rpc("delete_match_event_internal", { p_event_id: eventId })
    if (error) return json({ success: false, error: error.message }, 400)
    await supabase.from("audit_logs").insert({ action_type: "delete_match_event", entity_type: "match_event", entity_id: eventId, tournament_id: event.tournament_id, competition_id: event.competition_id, match_id: event.match_id, performed_by: user.id, old_value: event, summary: `${event.event_type} event deleted and match state rebuilt` })
    return json(data || { success: true })
  } catch (err: any) {
    if (err?.message === "UNAUTHORIZED") return json({ success: false, error: "Authentication required" }, 401)
    return json({ success: false, error: err?.message || String(err) }, 500)
  }
})
