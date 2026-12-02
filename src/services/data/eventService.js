/**
 * eventService.js — legacy SDK ONLY mode
 * All match event operations route directly to legacy SDK.
 */

import { skor } from "@/api/skorClient";
import { supabase } from "@/lib/supabase";
import { recordLiveMatchEvent } from "@/lib/liveSyncEngine";

export async function createEvent(eventData) {
  return recordLiveMatchEvent(eventData);
}

/**
 * Deletes a match event and rebuilds score + player stats.
 * The delete service only recognises tournament creators and moderators, so organisers who manage the
 * competition (the same people allowed to record events) were refused. When it refuses, the event is removed
 * through skor_delete_match_event (same permission rule as recording, also after full time), falling back to
 * the older routes while that function is not yet installed.
 */
export async function deleteEvent(eventId, reason) {
  if (!eventId) throw new Error("Nothing to delete");
  // 1. Organiser delete (same permission as recording; works after full time). Missing until the v273 SQL is run.
  const own = await supabase.rpc("skor_delete_match_event", { p_event_id: eventId, p_reason: reason || null });
  if (!own.error) return own.data;
  const missing = own.error.code === "PGRST202" || /could not find the function|does not exist/i.test(own.error.message || "");
  if (!missing) throw new Error(own.error.message || "Could not delete the event");
  // 2. Older routes, until the SQL is in.
  let edgeError = null;
  try {
    const res = await skor.functions.invoke("deleteMatchEvent", { event_id: eventId });
    if (res?.data && res.data.success === false) throw new Error(res.data.error || "Could not delete the event");
    return res?.data;
  } catch (e) { edgeError = e; }
  const { data, error } = await supabase.rpc("operator_undo_match_event", { p_event_id: eventId, p_session_id: null });
  if (error) {
    const msg = error.message || edgeError?.message || "Could not delete the event";
    throw new Error(/not found/i.test(msg) ? "This event was already removed." : msg);
  }
  return data;
}

// Alias
export async function deleteMatchEvent(eventId) {
  return deleteEvent(eventId);
}

export async function getMatchEvents(matchId) {
  return skor.entities.MatchEvent.filter({ match_id: matchId }, "minute", 500);
}

export async function getTournamentEvents(tournamentId) {
  return skor.entities.MatchEvent.filter({ tournament_id: tournamentId }, "minute", 5000);
}