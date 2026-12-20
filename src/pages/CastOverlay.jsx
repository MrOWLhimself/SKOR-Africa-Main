import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useParams, useSearchParams } from "react-router-dom";
import { supabase } from "@/lib/supabase";
import { GOAL_TYPES, RED_TYPES, BANNER_MS, freshBanners, castOptions, basketballClock, basketballPeriod, fmtGameClock } from "@/lib/castOverlay";
import "@/styles/cast.css";

// Skor Cast: OBS browser-source overlay (1920x1080, transparent background).
// Data comes from cast_snapshot(match, key); realtime pings trigger a refetch.
// A 30s poll runs only while realtime is down. Basketball polls every 4s because
// the basketball console tables are not on realtime. The last good state stays on
// screen while reconnecting.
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

function BasketballBug({ snap, position, serverNow }) {
  const b = snap.basketball || {};
  const m = snap.match || {};
  const live = b.has_events;
  const hs = live ? b.home_score : m.home_score, as = live ? b.away_score : m.away_score;
  const clock = basketballClock(b, snap.server_now, serverNow);
  const done = /complet|final|finish/i.test(`${b.status || ""} ${m.status || ""}`);
  const bonus = (f) => b.bonus_at && f >= b.bonus_at;
  const team = (side) => {
    const t = snap[side], f = b[`${side}_fouls`] || 0;
    return (
      <div className="cx-bbx-team">
        <span className="cx-bug-bar" style={{ background: t.color }} />
        <span className="cx-bbx-name">{t.short}</span>
        <span className="cx-bbx-fouls">{bonus(f) ? <b>BONUS</b> : null}F {f}</span>
      </div>
    );
  };
  return (
    <div className={`cx-bug cx-bbx cx-${position}`}>
      {snap.competition?.logo ? <img className="cx-bug-comp" src={snap.competition.logo} alt="" /> : <span className="cx-bug-skor">SKOR</span>}
      {team("home")}
      <div className="cx-bug-score">{hs}<span>-</span>{as}</div>
      {team("away")}
      <div className="cx-bug-clock">
        {done ? "FINAL" : clock != null ? fmtGameClock(clock) : "--:--"}
        {!done && <small>{basketballPeriod(b.quarter, b.quarters)}</small>}
      </div>
    </div>
  );
}

function EventBanner({ ev, snap }) {
  if (ev.kind === "goal") return <GoalBanner ev={ev} snap={snap} />;
  const team = ev.side === "away" ? snap.away : snap.home;
  const min = ev.minute != null ? `${ev.minute}'` : "";
  if (ev.kind === "sub") {
    return (
      <div className="cx-goal cx-banner cx-banner-sub" key={ev.id}>
        <div className="cx-goal-word">SUB</div>
        <Crest team={team} size={56} />
        <div className="cx-goal-text">
          <strong><i className="cx-on">▲</i>{ev.player || "Player on"}</strong>
          <span><i className="cx-off">▼</i>{ev.related || "Player off"}{min ? ` · ${min}` : ""}</span>
        </div>
      </div>
    );
  }
  const red = ev.kind === "red";
  return (
    <div className={`cx-goal cx-banner ${red ? "cx-banner-red" : "cx-banner-yellow"}`} key={ev.id}>
      <div className="cx-goal-word"><span className="cx-card-icon" />{red ? (ev.type === "red_card" ? "RED CARD" : "SECOND YELLOW") : "YELLOW CARD"}</div>
      <Crest team={team} size={56} />
      <div className="cx-goal-text">
        <strong>{ev.player || team.name}</strong>
        <span>{[team.name, min].filter(Boolean).join(" · ")}</span>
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
  if (card === "standings") {
    const st = snap.standings;
    return (
      <div className="cx-panel cx-table">
        <div className="cx-kicker">{st?.group ? `Standings · ${st.group}` : "Standings"}</div>
        {!st?.rows?.length ? <p className="cx-empty">The table appears once results are in.</p> : (
          <table>
            <thead><tr><th>#</th><th className="cx-t-team">Team</th><th>P</th><th>GD</th><th>Pts</th></tr></thead>
            <tbody>{st.rows.map((r, i) => (
              <tr key={`${r.team}${i}`} className={r.hl ? "cx-hl" : ""} style={r.hl ? { "--cx-hl": snap[r.hl]?.color || "var(--cx-accent)" } : undefined}>
                <td>{r.pos ?? ""}</td><td className="cx-t-team">{r.team}</td><td>{r.p ?? 0}</td><td>{r.gd > 0 ? `+${r.gd}` : r.gd ?? 0}</td><td><b>{r.pts ?? 0}</b></td>
              </tr>
            ))}</tbody>
          </table>
        )}
      </div>
    );
  }
  if (card === "motm") {
    const p = snap.motm;
    const team = p?.side ? snap[p.side] : null;
    return (
      <div className="cx-panel cx-motm">
        <div className="cx-kicker">Player of the Match</div>
        {!p ? <p className="cx-empty">Player of the Match has not been named yet.</p> : (
          <div className="cx-motm-row">
            {team && <Crest team={team} size={96} />}
            <div><strong>{p.name}</strong>{(team || p.no != null) && <span>{[p.no != null ? `#${p.no}` : null, team?.name].filter(Boolean).join(" · ")}</span>}</div>
          </div>
        )}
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
      { id: "d4", type: "yellow_card", minute: 70, side: "away", player: "Kofi Mensah" },
      { id: "d5", type: "red_card", minute: 74, side: "away", player: "Yaw Boateng" },
      { id: "d6", type: "substitution", minute: 78, side: "home", player: "Emeka Obi", related: "Musa Okon" },
    ],
    stats: { shots: { home: 11, away: 7 }, on_target: { home: 5, away: 3 }, corners: { home: 6, away: 2 }, fouls: { home: 9, away: 12 }, saves: { home: 2, away: 3 }, yellow: { home: 1, away: 2 } },
    standings: { group: "Group A", rows: [
      { pos: 1, team: "Eko United", p: 6, gd: 9, pts: 16, hl: "home" }, { pos: 2, team: "Lagoon Stars", p: 6, gd: 5, pts: 13 },
      { pos: 3, team: "Harbour City FC", p: 6, gd: 2, pts: 10, hl: "away" }, { pos: 4, team: "Ikeja Rovers", p: 6, gd: -1, pts: 7 },
      { pos: 5, team: "Surulere Youth", p: 6, gd: -6, pts: 4 }, { pos: 6, team: "Badagry FC", p: 6, gd: -9, pts: 2 }] },
    motm: { name: "Tunde Bakare", side: "home", no: 10 },
    lineups: {}, sponsors: [], settings: {}, next_match: { home: "Lagoon Stars", away: "Eko United", date: "2026-12-26", time: "16:00", venue: "Community Stadium" },
  };
};

const DEMO_BASKETBALL = () => ({
  ...DEMO_SNAPSHOT(), sport: "basketball",
  match: { status: "Live", home_score: 0, away_score: 0, desk_clock: {} },
  home: { name: "Lagos Kings", short: "LAK", color: "#BFFE00" },
  away: { name: "Abuja Rockets", short: "ABR", color: "#FF8A3B" },
  overlay: { scorebug_visible: true, active_card: "none" }, events: [], stats: {},
  basketball: { quarter: 3, quarters: 4, clock_seconds: 372, clock_running: true, bonus_at: 5, home_score: 58, away_score: 54, home_fouls: 3, away_fouls: 5, has_events: true },
});

const DEMO_BANNERS = { goal: "d3", yellow: "d4", red: "d5", sub: "d6" };

export default function CastOverlay() {
  const { matchId } = useParams();
  const [params] = useSearchParams();
  const key = params.get("k") || "";
  const demo = params.get("demo");
  const [snap, setSnap] = useState(() => (demo ? (demo === "basketball" ? DEMO_BASKETBALL() : DEMO_SNAPSHOT()) : null));
  const [error, setError] = useState("");
  const [stale, setStale] = useState(false);
  const [rtState, setRtState] = useState("connecting");
  const [now, setNow] = useState(Date.now());
  const [queue, setQueue] = useState([]);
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
    if (err) {
      // A bad key is final. Anything else (network) keeps the last state on screen.
      if (err.code === "42501" || /not valid/i.test(err.message || "")) setError(err.message || "This overlay link is not valid.");
      else setStale(true);
      return;
    }
    const t1 = Date.now();
    offsetRef.current = new Date(data.server_now).getTime() - (t0 + t1) / 2;
    setError("");
    setStale(false);
    setSnap(data);
  }, [matchId, key, demo]);

  const scheduleLoad = useCallback(() => {
    clearTimeout(timerRef.current);
    timerRef.current = setTimeout(load, 350);
  }, [load]);

  useEffect(() => {
    load();
    if (demo) return undefined;
    const ch = supabase.channel(`cast:${matchId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "match_overlay_state", filter: `match_id=eq.${matchId}` }, scheduleLoad)
      .on("postgres_changes", { event: "*", schema: "public", table: "match_events", filter: `match_id=eq.${matchId}` }, scheduleLoad)
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "matches", filter: `id=eq.${matchId}` }, scheduleLoad)
      .subscribe((status) => {
        setRtState(status);
        if (status === "SUBSCRIBED") load();
      });
    const onVis = () => { if (document.visibilityState === "visible") load(); };
    const onOnline = () => load();
    document.addEventListener("visibilitychange", onVis);
    window.addEventListener("online", onOnline);
    return () => { clearTimeout(timerRef.current); supabase.removeChannel(ch); document.removeEventListener("visibilitychange", onVis); window.removeEventListener("online", onOnline); };
  }, [matchId, load, scheduleLoad, demo]);

  // Fallback polling: every 30s only while realtime is down; basketball every 4s
  // (its console tables are not on realtime).
  const isBasketball = !!snap?.basketball;
  const rtUp = rtState === "SUBSCRIBED";
  useEffect(() => {
    if (demo) return undefined;
    const every = isBasketball ? 4000 : rtUp ? 0 : 30000;
    if (!every) return undefined;
    const t = setInterval(load, every);
    return () => clearInterval(t);
  }, [demo, isBasketball, rtUp, load]);

  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 500); return () => clearInterval(t); }, []);

  // Banners (goal 9s; yellow, red and substitution 6s) for events that arrive while
  // the overlay is open. They queue so two quick events both get seen.
  useEffect(() => {
    if (!snap) return;
    const first = seenRef.current === null;
    const { seen, fresh } = freshBanners(snap.events, seenRef.current);
    seenRef.current = seen;
    if (first && DEMO_BANNERS[demo]) {
      const ev = snap.events.find((e) => e.id === DEMO_BANNERS[demo]);
      if (ev) setQueue([{ ...ev, kind: demo, demo: true }]);
      return;
    }
    if (fresh.length) setQueue((q) => [...q, ...fresh].slice(-4));
  }, [snap, demo]);
  const banner = queue[0] || null;
  useEffect(() => {
    if (!banner || banner.demo) return undefined;
    const t = setTimeout(() => setQueue((q) => q.slice(1)), BANNER_MS[banner.kind] || 6000);
    return () => clearTimeout(t);
  }, [banner]);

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
  const card = demo && !DEMO_BANNERS[demo] && !["1", "basketball"].includes(demo) ? demo : o.active_card;
  const opts = castOptions(params, snap);
  const position = opts.layout;
  const bottom = position.startsWith("bottom");
  const sponsor = sponsorCount ? snap.sponsors[sponsorIdx % sponsorCount] : null;
  const orgLogo = snap.settings?.logo_url;
  const reconnecting = !demo && (stale || ["CHANNEL_ERROR", "TIMED_OUT", "CLOSED"].includes(rtState));

  return (
    <div className={`cx-root cx-theme-${opts.theme}${bottom ? " cx-bug-bottom" : ""}`} style={{ "--cx-accent": opts.accent }}>
      {o.scorebug_visible !== false && (opts.template === "basketball" && snap.basketball
        ? <BasketballBug snap={snap} position={position} serverNow={serverNow} />
        : <Scorebug snap={snap} clock={clock} position={position} />)}
      {card && card !== "none" && card !== "goal" && <div className="cx-center"><Panel snap={snap} card={card} sponsorIdx={sponsorIdx} /></div>}
      {banner && <EventBanner ev={banner} snap={snap} key={banner.id} />}
      {sponsor && card !== "sponsor" && <div className="cx-sponsor-chip" key={sponsorIdx}><span>Partner</span><img src={sponsor.logo} alt={sponsor.name} /></div>}
      {orgLogo && <img className={`cx-org ${position.endsWith("right") ? "cx-org-left" : ""}`} src={orgLogo} alt="" />}
      {snap.settings?.show_watermark !== false && <div className="cx-mark">Powered by <b>SKOR</b><span>skor.africa</span></div>}
      {reconnecting && <div className="cx-reconnect" title="Reconnecting"><i />Reconnecting</div>}
    </div>
  );
}
