import { useEffect } from "react";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/lib/AuthContext";

const wait = (ms) => new Promise((r) => globalThis.setTimeout(r, ms));
const finish = (id, status, result, error) => supabase.rpc("skor_card_job_finish", { p_job: id, p_status: status, p_result: result || null, p_error: error || null }).then(() => {}, () => {});

/** Make and send the full-time cards of one queued match. */
async function runJob(job) {
  const s = job.settings || {};
  try {
    // Loaded only when there is work, so the card drawing code is not part of every page load.
    const [{ deliverCard, saveCard }, { slotsForMatch }] = await Promise.all([import("@/lib/shareCardDelivery"), import("@/lib/cardBuilders")]);
    const { data, error } = await supabase.rpc("skor_card_match", { p_match_id: job.match_id });
    if (error) throw error;
    if (!data?.match || String(data.match.status || "").toLowerCase() !== "completed") { await finish(job.id, "skipped", null, "Match is not completed"); return; }
    const { data: tpl } = await supabase.rpc("skor_card_templates", { p_tournament_id: job.tournament_id });
    const fullTimeSlot = tpl?.enabled ? (await import("@/lib/templateSlots")).fullTimeSlot : null;
    const slots = slotsForMatch(data, { players: s.auto_player_cards !== false, milestones: s.auto_milestones !== false, tpl, fullTimeSlot });
    const channels = s.channels?.length ? s.channels : ["email", "telegram"];
    const teamAudience = s.audiences?.length ? s.audiences : ["squads", "clubs", "followers"];
    let cards = 0, queued = 0;
    for (const slot of slots) {
      const blob = await slot.render("post");
      const saved = await saveCard({ blob, kind: slot.kind, tournamentId: job.tournament_id, title: slot.title, caption: slot.caption, matchId: slot.matchId, teamIds: slot.teamIds, playerIds: slot.playerIds });
      cards += 1;
      const audiences = ["player_match", "milestone"].includes(slot.kind) ? ["players", "clubs"] : slot.kind === "motm" ? [...new Set([...teamAudience, "players"])] : teamAudience;
      try { const r = await deliverCard(saved.id, audiences, channels); queued += r.queued || 0; } catch { /* the card is saved; it can be sent from Card Studio */ }
      await wait(1200);
    }
    await finish(job.id, "done", { cards, queued });
  } catch (e) { await finish(job.id, "failed", null, String(e?.message || e)); }
}

/**
 * Runs quietly for signed-in users:
 *  - makes and sends automatic full-time cards for competitions the user organises (jobs queued by the database);
 *  - credits the card that brought a new account here (sign-up attribution).
 */
export default function AutoCardWorker() {
  const { user } = useAuth();
  const uid = user?.id;
  useEffect(() => {
    if (!uid) return undefined;
    try {
      const ref = JSON.parse(globalThis.localStorage.getItem("skor_card_ref") || "null");
      if (ref?.id && Date.now() - Number(ref.at || 0) < 30 * 864e5) supabase.rpc("skor_card_attribute", { p_card: ref.id }).then(() => globalThis.localStorage.removeItem("skor_card_ref"), () => {});
    } catch { /* storage unavailable */ }
    let stop = false, running = false;
    const tick = async () => {
      if (stop || running || globalThis.document?.hidden) return;
      running = true;
      try {
        const { data: jobs } = await supabase.rpc("skor_card_jobs_claim", { p_limit: 2 });
        for (const job of jobs || []) { if (stop) break; await runJob(job); }
      } catch { /* try again next tick */ } finally { running = false; }
    };
    const first = globalThis.setTimeout(tick, 15000);
    const every = globalThis.setInterval(tick, 120000);
    return () => { stop = true; globalThis.clearTimeout(first); globalThis.clearInterval(every); };
  }, [uid]);
  return null;
}
