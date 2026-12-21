import React, { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { ArrowRight, CircleDot, Flame, Radio, Timer, Trophy } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { matchIsFinished } from "@/lib/homepagePresentation";

// Live pieces for the homepage: score ticker, featured match with a ticking clock, "Just in" goals and players in
// form. Everything is text and CSS (no extra images), refreshes quietly, and hides when there is nothing real.

const short = (s = "", n = 16) => (String(s).length > n ? `${String(s).slice(0, n - 1).trim()}…` : String(s));
const isLive = (m) => String(m?.status || "").toLowerCase() === "live";
const matchUrl = (m) => `/matches/${encodeURIComponent(m.slug || m.match_id || m.id)}`;
const kickoff = (m) => {
  if (!m?.match_date) return null;
  const t = new Date(`${String(m.match_date).slice(0, 10)}T${String(m.match_time || "12:00").slice(0, 5)}:00+01:00`); // WAT
  return Number.isNaN(t.getTime()) ? null : t;
};
const ago = (at) => {
  const s = Math.max(0, (Date.now() - new Date(at).getTime()) / 1000);
  if (s < 60) return "just now"; if (s < 3600) return `${Math.floor(s / 60)}m ago`; if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  return `${Math.floor(s / 86400)}d ago`;
};

function useNow(ms = 1000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), ms); return () => clearInterval(t); }, [ms]);
  return now;
}

export const LIVE_HOME_CSS = `
.lh-ticker{position:relative;border-bottom:1px solid var(--line);background:linear-gradient(90deg,rgba(255,77,77,.06),transparent 30%);overflow:hidden}
.lh-ticker-in{display:flex;width:max-content;animation:lhScroll var(--lh-dur,60s) linear infinite}
.lh-ticker:hover .lh-ticker-in{animation-play-state:paused}
.lh-tick{display:inline-flex;align-items:center;gap:10px;padding:12px 22px;border-right:1px solid var(--line);font-size:13px;font-weight:700;white-space:nowrap;color:rgba(255,255,255,.85)}
.lh-tick b{font-family:"Bebas Neue",Impact,sans-serif;font-weight:400;font-size:20px;line-height:1;color:#fff;font-variant-numeric:tabular-nums}
.lh-tag{font-size:10px;font-weight:900;letter-spacing:.12em;padding:3px 7px;border-radius:6px;background:rgba(255,255,255,.08);color:rgba(255,255,255,.6)}
.lh-tag.live{background:rgba(255,77,77,.16);color:#ff7a7a}.lh-tag.ft{background:rgba(191,254,0,.12);color:var(--ac)}
.lh-label{position:absolute;left:0;top:0;bottom:0;z-index:2;display:flex;align-items:center;gap:6px;padding:0 18px 0 max(16px,calc((100vw - 1200px)/2));background:var(--bg);box-shadow:24px 0 24px -4px var(--bg);font-size:11px;font-weight:900;letter-spacing:.18em;color:var(--ac)}
@keyframes lhScroll{to{transform:translateX(-50%)}}
.lh-dot{width:7px;height:7px;border-radius:50%;background:#ff4d4d;box-shadow:0 0 0 0 rgba(255,77,77,.6);animation:lhPing 1.6s infinite}
@keyframes lhPing{70%{box-shadow:0 0 0 8px rgba(255,77,77,0)}100%{box-shadow:0 0 0 0 rgba(255,77,77,0)}}

.lh-feature{position:relative;border-radius:26px;padding:22px;background:linear-gradient(160deg,rgba(255,255,255,.07),rgba(255,255,255,.02));border:1px solid rgba(255,255,255,.12);box-shadow:0 30px 80px -30px rgba(0,0,0,.8),inset 0 1px 0 rgba(255,255,255,.08);backdrop-filter:blur(14px);width:min(100%,380px);overflow:hidden}
.lh-feature:before{content:"";position:absolute;inset:-1px;border-radius:inherit;padding:1px;background:linear-gradient(140deg,rgba(191,254,0,.55),transparent 40%,transparent 60%,rgba(255,77,77,.35));-webkit-mask:linear-gradient(#000 0 0) content-box,linear-gradient(#000 0 0);-webkit-mask-composite:xor;mask-composite:exclude;pointer-events:none}
.lh-f-top{display:flex;justify-content:space-between;align-items:center;gap:10px;font-size:11px;font-weight:800;letter-spacing:.12em;text-transform:uppercase;color:rgba(255,255,255,.55)}
.lh-f-teams{display:grid;grid-template-columns:1fr auto 1fr;align-items:center;gap:12px;margin:22px 0 18px;text-align:center}
.lh-f-crest{width:54px;height:54px;margin:0 auto 10px;border-radius:16px;display:grid;place-items:center;font-family:"Bebas Neue",Impact,sans-serif;font-size:24px;background:linear-gradient(135deg,#1B242B,#0E1418);border:1px solid rgba(255,255,255,.1)}
.lh-f-name{font-size:13px;font-weight:800;line-height:1.25}
.lh-f-score{font-family:"Bebas Neue",Impact,sans-serif;font-size:56px;line-height:.9;letter-spacing:.02em;font-variant-numeric:tabular-nums}
.lh-f-count{display:flex;gap:6px;justify-content:center}.lh-f-count span{min-width:46px;padding:8px 4px;border-radius:12px;background:rgba(0,0,0,.35);border:1px solid rgba(255,255,255,.08)}
.lh-f-count b{display:block;font-family:"Bebas Neue",Impact,sans-serif;font-weight:400;font-size:26px;line-height:1;font-variant-numeric:tabular-nums}.lh-f-count i{display:block;font-style:normal;font-size:9px;font-weight:800;letter-spacing:.14em;color:rgba(255,255,255,.45);margin-top:3px}
.lh-f-cta{display:flex;align-items:center;justify-content:center;gap:8px;min-height:46px;border-radius:14px;background:var(--ac);color:#07100A!important;font-size:14px;font-weight:900}
.lh-f-cta.live{background:#ff4d4d;color:#fff!important}

.lh-grid{display:grid;grid-template-columns:minmax(0,1.25fr) minmax(0,1fr);gap:24px}
.lh-card{border:1px solid var(--line);border-radius:22px;background:var(--panel);overflow:hidden}
.lh-card-h{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:18px 20px;border-bottom:1px solid var(--line)}
.lh-card-h h3{margin:0;display:flex;align-items:center;gap:8px;font-size:15px;font-weight:900;letter-spacing:.02em}
.lh-goal{display:grid;grid-template-columns:44px minmax(0,1fr) auto;gap:14px;align-items:center;padding:14px 20px;border-bottom:1px solid var(--line);transition:background .15s}
.lh-goal:last-child{border-bottom:0}.lh-goal:hover{background:rgba(255,255,255,.03)}
.lh-goal-min{display:grid;place-items:center;height:44px;border-radius:14px;background:rgba(191,254,0,.1);color:var(--ac);font-family:"Bebas Neue",Impact,sans-serif;font-size:20px}
.lh-goal p{margin:0}.lh-goal .who{font-size:15px;font-weight:800;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.lh-goal .ctx{margin-top:3px;font-size:12px;color:rgba(255,255,255,.5);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.lh-goal .when{font-size:11px;color:rgba(255,255,255,.4);text-align:right;white-space:nowrap}
.lh-new{animation:lhIn .6s cubic-bezier(.2,.9,.3,1) both}@keyframes lhIn{from{opacity:0;transform:translateY(-6px);background:rgba(191,254,0,.08)}}
.lh-player{display:flex;align-items:center;gap:14px;padding:12px 20px;border-bottom:1px solid var(--line)}.lh-player:last-child{border-bottom:0}
.lh-rank{width:22px;font-family:"Bebas Neue",Impact,sans-serif;font-size:20px;color:rgba(255,255,255,.35)}
.lh-ava{width:42px;height:42px;border-radius:50%;display:grid;place-items:center;overflow:hidden;background:linear-gradient(135deg,#1B242B,#0E1418);border:1px solid rgba(255,255,255,.1);font-size:13px;font-weight:900;flex-shrink:0}
.lh-ava img{width:100%;height:100%;object-fit:cover}
.lh-player .nm{flex:1;min-width:0}.lh-player .nm b{display:block;font-size:14px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.lh-player .nm span{font-size:12px;color:rgba(255,255,255,.45)}
.lh-goals{font-family:"Bebas Neue",Impact,sans-serif;font-size:26px;color:var(--ac);line-height:1}.lh-goals small{font-family:inherit;font-size:12px;color:rgba(255,255,255,.4);margin-left:3px}
.lh-fresh{display:inline-flex;align-items:center;gap:6px;font-size:11px;font-weight:700;color:rgba(255,255,255,.45)}
@media(max-width:1024px){.lh-grid{grid-template-columns:1fr}}
@media(max-width:760px){.lh-feature{width:100%;margin-top:28px}.lh-label{padding-left:12px}.lh-tick{padding:11px 16px}}
@media(prefers-reduced-motion:reduce){.lh-ticker-in{animation:none}.lh-ticker{overflow-x:auto}}
`;

/** Scrolling strip of live scores, latest results and next kick-offs. */
export function LiveTicker({ live = [], completed = [], upcoming = [] }) {
  const items = useMemo(() => [...live, ...completed.slice(0, 6), ...upcoming.slice(0, 6)].slice(0, 14), [live, completed, upcoming]);
  if (items.length < 3) return null;
  const row = items.map((m) => {
    const l = isLive(m), done = matchIsFinished(m);
    return (
      <Link key={m.id} to={matchUrl(m)} className="lh-tick">
        <span className={`lh-tag ${l ? "live" : done ? "ft" : ""}`}>{l ? `${m.match_minute ? `${m.match_minute}'` : "LIVE"}` : done ? "FT" : String(m.match_time || "").slice(0, 5) || "SOON"}</span>
        {short(m.home_team_name)} {l || done ? <b>{m.home_score ?? 0}-{m.away_score ?? 0}</b> : <span style={{ opacity: 0.4 }}>v</span>} {short(m.away_team_name)}
      </Link>
    );
  });
  return (
    <div className="lh-ticker" aria-label="Latest scores" style={{ "--lh-dur": `${Math.max(30, items.length * 6)}s` }}>
      <span className="lh-label">{live.length ? <><i className="lh-dot" />LIVE</> : <><Radio size={13} />SCORES</>}</span>
      <div className="lh-ticker-in">{row}<span aria-hidden="true" style={{ display: "contents" }}>{row}</span></div>
    </div>
  );
}

const initials = (n = "") => String(n).split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join("").toUpperCase() || "?";

/** Hero card: a live match, else the next kick-off with a ticking countdown, else the latest result. */
export function FeaturedMatch({ live = [], upcoming = [], completed = [] }) {
  const now = useNow(1000);
  const next = useMemo(() => upcoming.map((m) => [m, kickoff(m)]).filter(([, t]) => t && t.getTime() > Date.now() - 3 * 3600e3).sort((a, b) => a[1] - b[1])[0], [upcoming]);
  const m = live[0] || next?.[0] || completed[0];
  if (!m) return null;
  const l = isLive(m), done = !l && matchIsFinished(m);
  const left = next && m === next[0] ? Math.max(0, next[1].getTime() - now) : 0;
  const parts = [[Math.floor(left / 864e5), "DAYS"], [Math.floor(left / 36e5) % 24, "HRS"], [Math.floor(left / 6e4) % 60, "MIN"], [Math.floor(left / 1e3) % 60, "SEC"]];
  return (
    <Link to={matchUrl(m)} className="lh-feature" aria-label={`${m.home_team_name} v ${m.away_team_name}`}>
      <div className="lh-f-top">
        <span>{short(m.tournament_name || m.competition_name || (l ? "Live now" : done ? "Latest result" : "Next up"), 30)}</span>
        {l ? <span style={{ color: "#ff7a7a", display: "inline-flex", alignItems: "center", gap: 6 }}><i className="lh-dot" />LIVE{m.match_minute ? ` ${m.match_minute}'` : ""}</span>
          : done ? <span style={{ color: "var(--ac)" }}>FULL TIME</span> : <span>KICK-OFF {String(m.match_time || "").slice(0, 5)}</span>}
      </div>
      <div className="lh-f-teams">
        <div><div className="lh-f-crest">{initials(m.home_team_name)}</div><p className="lh-f-name">{short(m.home_team_name, 22)}</p></div>
        {l || done ? <div className="lh-f-score">{m.home_score ?? 0}<span style={{ opacity: 0.35, margin: "0 6px" }}>:</span>{m.away_score ?? 0}</div> : <div className="lh-f-score" style={{ fontSize: 30, opacity: 0.5 }}>VS</div>}
        <div><div className="lh-f-crest">{initials(m.away_team_name)}</div><p className="lh-f-name">{short(m.away_team_name, 22)}</p></div>
      </div>
      {!l && !done && left > 0 && <div className="lh-f-count" aria-label="Time to kick-off">{(parts[0][0] > 0 ? parts : parts.slice(1)).map(([v, k]) => <span key={k}><b>{String(v).padStart(2, "0")}</b><i>{k}</i></span>)}</div>}
      <span className={`lh-f-cta ${l ? "live" : ""}`} style={{ marginTop: 18 }}>{l ? <><CircleDot size={16} />Follow live</> : done ? <>Match report <ArrowRight size={16} /></> : <><Timer size={16} />Match preview</>}</span>
    </Link>
  );
}

/** Latest goals across public competitions, newest first; new ones slide in. */
export function JustInGoals({ hide = () => false }) {
  const { data = [], dataUpdatedAt } = useQuery({
    queryKey: ["public-latest-goals"],
    queryFn: async () => { const { data: d, error } = await supabase.rpc("get_public_latest_goals", { p_limit: 8 }); if (error) throw error; return d || []; },
    staleTime: 20_000, refetchInterval: 30_000, refetchIntervalInBackground: false, retry: 1,
  });
  const [seen] = useState(() => new Set());
  useNow(30_000);
  const goals = data.filter((g) => !hide(g)).slice(0, 6);
  if (!goals.length) return null;
  return (
    <div className="lh-card">
      <div className="lh-card-h"><h3><Flame size={16} color="#ff7a7a" />Just in: goals</h3><span className="lh-fresh"><i className="lh-dot" style={{ width: 6, height: 6 }} />Updated {ago(dataUpdatedAt || Date.now())}</span></div>
      {goals.map((g) => {
        const fresh = seen.size > 0 && !seen.has(g.id); seen.add(g.id);
        return (
          <Link key={g.id} to={matchUrl(g)} className={`lh-goal ${fresh ? "lh-new" : ""}`}>
            <span className="lh-goal-min">{g.minute != null ? `${g.minute}'` : "⚽"}</span>
            <span style={{ minWidth: 0 }}>
              <p className="who">{g.player || "Goal"}{g.type === "own_goal" ? " (OG)" : g.type === "penalty_goal" ? " (pen)" : ""}{g.team ? <span style={{ fontWeight: 600, color: "rgba(255,255,255,.5)" }}> · {short(g.team, 22)}</span> : null}</p>
              <p className="ctx">{short(g.home, 20)} {g.home_score ?? 0}-{g.away_score ?? 0} {short(g.away, 20)}{g.competition ? ` · ${short(g.competition, 28)}` : ""}</p>
            </span>
            <span className="when">{ago(g.at)}</span>
          </Link>
        );
      })}
    </div>
  );
}

/** Top scorers right now (from the homepage snapshot). */
export function InFormPlayers({ players = [] }) {
  const list = players.filter((p) => Number(p.career_goals) > 0).slice(0, 6);
  if (list.length < 3) return null;
  return (
    <div className="lh-card">
      <div className="lh-card-h"><h3><Trophy size={16} color="#BFFE00" />Players in form</h3><Link to="/players" className="lh-fresh" style={{ color: "rgba(255,255,255,.6)" }}>All players <ArrowRight size={13} /></Link></div>
      {list.map((p, i) => (
        <Link key={p.id} to={`/player?id=${encodeURIComponent(p.id)}`} className="lh-player">
          <span className="lh-rank">{i + 1}</span>
          <span className="lh-ava">{p.photo_url ? <img src={p.photo_url} alt="" loading="lazy" width="42" height="42" onError={(e) => { e.currentTarget.remove(); }} /> : initials(p.full_name)}</span>
          <span className="nm"><b>{p.full_name}</b><span>{p.primary_position || "Player"} · {p.career_appearances || 0} apps</span></span>
          <span className="lh-goals">{p.career_goals}<small>G</small></span>
        </Link>
      ))}
    </div>
  );
}
