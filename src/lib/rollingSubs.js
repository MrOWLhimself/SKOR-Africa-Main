// Rolling substitutions: pure helpers shared by the Match Desk, the public timeline and tests.

const SUB_TYPES = new Set(["substitution", "sub_on", "sub_off", "goalkeeper_change"]);
export const pid = (p) => p?.tournament_player_id || p?.player_id || p?.id || null;

/** Seconds played, spells and keeper seconds per player from stint rows. Open stints run to `nowSecond`. */
export function stintTotals(stints = [], nowSecond = 0) {
  const out = new Map();
  for (const s of stints) {
    const on = Number(s.on_second) || 0;
    const off = s.off_second == null ? Math.max(on, Number(nowSecond) || 0) : Number(s.off_second);
    const secs = Math.max(0, off - on);
    const row = out.get(s.player_id) || { secs: 0, spells: 0, gkSecs: 0, onNow: false, sentOff: false, list: [] };
    row.secs += secs;
    if (!s.continues_previous) row.spells += 1;
    if (s.role === "GK") row.gkSecs += secs;
    if (s.off_second == null) row.onNow = true;
    if (s.ended_by === "red_card") row.sentOff = true;
    row.list.push({ on, off: s.off_second == null ? null : off, role: s.role, continues: !!s.continues_previous });
    out.set(s.player_id, row);
  }
  return out;
}

/** "6′" style minutes for badges (whole minutes, floor). */
export const minsLabel = (secs) => `${Math.floor((Number(secs) || 0) / 60)}′`;

/** Spells as "0′–12′, 18′–FT" for lineup cards. Role-swap continuations join the previous spell. */
export function spellsLabel(list = [], fullTime = false) {
  const spells = [];
  for (const s of [...list].sort((a, b) => a.on - b.on)) {
    const last = spells[spells.length - 1];
    if (s.continues && last) { last.off = s.off; continue; }
    spells.push({ on: s.on, off: s.off });
  }
  return spells.map((s) => `${Math.floor(s.on / 60)}′–${s.off == null ? (fullTime ? "FT" : "now") : `${Math.floor(s.off / 60)}′`}`).join(", ");
}

/** Pairs a line change: offs[i] goes off for ons[i]. Returns null when the counts differ or are empty. */
export function pairLineChange(offs = [], ons = []) {
  if (!offs.length || offs.length !== ons.length) return null;
  return offs.map((off, i) => ({ off, on: ons[i] }));
}

/** Players on the pitch vs the format size: { on, size, short } for the "Playing short: 3/4" banner. */
export function pitchCount(players = [], size = 11) {
  const on = players.filter((p) => p.onPitch && !isSentOff(p)).length;
  return { on, size, short: on < size };
}

export const isSentOff = (p) => String(p?.state || "").toUpperCase() === "SENT_OFF" || p?.sent_off_minute != null;

/**
 * Public timeline for rolling formats: every substitution is folded into one
 * "Substitutions (n)" row per team, placed at the last swap. Other events are unchanged.
 */
export function collapseRollingSubs(events = []) {
  const subs = new Map();
  const rest = [];
  for (const e of events) {
    const t = String(e.event_type || e.type || "").toLowerCase();
    if (SUB_TYPES.has(t)) {
      const k = e.team_id || "team";
      const g = subs.get(k) || { team_id: e.team_id, count: 0, last: e };
      g.count += t === "goalkeeper_change" ? 0 : 1;
      const at = (Number(e.minute) || 0) * 60 + (Number(e.event_second) || 0);
      const lastAt = (Number(g.last.minute) || 0) * 60 + (Number(g.last.event_second) || 0);
      if (at >= lastAt) g.last = e;
      subs.set(k, g);
    } else rest.push(e);
  }
  const summaries = [...subs.values()].filter((g) => g.count > 0).map((g) => ({
    ...g.last, id: `subs-${g.team_id}`, event_type: "substitutions_summary", summary_count: g.count,
    player_name: null, related_player_name: null,
  }));
  return [...rest, ...summaries];
}

/** True when an event is a rolling swap that should not trigger alerts, banners or report sentences. */
export const isRollingSwap = (e, rolling) => !!rolling && SUB_TYPES.has(String(e?.event_type || e?.type || "").toLowerCase());
