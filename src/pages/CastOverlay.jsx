import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useParams, useSearchParams } from "react-router-dom";
import { supabase } from "@/lib/supabase";
import "@/styles/cast.css";

// Skor Cast: OBS browser-source overlay (1920x1080, transparent background).
// Data comes from cast_snapshot(match, key); realtime pings trigger a refetch,
// with a 30s poll as fallback for weak connections.

const GOAL_TYPES = new Set(["goal", "penalty_goal", "own_goal"]);
const RED_TYPES = new Set(["red_card", "second_yellow", "second_yellow_red"]);
const PERIOD_LABEL = { PRE: "", "1H": "1ST", HT: "HT", "2H": "2ND", ET1: "ET", ETB: "ET BREAK", ET2: "ET", PENS: "PENS", FT: "FT" };

function periodOffsetMinutes(period, pm) {
  if (period === "2H") return pm;
  if (period === "ET1") return pm * 2;
  if (period === "ET2") return pm * 2 + 15;
  return 0;
}

export function castClockSeconds(snap, now) {
  if (!snap) return null;
  const o = snap.overlay || {};
  const pm = Number(snap.match?.period_minutes) || 45;
  const overlayUsed = o.period && o.period !== "PRE";
  if (overlayUsed) {
    if (["HT", "FT", "ETB", "PENS"].includes(o.period)) return null;
    let ms = Number(o.paused_elapsed_ms) || 0;
    if (o.clock_running && o.period_started_at) ms += Math.max(0, now - new Date(o.period_started_at).getTime());
    return periodOffsetMinutes(o.period, pm) * 60 + Math.floor(ms / 1000);
  }
  const d = snap.match?.desk_clock;
  if (!d || (d.minute == null && !d.running)) return null;
  let s = (Number(d.minute) || 0) * 60 + (Number(d.second) || 0);
  if (d.running && d.anchor) s += Math.max(0, Math.floor((now - new Date(d.anchor).getTime()) / 1000));
  return s;
}

const fmtClock = (s) => `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
const surname = (n) => { const p = String(n || "").trim().split(/\s+/); return p.length > 1 ? p[p.length - 1] : p[0] || ""; };

function Crest({ team, size = 44 }) {
  const [bad, setBad] = useState(false);
  if (team?.logo && !bad) return <img className="cx-crest" src={team.logo} alt="" width={size} height={size} onError={() => setBad(true)} />;
  return <span className="cx-crest cx-crest-txt" style={{ width: size, height: size, background: team?.color || "#333" }}>{(team?.short || "?").slice(0, 3)}</span>;
}

function Scorebug({ snap, clock, position }) {
  const o = snap.overlay || {};
  const m = snap.match || {};
  const period = o.period && o.period !== "PRE" ? o.period : null;
  const label = period ? PERIOD_LABEL[period] : (/full/i.test(m.period || "") || /complet|finish/i.test(m.status || "") ? "FT" : "");
  const reds = (side) => snap.events.filter((e) => e.side === side && RED_TYPES.has(e.type)).length;
  return (
    <div className={`cx-bug cx-${position}`}>
      {snap.competition?.logo ? <img className="cx-bug-comp" src={snap.competition.logo} alt="" /> : <span className="cx-bug-skor">SKOR</span>}
      <div className="cx-bug-team"><span className="cx-bug-bar" style={{ background: snap.home.color }} /><span>{snap.home.short}</span>{reds("home") > 0 && <i className="cx-red">{reds("home")}</i>}</div>
      <div className="cx-bug-score">{m.home_score}<span>-</span>{m.away_score}</div>
      <div className="cx-bug-team">{reds("away") > 0 && <i className="cx-red">{reds("away")}</i>}<span>{snap.away.short}</span><span className="cx-bug-bar" style={{ background: snap.away.color }} /></div>
      <div className="cx-bug-clock">
        {clock != null ? fmtClock(clock) : label || "--:--"}
        {clock != null && label && <small>{label}</small>}
        {o.stoppage_minutes > 0 && clock != null && <b className="cx-stop">+{o.stoppage_minutes}</b>}
      </div>
    </div>
  );
}

function GoalBanner({ ev, snap }) {
  const team = ev.side === "away" ? snap.away : snap.home;
  const own = ev.type === "own_goal";
  return (
    <div className="cx-goal" key={ev.id}>
      <div className="cx-goal-word">GOAL</div>
      <Crest team={team} size={64} />
      <div className="cx-goal-text">
        <strong>{ev.player || team.name}{own ? " (OG)" : ev.type === "penalty_goal" ? " (pen)" : ""}</strong>
        <span>{ev.minute != null ? `${ev.minute}'` : ""}{ev.related && !own ? ` · Assist ${ev.related}` : ""}</span>
      </div>
      <div className="cx-goal-score">{snap.home.short} {snap.match.home_score}-{snap.match.away_score} {snap.away.short}</div>
    </div>
  );
}

function Scorers({ snap, side }) {
  const list = snap.events.filter((e) => GOAL_TYPES.has(e.type) && e.side === side);
  return <ul className="cx-scorers">{list.map((e) => <li key={e.id}>{surname(e.player)} {e.minute != null ? `${e.minute}'` : ""}{e.type === "own_goal" ? " OG" : e.type === "penalty_goal" ? " P" : ""}</li>)}</ul>;
}

function Panel({ snap, card, sponsorIdx }) {
  const m = snap.match;
  if (card === "halftime" || card === "fulltime") {
    return (
      <div className="cx-panel cx-result">
        <div className="cx-kicker">{card === "halftime" ? "Half-time" : "Full-time"}{m.round ? ` · ${m.round}` : ""}</div>
        <div className="cx-result-row">
          <div className="cx-result-team"><Crest team={snap.home} size={96} /><span>{snap.home.name}</span></div>
          <div className="cx-result-score">{m.home_score}<span>-</span>{m.away_score}</div>
          <div className="cx-result-team"><Crest team={snap.away} size={96} /><span>{snap.away.name}</span></div>
        </div>
        {m.pens && <div className="cx-pens">Penalties {m.pens.home}-{m.pens.away}</div>}
        <div className="cx-result-scorers"><Scorers snap={snap} side="home" /><Scorers snap={snap} side="away" /></div>
      </div>
    );
  }
  if (card === "stats") {
    const rows = [["shots", "Shots"], ["on_target", "On target"], ["corners", "Corners"], ["fouls", "Fouls"], ["saves", "Saves"], ["yellow", "Yellow cards"], ["red", "Red cards"]]
      .filter(([k]) => snap.stats?.[k]);
    return (
      <div className="cx-panel cx-stats">
        <div className="cx-stats-head"><Crest team={snap.home} size={52} /><span>Match stats</span><Crest team={snap.away} size={52} /></div>
        {rows.length === 0 && <p className="cx-empty">Stats appear as the match is logged.</p>}
        {rows.map(([k, label]) => {
          const h = snap.stats[k].home, a = snap.stats[k].away, t = h + a || 1;
          return (
            <div className="cx-stat" key={k}>
              <b>{h}</b><div className="cx-stat-mid"><span>{label}</span><div className="cx-stat-bar"><i style={{ width: `${(h / t) * 100}%`, background: snap.home.color }} /><i style={{ width: `${(a / t) * 100}%`, background: snap.away.color }} /></div></div><b>{a}</b>
            </div>
          );
        })}
      </div>
    );
  }
  if (card === "lineup_home" || card === "lineup_away") {
    const side = card === "lineup_home" ? "home" : "away";
    const team = snap[side];
    const players = (snap.lineups?.[side] || []);
    const starters = players.filter((p) => p.start);
    // Rolling-sub formats: during play, show who is on the pitch right now.
    const current = snap.rolling && /live/i.test(m.status || "") ? players.filter((p) => p.on) : [];
    const shown = current.length ? current : starters.length ? starters : players;
    return (
      <div className="cx-panel cx-lineup">
        <div className="cx-lineup-head"><Crest team={team} size={64} /><div><div className="cx-kicker">{current.length ? "On the pitch" : "Starting lineup"}</div><strong>{team.name}</strong></div></div>
        {shown.length === 0 ? <p className="cx-empty">Lineup not submitted yet.</p> : (
          <ol className="cx-lineup-list">{shown.map((p, i) => <li key={`${p.name}${i}`}><span className="cx-no">{p.no ?? ""}</span>{p.name}{p.gk ? <em>GK</em> : null}{p.c ? <em>C</em> : null}</li>)}</ol>
        )}
      </div>
    );
  }
  if (card === "scorers") {
    return (
      <div className="cx-panel cx-result">
        <div className="cx-kicker">Goals</div>
        <div className="cx-result-row"><div className="cx-result-team"><Crest team={snap.home} size={72} /></div><div className="cx-result-score">{m.home_score}<span>-</span>{m.away_score}</div><div className="cx-result-team"><Crest team={snap.away} size={72} /></div></div>
        <div className="cx-result-scorers"><Scorers snap={snap} side="home" /><Scorers snap={snap} side="away" /></div>
      </div>
    );
  }
  if (card === "upcoming" && snap.next_match) {
    const n = snap.next_match;
    return (
      <div className="cx-panel cx-next">
        <div className="cx-kicker">Up next</div>
        <strong>{n.home} <span>vs</span> {n.away}</strong>
        <p>{[n.date && new Date(`${n.date}T00:00:00`).toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" }), n.time, n.venue].filter(Boolean).join(" · ")}</p>
      </div>
    );
  }
  if (card === "sponsor" && snap.sponsors?.length) {
    const s = snap.sponsors[sponsorIdx % snap.sponsors.length];
    return <div className="cx-panel cx-sponsor"><div className="cx-kicker">Supported by</div><img src={s.logo} alt={s.name} /><strong>{s.name}</strong>{s.tagline && <p>{s.tagline}</p>}</div>;
  }
  return null;
}

export const DEMO_SNAPSHOT = () => {
  const now = Date.now();
  return {
    server_now: new Date(now).toISOString(),
    match: { status: "Live", round: "Matchday 7", home_score: 2, away_score: 1, period_minutes: 45, desk_clock: {} },
    home: { name: "Eko United", short: "EKO", color: "#BFFE00" },
    away: { name: "Harbour City FC", short: "HCF", color: "#3BA7FF" },
    competition: { name: "Demo League" },
    overlay: { period: "2H", clock_running: true, period_started_at: new Date(now - (22 * 60 + 14) * 1000).toISOString(), paused_elapsed_ms: 0, stoppage_minutes: 0, scorebug_visible: true, active_card: "none" },
    events: [
      { id: "d1", type: "goal", minute: 12, side: "home", player: "Tunde Bakare", related: "Musa Okon" },
      { id: "d2", type: "goal", minute: 38, side: "away", player: "Kwame Asante" },
      { id: "d3", type: "goal", minute: 66, side: "home", player: "Chidi Nwosu", related: "Tunde Bakare" },
    ],
    stats: { shots: { home: 11, away: 7 }, on_target: { home: 5, away: 3 }, corners: { home: 6, away: 2 }, fouls: { home: 9, away: 12 }, saves: { home: 2, away: 3 }, yellow: { home: 1, away: 2 } },
    lineups: {}, sponsors: [], settings: {}, next_match: { home: "Lagoon Stars", away: "Eko United", date: "2026-12-26", time: "16:00", venue: "Community Stadium" },
  };
};

export default function CastOverlay() {
  const { matchId } = useParams();
  const [params] = useSearchParams();
  const key = params.get("k") || "";
  const demo = params.get("demo");
  const [snap, setSnap] = useState(() => (demo ? DEMO_SNAPSHOT() : null));
  const [error, setError] = useState("");
  const [now, setNow] = useState(Date.now());
  const [goal, setGoal] = useState(null);
  const [sponsorIdx, setSponsorIdx] = useState(0);
  const offsetRef = useRef(0);
  const seenRef = useRef(null);
  const timerRef = useRef(null);

  // Transparent page for OBS.
  useEffect(() => {
    const els = [document.documentElement, document.body, document.getElementById("root")].filter(Boolean);
    const prev = els.map((el) => el.style.background);
    els.forEach((el) => { el.style.background = "transparent"; });
    document.body.classList.add("cx-body");
    return () => { els.forEach((el, i) => { el.style.background = prev[i]; }); document.body.classList.remove("cx-body"); };
  }, []);

  const load = useCallback(async () => {
    if (demo) return;
    const t0 = Date.now();
    const { data, error: err } = await supabase.rpc("cast_snapshot", { p_match_id: matchId, p_key: key });
    if (err) { setError(err.message || "Could not load the match."); return; }
    const t1 = Date.now();
    offsetRef.current = new Date(data.server_now).getTime() - (t0 + t1) / 2;
    setError("");
    setSnap(data);
  }, [matchId, key, demo]);

  const scheduleLoad = useCallback(() => {
    clearTimeout(timerRef.current);
    timerRef.current = setTimeout(load, 350);
  }, [load]);

  useEffect(() => {
    load();
    if (demo) return undefined;
    const poll = setInterval(load, 30000);
    const ch = supabase.channel(`cast:${matchId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "match_overlay_state", filter: `match_id=eq.${matchId}` }, scheduleLoad)
      .on("postgres_changes", { event: "*", schema: "public", table: "match_events", filter: `match_id=eq.${matchId}` }, scheduleLoad)
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "matches", filter: `id=eq.${matchId}` }, scheduleLoad)
      .subscribe((status) => { if (status === "SUBSCRIBED") load(); });
    const onVis = () => { if (document.visibilityState === "visible") load(); };
    document.addEventListener("visibilitychange", onVis);
    return () => { clearInterval(poll); clearTimeout(timerRef.current); supabase.removeChannel(ch); document.removeEventListener("visibilitychange", onVis); };
  }, [matchId, load, scheduleLoad, demo]);

  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 500); return () => clearInterval(t); }, []);

  // Goal banner for goals that arrive while the overlay is open.
  useEffect(() => {
    if (!snap) return undefined;
    const goals = snap.events.filter((e) => GOAL_TYPES.has(e.type));
    if (seenRef.current === null) { seenRef.current = new Set(goals.map((g) => g.id)); if (demo === "goal") setGoal(goals[goals.length - 1]); return undefined; }
    const fresh = goals.filter((g) => !seenRef.current.has(g.id));
    fresh.forEach((g) => seenRef.current.add(g.id));
    if (!fresh.length) return undefined;
    setGoal(fresh[fresh.length - 1]);
    const t = setTimeout(() => setGoal(null), 9000);
    return () => clearTimeout(t);
  }, [snap, demo]);

  const rotation = Math.max(5, Number(snap?.settings?.sponsor_rotation_seconds) || 20);
  const sponsorCount = snap?.sponsors?.length || 0;
  useEffect(() => {
    if (sponsorCount < 2) return undefined;
    const t = setInterval(() => setSponsorIdx((i) => i + 1), rotation * 1000);
    return () => clearInterval(t);
  }, [sponsorCount, rotation]);

  const serverNow = now + offsetRef.current;
  const clock = useMemo(() => castClockSeconds(snap, serverNow), [snap, serverNow]);

  if (error) return <div className="cx-root"><div className="cx-error">{error}</div></div>;
  if (!snap) return <div className="cx-root" />;

  const o = snap.overlay || {};
  const card = demo && demo !== "goal" && demo !== "1" ? demo : o.active_card;
  const position = snap.settings?.scorebug_position || "top-left";
  const sponsor = sponsorCount ? snap.sponsors[sponsorIdx % sponsorCount] : null;
  const accent = snap.settings?.accent_color || "#BFFE00";

  return (
    <div className="cx-root" style={{ "--cx-accent": accent }}>
      {o.scorebug_visible !== false && <Scorebug snap={snap} clock={clock} position={position} />}
      {card && card !== "none" && card !== "goal" && <div className="cx-center"><Panel snap={snap} card={card} sponsorIdx={sponsorIdx} /></div>}
      {goal && <GoalBanner ev={goal} snap={snap} />}
      {sponsor && card !== "sponsor" && <div className="cx-sponsor-chip" key={sponsorIdx}><span>Partner</span><img src={sponsor.logo} alt={sponsor.name} /></div>}
      {snap.settings?.show_watermark !== false && <div className="cx-mark"><b>SKOR</b> CAST <span>skor.africa</span></div>}
    </div>
  );
}
