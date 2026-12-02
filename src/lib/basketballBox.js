// FIBA-style box score from the basketball event log (skor_bbx_feed).
// Pure functions: the stat console and the public box score use the same replay.

export const SHOT_TYPES = new Set(["shot_2", "shot_3", "ft", "two_point_made", "three_point_made", "free_throw_made"]);
const LEGACY = { two_point_made: ["shot_2", true], three_point_made: ["shot_3", true], free_throw_made: ["ft", true] };

/** Normalises a legacy quick-scoring row into the console vocabulary. */
export function normEvent(e) {
  const l = LEGACY[e.type];
  return l ? { ...e, type: l[0], made: l[1] } : e;
}

export const is3x3 = (sport) => /3x3/i.test(String(sport || ""));
export const periodLabel = (p, quarters = 4) => (quarters === 1 ? (p === 1 ? "Game" : p === 2 ? "OT" : `OT${p - 1}`) : p <= quarters ? `Q${p}` : p === quarters + 1 ? "OT" : `OT${p - quarters}`);
/** Shot values: 2PT / 3PT, or 1PT / 2PT in 3x3. */
export const shotValues = (sport) => (is3x3(sport) ? { shot_2: 1, shot_3: 2, ft: 1, label2: "1PT", label3: "2PT", head2: "1 Point", head3: "2 Points" } : { shot_2: 2, shot_3: 3, ft: 1, label2: "2PT", label3: "3PT", head2: "2 Points", head3: "3 Points" });
export const fmtClock = (s) => { const v = Math.max(0, Math.round(Number(s) || 0)); return `${String(Math.floor(v / 60)).padStart(2, "0")}:${String(v % 60).padStart(2, "0")}`; };
export const fmtMinutes = (sec) => { const v = Math.max(0, Math.round(sec || 0)); return `${Math.floor(v / 60)}:${String(v % 60).padStart(2, "0")}`; };
export const pct = (m, a) => (a ? Math.round((m / a) * 1000) / 10 : 0);

/** Court geometry (full court, x along the length 0-100, y across 0-100; 28 m x 15 m). */
export function shotZone(x, y) {
  if (x == null || y == null) return null;
  const mx = (x / 100) * 28, my = (y / 100) * 15;
  const left = mx <= 14;
  const bx = left ? 1.575 : 26.425, by = 7.5;
  const d = Math.hypot(mx - bx, my - by);
  const fromBaseline = left ? mx : 28 - mx;
  const corner3 = (my < 0.9 || my > 14.1) && fromBaseline <= 2.99;
  const three = corner3 || (d > 6.75 && fromBaseline > 2.99);
  const paint = fromBaseline <= 5.8 && my >= 5.05 && my <= 9.95;
  return { three, paint, zone: three ? (corner3 ? "corner_three" : "three") : paint ? "paint" : "mid_range" };
}

function emptyLine(p) {
  return { id: p.id, name: p.name || "Player", shirt: p.shirt, team_id: p.team_id, starter: false, sec: 0, fgm: 0, fga: 0, p2m: 0, p2a: 0, p3m: 0, p3a: 0, ftm: 0, fta: 0, oreb: 0, dreb: 0, reb: 0, ast: 0, tov: 0, stl: 0, blk: 0, pf: 0, fd: 0, pm: 0, pts: 0, eff: 0, played: false };
}

/**
 * Replays the log. `nowClock` = seconds left in `nowPeriod` right now (for live minutes); omit after the game.
 * Returns box score rows, team totals, period scores, 5-minute scoring, game flow and advanced team stats.
 */
export function buildBox(feed, { nowPeriod, nowClock } = {}) {
  const match = feed?.match || {};
  const cfg = feed?.config || {};
  const Q = cfg.quarters || 4, qLen = (cfg.quarter_minutes || 10) * 60, otLen = (cfg.ot_minutes || 5) * 60;
  const len = (p) => (p <= Q ? qLen : otLen);
  const offset = (p) => { let s = 0; for (let i = 1; i < p; i += 1) s += len(i); return s; };
  const elapsed = (p, clock) => offset(p) + len(p) - Math.min(len(p), Math.max(0, clock ?? len(p)));
  const SV = shotValues(match.sport);
  const sideOf = (teamId) => (teamId === match.home_team_id ? "home" : teamId === match.away_team_id ? "away" : null);
  const other = (s) => (s === "home" ? "away" : "home");

  const lines = new Map();
  for (const p of feed?.players || []) lines.set(p.id, emptyLine(p));
  const line = (id, teamId) => { if (!id) return null; if (!lines.has(id)) lines.set(id, emptyLine({ id, team_id: teamId })); return lines.get(id); };

  const team = () => ({ treb_off: 0, treb_def: 0, tto: 0, fouls: {}, timeouts: 0, paint: { pts: 0, m: 0, a: 0 }, second: 0, fast: 0, fastFromTo: 0, fromTo: 0, bench: 0, coachFouls: 0 });
  const T = { home: team(), away: team() };
  const on = { home: new Set(), away: new Set() };
  const score = { home: 0, away: 0 };
  const periods = {};
  const timeline = []; // {t, home, away}
  let lastT = 0, maxPeriod = 1;
  const flags = { home: { second: false, fromTo: false }, away: { second: false, fromTo: false } };
  const gain = (s, fromTo) => { flags[s] = { second: false, fromTo: !!fromTo }; flags[other(s)] = { second: false, fromTo: false }; };

  const events = (feed?.events || []).map(normEvent).slice().sort((a, b) => (a.seq ?? 0) - (b.seq ?? 0) || String(a.at).localeCompare(String(b.at)));
  for (const e of events) {
    const s = sideOf(e.team_id); if (!s) continue;
    const p = e.period || 1; maxPeriod = Math.max(maxPeriod, p);
    const t = elapsed(p, e.clock);
    if (t > lastT) { const dt = t - lastT; for (const side of ["home", "away"]) for (const id of on[side]) { const l = line(id); l.sec += dt; l.played = true; } lastT = t; }
    const pl = line(e.player_id, e.team_id);
    switch (e.type) {
      case "lineup": {
        on[s] = new Set(e.meta?.on || []);
        for (const id of on[s]) { const l = line(id, e.team_id); l.played = true; if (e.meta?.starting) l.starter = true; }
        break;
      }
      case "sub": { if (e.out_id) on[s].delete(e.out_id); if (e.in_id) { on[s].add(e.in_id); line(e.in_id, e.team_id).played = true; } break; }
      case "shot_2": case "shot_3": case "ft": {
        if (!pl) break;
        const v = SV[e.type] || 1;
        if (e.type === "ft") { pl.fta += 1; if (e.made) pl.ftm += 1; }
        else {
          pl.fga += 1; if (e.made) pl.fgm += 1;
          if (e.type === "shot_2") { pl.p2a += 1; if (e.made) pl.p2m += 1; } else { pl.p3a += 1; if (e.made) pl.p3m += 1; }
          const inPaint = (e.tags || []).includes("paint") || e.zone === "paint" || (e.x != null && shotZone(e.x, e.y)?.paint);
          if (e.type === "shot_2" && inPaint) { T[s].paint.a += 1; if (e.made) { T[s].paint.m += 1; T[s].paint.pts += v; } }
        }
        if (e.made) {
          pl.pts += v; score[s] += v;
          periods[p] = periods[p] || { home: 0, away: 0 }; periods[p][s] += v;
          if ((e.tags || []).includes("second_chance") || flags[s].second) T[s].second += v;
          const fromTo = (e.tags || []).includes("from_turnover") || flags[s].fromTo;
          if (fromTo) T[s].fromTo += v;
          if (e.type !== "ft" && (e.tags || []).includes("fast_break")) { T[s].fast += v; if (fromTo) T[s].fastFromTo += v; }
          if (!pl.starter) T[s].bench += v;
          for (const id of on[s]) line(id).pm += v;
          for (const id of on[other(s)]) line(id).pm -= v;
          if (e.assist_id) line(e.assist_id, e.team_id).ast += 1;
          timeline.push({ t, home: score.home, away: score.away, side: s, pts: v });
          if (e.type !== "ft" && !(e.tags || []).includes("and_one")) gain(other(s), false);
        }
        break;
      }
      case "reb_off": if (pl) pl.oreb += 1; else T[s].treb_off += 1; flags[s].second = true; break;
      case "reb_def": if (pl) pl.dreb += 1; else T[s].treb_def += 1; gain(s, false); break;
      case "steal": if (pl) pl.stl += 1; if (e.opp_id) line(e.opp_id, s === "home" ? match.away_team_id : match.home_team_id).tov += 1; else T[other(s)].tto += 1; gain(s, true); break;
      case "turnover": if (pl) pl.tov += 1; else T[s].tto += 1; gain(other(s), true); break;
      case "block": if (pl) pl.blk += 1; break;
      case "foul": {
        const bench = !pl || ["technical_bench", "technical_coach"].includes(e.foul_type);
        if (e.opp_id) line(e.opp_id, s === "home" ? match.away_team_id : match.home_team_id).fd += 1;
        // Coach / bench technicals go on the Team/Coach line and are not team fouls (FIBA).
        if (bench) T[s].coachFouls += 1;
        else { pl.pf += 1; const fp = Math.min(p, Q); T[s].fouls[fp] = (T[s].fouls[fp] || 0) + 1; }
        break;
      }
      case "timeout": T[s].timeouts += 1; break;
      default: break;
    }
  }

  // Time on court up to now (live) or to the last recorded moment.
  const endT = nowPeriod ? elapsed(nowPeriod, nowClock) : lastT;
  if (endT > lastT) { const dt = endT - lastT; for (const side of ["home", "away"]) for (const id of on[side]) lines.get(id) && (lines.get(id).sec += dt); }
  const gameEnd = Math.max(endT, lastT);

  // Rows per team
  const rowsFor = (teamId) => [...lines.values()].filter((l) => l.team_id === teamId).map((l) => {
    const reb = l.oreb + l.dreb;
    return { ...l, reb, eff: l.pts + reb + l.ast + l.stl + l.blk - (l.fga - l.fgm) - (l.fta - l.ftm) - l.tov, dnp: !l.played && !l.sec && !l.pts };
  }).sort((a, b) => (b.starter - a.starter) || ((a.shirt ?? 999) - (b.shirt ?? 999)));
  const sum = (rows, k) => rows.reduce((n, r) => n + (r[k] || 0), 0);
  const totals = (rows, s) => {
    const o = {}; for (const k of ["fgm", "fga", "p2m", "p2a", "p3m", "p3a", "ftm", "fta", "oreb", "dreb", "ast", "tov", "stl", "blk", "pf", "fd", "pts", "eff"]) o[k] = sum(rows, k);
    o.oreb += T[s].treb_off; o.dreb += T[s].treb_def; o.reb = o.oreb + o.dreb; o.tov += T[s].tto; o.team_reb = T[s].treb_off + T[s].treb_def; o.team_tov = T[s].tto;
    o.sec = sum(rows, "sec");
    o.coach_pf = T[s].coachFouls;
    o.possessions = Math.max(0, o.fga - o.oreb + o.tov + 0.44 * o.fta);
    o.ppp = o.possessions ? Math.round((o.pts / o.possessions) * 100) / 100 : 0;
    return o;
  };
  const home = rowsFor(match.home_team_id), away = rowsFor(match.away_team_id);
  const caps = { home: feed?.info?.home?.captain_id, away: feed?.info?.away?.captain_id };
  for (const r of home) r.captain = r.id === caps.home;
  for (const r of away) r.captain = r.id === caps.away;

  // Game flow from the score timeline
  const flow = { biggestLead: { home: { n: 0, at: null }, away: { n: 0, at: null } }, biggestRun: { home: { n: 0, at: null }, away: { n: 0, at: null } }, leadChanges: 0, timesTied: 0, timeWithLead: { home: 0, away: 0 } };
  let leader = null, run = { side: null, n: 0 }, prevT = 0, curLead = null;
  for (const pt of timeline) {
    if (curLead) flow.timeWithLead[curLead] += Math.max(0, pt.t - prevT);
    prevT = Math.max(prevT, pt.t);
    const diff = pt.home - pt.away;
    const now = diff > 0 ? "home" : diff < 0 ? "away" : null;
    if (now && leader && now !== leader) flow.leadChanges += 1;
    if (!now && curLead) flow.timesTied += 1;
    if (now) leader = now;
    curLead = now;
    if (now && Math.abs(diff) > flow.biggestLead[now].n) flow.biggestLead[now] = { n: Math.abs(diff), at: `${pt.home}-${pt.away}` };
    run = run.side === pt.side ? { side: pt.side, n: run.n + pt.pts } : { side: pt.side, n: pt.pts };
    if (run.n > flow.biggestRun[pt.side].n) flow.biggestRun[pt.side] = { n: run.n, at: `${pt.home}-${pt.away}` };
  }
  if (curLead) flow.timeWithLead[curLead] += Math.max(0, gameEnd - prevT);

  // Score by 5-minute intervals (cumulative), and per period
  const marks = [];
  for (let p = 1; p <= maxPeriod; p += 1) {
    const o = offset(p);
    for (let m = 300; m < len(p); m += 300) marks.push({ period: p, t: o + m, label: `${periodLabel(p, Q)} ${m / 60}'` });
    marks.push({ period: p, t: o + len(p), label: `${periodLabel(p, Q)} end` });
  }
  const at = (t) => { let h = 0, a = 0; for (const pt of timeline) { if (pt.t <= t) { h = pt.home; a = pt.away; } } return { home: h, away: a }; };
  const intervals = marks.filter((mk) => mk.t <= gameEnd + 0.5 || mk.period < maxPeriod).map((mk) => ({ ...mk, ...at(mk.t) }));
  const periodRows = Array.from({ length: maxPeriod }, (_, i) => ({ period: i + 1, label: periodLabel(i + 1, Q), home: periods[i + 1]?.home || 0, away: periods[i + 1]?.away || 0 }));

  const curP = nowPeriod || maxPeriod;
  const foulP = Math.min(curP, Q);
  const bonusAt = cfg.fouls_to_bonus || 5;
  const teamFouls = { home: T.home.fouls[foulP] || 0, away: T.away.fouls[foulP] || 0 };

  return {
    score, periods: periodRows, intervals, flow,
    teams: {
      home: { id: match.home_team_id, name: match.home_team_name, rows: home, totals: { ...totals(home, "home"), pm: score.home - score.away }, adv: T.home, staff: feed?.info?.home || {} },
      away: { id: match.away_team_id, name: match.away_team_name, rows: away, totals: { ...totals(away, "away"), pm: score.away - score.home }, adv: T.away, staff: feed?.info?.away || {} },
    },
    onCourt: { home: [...on.home], away: [...on.away] },
    teamFouls, penalty: { home: teamFouls.home >= bonusAt - 1, away: teamFouls.away >= bonusAt - 1 },
    periodLength: len, quarters: Q, elapsed: gameEnd, x3: is3x3(match.sport), shot: SV,
  };
}

/** Rows for skor_bbx_save_minutes. */
export function minutesRows(box) {
  return [...box.teams.home.rows, ...box.teams.away.rows].filter((r) => r.played || r.sec).map((r) => ({ player_id: r.id, seconds: Math.round(r.sec), plus_minus: r.pm }));
}
