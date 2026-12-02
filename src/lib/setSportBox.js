// Box score for set and racket sports from the rally log + action log (skor_point_feed).
// Volleyball: rotations, FIVB-style player stats. Tennis: serve / return stats incl. break points.
// Table tennis, badminton, squash: points on serve / receive, winners, errors. Pure functions.

export const sportKind = (sport) => {
  const s = String(sport || "").toLowerCase().trim();
  if (s === "volleyball" || s === "beach volleyball") return "volleyball";
  if (s === "tennis") return "tennis";
  return "racket";
};
const OTHER = { home: "away", away: "home" };
const ERRORS = new Set(["service_error", "attack_error", "net_fault", "ball_handling", "rotation_fault", "other_fault", "double_fault", "unforced_error", "forced_error", "service_fault", "error", "let_conduct"]);
export const RALLY_LABEL = {
  point: "Point", kill: "Kill", ace: "Ace", block: "Block", service_error: "Service error", attack_error: "Attack error", net_fault: "Net fault",
  ball_handling: "Ball handling", rotation_fault: "Rotation fault", other_fault: "Other fault", winner: "Winner", service_ace: "Service ace",
  unforced_error: "Unforced error", service_fault: "Service fault", smash: "Smash", stroke: "Stroke", error: "Error", let_conduct: "Conduct",
  double_fault: "Double fault", forced_error: "Forced error",
};
export const rallyLabel = (t) => RALLY_LABEL[t] || String(t || "").replace(/_/g, " ");
export const pct1 = (n, d) => (d ? Math.round((n / d) * 1000) / 10 : 0);
export const fmtDur = (ms) => { if (!(ms > 0)) return ""; const m = Math.round(ms / 60000); return m >= 60 ? `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, "0")}m` : `${m}'`; };
const unitWord = (kind, label) => (label === "game" ? "Game" : "Set");

function blankVb(p) {
  return { id: p.id, name: p.name || "Player", shirt: p.shirt, team_id: p.team_id, sets: new Set(), starter: false, libero: false,
    kills: 0, attErr: 0, attBlocked: 0, attInPlay: 0, blocks: 0, aces: 0, srvErr: 0, srvAtt: 0, recAtt: 0, recErr: 0, recPerfect: 0, recPositive: 0, digs: 0, sets_ex: 0, assists: 0, faults: 0, points: 0 };
}

/** Replays the logs. Returns sets, current rotation / server, per-player and per-side stats. */
export function buildSetBox(feed) {
  const m = feed?.match || {};
  const kind = sportKind(m.sport || feed?.session?.sport);
  const st = feed?.state || {};
  const sideOf = (teamId) => (teamId === m.home_team_id ? "home" : teamId === m.away_team_id ? "away" : null);
  const players = new Map((feed?.players || []).map((p) => [p.id, p]));
  const rows = new Map();
  const row = (id) => { if (!id) return null; if (!rows.has(id)) rows.set(id, blankVb(players.get(id) || { id })); return rows.get(id); };

  const timeline = [
    ...(feed?.points || []).map((p) => ({ ...p, _k: "point" })),
    ...(feed?.actions || []).map((a) => ({ ...a, _k: "action" })),
  ].sort((a, b) => String(a.at).localeCompare(String(b.at)) || (a._k === "action" ? -1 : 1));

  const rot = { home: [], away: [] }, libero = { home: [], away: [] };
  const setInfo = {};
  const si = (u) => (setInfo[u] = setInfo[u] || { first: null, last: null, timeouts: { home: 0, away: 0 }, subs: { home: 0, away: 0 }, progression: [], h: 0, a: 0 });
  const runs = { home: { n: 0, at: null }, away: { n: 0, at: null } };
  let run = { side: null, n: 0 };
  const side = { home: blankSide(), away: blankSide() };
  let lastUnit = null;

  for (const e of timeline) {
    if (e._k === "action") {
      const s = e.side; const u = e.unit || 1; const info = si(u);
      if (e.kind === "lineup") {
        rot[s] = [...(e.meta?.positions || [])]; libero[s] = [...(e.meta?.libero || [])];
        for (const id of rot[s]) { const r = row(id); r.sets.add(u); if (u === 1) r.starter = true; }
        for (const id of libero[s]) { const r = row(id); r.libero = true; r.sets.add(u); }
      } else if (e.kind === "sub") {
        const i = rot[s].indexOf(e.player2_id); if (i >= 0) rot[s][i] = e.player_id; row(e.player_id).sets.add(u); info.subs[s] += 1;
      } else if (e.kind === "libero") {
        const i = rot[s].indexOf(e.player2_id); if (i >= 0) rot[s][i] = e.player_id; row(e.player_id).sets.add(u);
      } else if (e.kind === "timeout") info.timeouts[s] += 1;
      else if (e.kind === "touch") {
        const r = row(e.player_id); const g = e.meta?.grade;
        if (e.meta?.skill === "reception") { r.recAtt += 1; if (g === "error") r.recErr += 1; if (g === "perfect") r.recPerfect += 1; if (g === "perfect" || g === "positive") r.recPositive += 1; }
        else if (e.meta?.skill === "dig") r.digs += 1;
        else if (e.meta?.skill === "attack") { if (g === "blocked") r.attBlocked += 1; else r.attInPlay += 1; }
        else if (e.meta?.skill === "set") r.sets_ex += 1;
      }
      continue;
    }
    // Rally
    const u = e.unit || 1; const info = si(u);
    if (lastUnit !== null && u !== lastUnit && kind === "volleyball") { /* new set: wait for its lineup; keep last rotation as fallback */ }
    lastUnit = u;
    info.first = info.first || e.at; info.last = e.at;
    const srv = e.server || e.ctx?.server || null;
    const serverPlayer = e.server_player_id || (kind === "volleyball" && srv ? rot[srv][0] : null);
    const w = e.won;
    if (w === "home") info.h += 1; else info.a += 1;
    info.progression.push({ home: info.h, away: info.a, won: w, type: e.type });
    run = run.side === w ? { side: w, n: run.n + 1 } : { side: w, n: 1 };
    if (run.n > runs[w].n) runs[w] = { n: run.n, at: `${info.h}-${info.a}` };

    const S = side[e.by]; const W = side[w];
    W.won += 1;
    if (srv) { side[srv].srvPlayed += 1; if (w === srv) side[srv].srvWon += 1; else side[OTHER[srv]].rcvWon += 1; side[OTHER[srv]].rcvPlayed += 1; }
    if (ERRORS.has(e.type)) { S.errors += 1; W.fromOppErr += 1; } else if (e.type === "point") W.noDetail += 1; else S.winners += 1;
    S.byType[e.type] = (S.byType[e.type] || 0) + 1;

    if (kind === "volleyball") {
      if (serverPlayer) row(serverPlayer).srvAtt += 1;
      if (e.type === "kill" && e.player_id) { const r = row(e.player_id); r.kills += 1; if (e.assist_id) row(e.assist_id).assists += 1; }
      if (e.type === "ace") { const id = serverPlayer || e.player_id; if (id) row(id).aces += 1; }
      if (e.type === "service_error") { const id = serverPlayer || e.player_id; if (id) row(id).srvErr += 1; }
      if (e.type === "block") { const ids = (e.block_ids || []).length ? e.block_ids : e.player_id ? [e.player_id] : []; for (const id of ids) row(id).blocks += 1; S.blockPts += 1; }
      if (e.type === "attack_error" && e.player_id) row(e.player_id).attErr += 1;
      if (["net_fault", "ball_handling", "rotation_fault", "other_fault"].includes(e.type) && e.player_id) row(e.player_id).faults += 1;
      if (e.type === "kill") S.attackPts += 1;
      if (e.type === "ace") S.acePts += 1;
      // Side-out: the team that wins the serve rotates (II -> I). Beach: the two players alternate.
      if (srv && w !== srv) rot[w] = rotate(rot[w]);
    }
    if (kind === "tennis" && srv) {
      const T = side[srv];
      if (e.serve_no === 2) { T.second += 1; if (w === srv) T.secondWon += 1; } else { T.first += 1; if (w === srv) T.firstWon += 1; }
      if (e.type === "ace") T.aces += 1;
      if (e.type === "double_fault") T.dfs += 1;
      if (e.ctx?.break_point) { side[OTHER[srv]].bpChances += 1; T.bpFaced += 1; if (w !== srv) side[OTHER[srv]].bpWon += 1; else T.bpSaved += 1; }
    }
    if (kind === "racket" && srv) { if (["service_ace"].includes(e.type)) side[srv].aces += 1; if (e.type === "service_fault") side[srv].dfs += 1; }
  }

  // Player rows (volleyball)
  const vbRow = (r) => {
    const attAtt = r.kills + r.attErr + r.attBlocked + r.attInPlay;
    return { ...r, setsPlayed: r.sets.size, points: r.kills + r.blocks + r.aces, attAtt, attEff: pct1(r.kills - r.attErr - r.attBlocked, attAtt), attPct: pct1(r.kills, attAtt), recEff: pct1(r.recPositive - r.recErr, r.recAtt), recPos: pct1(r.recPositive, r.recAtt) };
  };
  const teamRows = (s) => [...rows.values()].filter((r) => sideOf(r.team_id) === s).map(vbRow).sort((a, b) => (b.starter - a.starter) || ((a.shirt ?? 999) - (b.shirt ?? 999)));
  const sum = (rs, k) => rs.reduce((n, r) => n + (r[k] || 0), 0);
  const totals = (rs, s) => {
    const o = {}; for (const k of ["kills", "attErr", "attBlocked", "attInPlay", "attAtt", "blocks", "aces", "srvErr", "srvAtt", "recAtt", "recErr", "recPerfect", "recPositive", "digs", "assists", "sets_ex", "faults"]) o[k] = sum(rs, k);
    o.blocks = side[s].blockPts || o.blocks; // team block points count once per rally
    o.points = side[s].attackPts + side[s].blockPts + side[s].acePts;
    o.oppErrors = side[s].fromOppErr; o.noDetail = side[s].noDetail; o.total = side[s].won;
    o.attEff = pct1(o.kills - o.attErr - o.attBlocked, o.attAtt); o.recEff = pct1(o.recPositive - o.recErr, o.recAtt);
    return o;
  };

  const units = (st.units || []).map((x) => ({ n: x.unit_number, label: `${unitWord(kind, st.unit_label)} ${x.unit_number}`, home: x.home_score, away: x.away_score, done: true, tb: x.tiebreak || null, mtb: !!x.match_tiebreak }));
  if (!st.decided && (feed?.points || []).length) {
    const cur = st.current || {};
    units.push({ n: st.unit_number, label: `${unitWord(kind, st.unit_label)} ${st.unit_number}`, home: kind === "tennis" ? cur.games?.home ?? 0 : cur.home ?? 0, away: kind === "tennis" ? cur.games?.away ?? 0 : cur.away ?? 0, done: false });
  }
  for (const x of units) { const i = setInfo[x.n]; x.duration = i?.first && i?.last ? new Date(i.last) - new Date(i.first) : 0; x.timeouts = i?.timeouts || { home: 0, away: 0 }; x.subs = i?.subs || { home: 0, away: 0 }; x.progression = i?.progression || []; }

  const servingSide = st.decided ? null : st.server || null;
  const tennisSide = (s) => {
    const T = side[s];
    return { aces: T.aces, dfs: T.dfs, firstIn: pct1(T.first, T.first + T.second), firstWon: pct1(T.firstWon, T.first), secondWon: pct1(T.secondWon, T.second),
      first: T.first, firstWonN: T.firstWon, second: T.second, secondWonN: T.secondWon, bp: `${T.bpWon}/${T.bpChances}`, bpSaved: `${T.bpSaved}/${T.bpFaced}`,
      srvWon: pct1(T.srvWon, T.srvPlayed), rcvWon: pct1(T.rcvWon, T.rcvPlayed), srvWonN: T.srvWon, srvPlayed: T.srvPlayed, rcvWonN: T.rcvWon, rcvPlayed: T.rcvPlayed,
      winners: T.winners, errors: T.errors, unforced: T.byType.unforced_error || 0, forced: T.byType.forced_error || 0, won: T.won };
  };
  const firstAt = (feed?.points || [])[0]?.at, lastAt = (feed?.points || []).slice(-1)[0]?.at;
  return {
    kind, sets: units, setsWon: st.sets || { home: 0, away: 0 }, decided: !!st.decided, winner: st.winner || null, current: st.current || null,
    server: servingSide, serverPlayer: kind === "volleyball" && servingSide ? rot[servingSide][0] || null : null,
    onCourt: { home: rot.home, away: rot.away }, libero, runs,
    teams: {
      home: { id: m.home_team_id, name: m.home_team_name, rows: teamRows("home"), totals: totals(teamRows("home"), "home"), side: side.home, staff: feed?.session?.info?.home || {} },
      away: { id: m.away_team_id, name: m.away_team_name, rows: teamRows("away"), totals: totals(teamRows("away"), "away"), side: side.away, staff: feed?.session?.info?.away || {} },
    },
    tennis: kind !== "volleyball" ? { home: tennisSide("home"), away: tennisSide("away") } : null,
    duration: firstAt && lastAt ? new Date(lastAt) - new Date(firstAt) : 0,
    totalRallies: (feed?.points || []).length,
  };
}

function blankSide() {
  return { won: 0, errors: 0, winners: 0, fromOppErr: 0, noDetail: 0, byType: {}, srvPlayed: 0, srvWon: 0, rcvPlayed: 0, rcvWon: 0, attackPts: 0, blockPts: 0, acePts: 0,
    first: 0, firstWon: 0, second: 0, secondWon: 0, aces: 0, dfs: 0, bpChances: 0, bpWon: 0, bpFaced: 0, bpSaved: 0 };
}

/** Rotation after the rally (exported for tests): side-out rotates the team that wins the serve. */
export const rotate = (six) => (six.length ? [...six.slice(1), six[0]] : six);
