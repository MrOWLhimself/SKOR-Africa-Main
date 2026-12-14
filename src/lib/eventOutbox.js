// Device outbox for official match events captured on a weak or dropped connection.
// Every entry keeps its mutation id, so re-sending after a timeout can never
// create a duplicate: the server treats the second send as the same event.
import { isNetworkError } from './friendlyError.js';

export const OUTBOX_KEY = 'skor-match-event-outbox-v2';
export const OUTBOX_EVENT = 'skor:event-outbox';

const storage = () => { try { return globalThis.localStorage || null; } catch { return null; } };
export function readOutbox() {
  try { return JSON.parse(storage()?.getItem(OUTBOX_KEY) || '[]') || []; } catch { return []; }
}
function writeOutbox(list) {
  try { storage()?.setItem(OUTBOX_KEY, JSON.stringify(list)); } catch { /* storage full or blocked */ }
  try { globalThis.dispatchEvent?.(new globalThis.CustomEvent(OUTBOX_EVENT, { detail: { count: list.length } })); } catch { /* non-browser */ }
}

/** Should a failed send be kept on the device instead of shown as an error? */
export function shouldQueue(error) {
  const offline = typeof navigator !== 'undefined' && navigator.onLine === false;
  return offline || isNetworkError(error);
}

export function queueEvent(payload) {
  const list = readOutbox();
  const id = payload.mutation_id || payload.idempotency_key;
  if (!list.some((p) => (p.mutation_id || p.idempotency_key) === id)) list.push({ ...payload, queued_at: new Date().toISOString() });
  writeOutbox(list);
  return list.length;
}

export const outboxCount = (matchId = null) => readOutbox().filter((p) => !matchId || p.match_id === matchId).length;

/** Remove one queued entry (undo before it was ever sent). */
export function dropQueued(mutationId) {
  const list = readOutbox();
  const next = list.filter((p) => (p.mutation_id || p.idempotency_key) !== mutationId);
  writeOutbox(next);
  return next.length !== list.length;
}

export const outboxRpcParams = (p, source = 'OFFLINE_SYNC') => ({
  p_match_id: p.match_id,
  p_team_id: p.team_id || null,
  p_tournament_player_id: p.tournament_player_id || p.player_id || null,
  p_player_name: p.player_name || null,
  p_related_tournament_player_id: p.related_tournament_player_id || p.related_player_id || null,
  p_related_player_name: p.related_player_name || null,
  p_event_type: p.event_type,
  p_minute: Number(p.minute || 0),
  p_second: Number(p.event_second || 0),
  p_metadata: { ...(p.metadata || {}), client_source: `${p.metadata?.client_source || 'SIMPLE_MATCH_CENTRE'}_${source}` },
  p_mutation_id: p.mutation_id || p.idempotency_key,
});

let flushing = null;
/**
 * Send queued events in the order they were captured. Network failures stay queued
 * (and stop the run, keeping order); entries the server rejects outright are removed
 * and returned in `rejected` so the scorer can be told.
 */
export function flushOutbox(send) {
  if (flushing) return flushing;
  flushing = (async () => {
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return { sent: 0, remaining: outboxCount(), rejected: [] };
    const queue = readOutbox();
    let sent = 0; const rejected = []; const done = new Set();
    for (const p of queue) {
      const id = p.mutation_id || p.idempotency_key;
      try { await send(p); sent += 1; done.add(id); }
      catch (error) {
        if (shouldQueue(error)) break;
        rejected.push({ ...p, error: error?.message || String(error) }); done.add(id);
      }
    }
    // Re-read so events captured while flushing are kept.
    const remaining = readOutbox().filter((p) => !done.has(p.mutation_id || p.idempotency_key));
    writeOutbox(remaining);
    return { sent, remaining: remaining.length, rejected };
  })().finally(() => { flushing = null; });
  return flushing;
}
