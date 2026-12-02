// Sample competitions for the public demo centre (/demo). Fictional teams and players, generated with a fixed seed so
// every visitor sees the same games. The feeds have the same shape as the live RPC feeds, so the demo pages render
// with the real box-score components (FibaBoxScore, SetSportBoxScore, TieBox) and the athletics ranking rules.

function rng(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const pick = (r, arr, w) => {
  if (!w) return arr[Math.floor(r() * arr.length)];
  const total = w.reduce((a, b) => a + b, 0); let x = r() * total;
  for (let i = 0; i < arr.length; i += 1) { x -= w[i]; if (x <= 0) return arr[i]; }
  return arr[arr.length - 1];
};
const stamp = (base, sec) => new Date(Date.parse(base) + sec * 1000).toISOString();
const roster = (teamId, names, start = 4) => names.map((n, i) => ({ id: `${teamId}-p${i + 1}`, name: n, shirt: start + i * 3 - (i > 3 ? 1 : 0), team_id: teamId }));

export const DEMO_COMPETITION = "SKOR Demo Championship";

/* ---------------- Basketball (FIBA) ---------------- */
export function demoBasketball() {
  const r = rng(2026);
  const H = "demo-bb-lions", A = "demo-bb-comets";
  const home = roster(H, ["Tunde Adeyemi", "Kwame Mensah", "Ibrahim Sule", "Chidi Okafor", "Femi Bakare", "Yaw Boateng", "Segun Alabi", "Musa Danjuma", "Emeka Nwosu", "Kofi Asante"]);
  const away = roster(A, ["Daniel Osei", "Samuel Eze", "Ahmed Bello", "Kelechi Uba", "Joseph Mba", "Peter Owusu", "Victor Ade", "Hassan Yusuf", "Bayo Ojo", "Paul Agyei"]);
  const shooters = { [H]: home.map((p) => p.id), [A]: away.map((p) => p.id) };
  const usage = [17, 15, 14, 12, 11, 9, 8, 6, 4, 3];
  const onCourt = { [H]: home.slice(0, 5).map((p) => p.id), [A]: away.slice(0, 5).map((p) => p.id) };
  const events = []; let seq = 0;
  const push = (e) => events.push({ seq: ++seq, at: stamp("2026-11-07T16:00:00Z", seq * 9), ...e });
  const other = (t) => (t === H ? A : H);
  for (let q = 1; q <= 4; q += 1) {
    for (const t of [H, A]) push({ period: q, clock: 600, type: "lineup", team_id: t, meta: { on: [...onCourt[t]], starting: q === 1 } });
    let clock = 600, team = q % 2 ? H : A, nextSub = 600 - 150;
    while (clock > 8) {
      clock -= 9 + Math.floor(r() * 12);
      if (clock < nextSub) {
        for (const t of [H, A]) {
          const ids = shooters[t]; const out = pick(r, onCourt[t], onCourt[t].map((id) => 10 + 30 - usage[ids.indexOf(id)] + (ids.indexOf(id) < 2 ? 8 : 0)));
          const bench = ids.filter((id) => !onCourt[t].includes(id)); const inn = pick(r, bench, bench.map((id) => usage[ids.indexOf(id)] + 2));
          onCourt[t] = onCourt[t].map((id) => (id === out ? inn : id));
          push({ period: q, clock, type: "sub", team_id: t, out_id: out, in_id: inn });
        }
        nextSub -= 90 + Math.floor(r() * 50);
      }
      const on = onCourt[team]; const shooter = pick(r, on, on.map((id) => usage[shooters[team].indexOf(id)] + 1));
      const roll = r();
      if (roll < 0.12) {
        const thief = r() < 0.55 ? pick(r, onCourt[other(team)]) : null;
        if (thief) push({ period: q, clock, type: "steal", team_id: other(team), player_id: thief, opp_id: shooter });
        else push({ period: q, clock, type: "turnover", team_id: team, player_id: shooter });
        team = other(team); continue;
      }
      if (roll < 0.2) {
        const fouler = pick(r, onCourt[other(team)]);
        push({ period: q, clock, type: "foul", team_id: other(team), player_id: fouler, opp_id: shooter, foul_type: "personal" });
        for (let i = 0; i < 2; i += 1) push({ period: q, clock, type: "ft", team_id: team, player_id: shooter, made: r() < 0.74 });
        team = other(team); continue;
      }
      const three = r() < 0.36; const made = r() < (three ? 0.36 : 0.52);
      const tags = !three && r() < 0.45 ? ["paint"] : []; if (made && r() < 0.12) tags.push("fast_break");
      const mates = on.filter((id) => id !== shooter);
      if (!made && !three && r() < 0.15) push({ period: q, clock, type: "block", team_id: other(team), player_id: pick(r, onCourt[other(team)]) });
      push({ period: q, clock, type: three ? "shot_3" : "shot_2", team_id: team, player_id: shooter, made, tags, assist_id: made && r() < 0.6 ? pick(r, mates) : null });
      if (made) { team = other(team); continue; }
      if (r() < 0.28) { push({ period: q, clock, type: "reb_off", team_id: team, player_id: pick(r, on) }); continue; }
      push({ period: q, clock, type: "reb_def", team_id: other(team), player_id: pick(r, onCourt[other(team)]) });
      team = other(team);
    }
    if (q === 2) push({ period: q, clock: 95, type: "timeout", team_id: A });
    if (q === 4) push({ period: q, clock: 60, type: "timeout", team_id: H });
  }
  return {
    match: { id: "demo-basketball", sport: "basketball", status: "completed", home_team_id: H, away_team_id: A, home_team_name: "Lagos Lions", away_team_name: "Accra Comets", match_date: "2026-11-07", venue: "SKOR Demo Arena" },
    config: { quarters: 4, quarter_minutes: 10, ot_minutes: 5, fouls_to_bonus: 5 },
    clock: { period: 4, seconds: 0, running: false },
    players: [...home, ...away],
    events,
    info: { home: { coach: "Ade Coker", assistants: "B. Lawal" }, away: { coach: "Kojo Antwi", assistants: "E. Darko" } },
  };
}

/* ---------------- Set sports: volleyball and tennis ---------------- */
function setSportFeed({ id, sport, homeName, awayName, H, A, home, away, points, actions, units, sets, info }) {
  const winner = sets.home > sets.away ? "home" : "away";
  return {
    match: { id, sport, status: "completed", home_team_id: H, away_team_id: A, home_team_name: homeName, away_team_name: awayName, home_score: sets.home, away_score: sets.away, match_date: "2026-11-08", venue: "SKOR Demo Arena" },
    session: { sport, info: info || {} },
    state: { units, sets, decided: true, winner, unit_label: "set" },
    players: [...home, ...away], points, actions,
  };
}

export function demoVolleyball() {
  const r = rng(77);
  const H = "demo-vb-stars", A = "demo-vb-sharks";
  const home = roster(H, ["Grace Okon", "Ama Owusu", "Zainab Bello", "Ngozi Eze", "Esi Mensah", "Halima Musa", "Bisi Ajayi", "Afia Kyei", "Joy Udo", "Ruth Danso"], 1);
  const away = roster(A, ["Nana Asare", "Kemi Lawal", "Aisha Garba", "Efua Boateng", "Chioma Obi", "Adwoa Ofori", "Funke Ade", "Akosua Frimpong", "Uche Nnaji", "Mary Addo"], 2);
  const P = { home, away };
  const points = [], actions = [], units = [];
  const sets = { home: 0, away: 0 };
  let t = 0, server = "home", set = 1;
  const edge = [0.53, 0.44, 0.56, 0.45, 0.55];
  while (sets.home < 3 && sets.away < 3) {
    const target = set === 5 ? 15 : 25;
    for (const s of ["home", "away"]) actions.push({ kind: "lineup", side: s, unit: set, at: stamp("2026-11-08T15:00:00Z", t++), meta: { positions: P[s].slice(0, 6).map((p) => p.id), libero: [P[s][6].id] } });
    let h = 0, a = 0;
    while (!((h >= target || a >= target) && Math.abs(h - a) >= 2)) {
      t += 20 + Math.floor(r() * 25);
      const won = r() < edge[set - 1] ? "home" : "away"; const lost = won === "home" ? "away" : "home";
      let type = pick(r, ["kill", "ace", "block", "attack_error", "service_error", "net_fault"], [55, 6, 12, 13, 10, 4]);
      if (type === "ace" && won !== server) type = "kill";
      if (type === "service_error" && lost !== server) type = "attack_error";
      const err = ["attack_error", "service_error", "net_fault"].includes(type);
      const by = err ? lost : won;
      const hitters = P[by].slice(0, 6).map((p) => p.id);
      const player = type === "ace" || type === "service_error" ? null : pick(r, hitters, [3, 5, 4, 2, 5, 1]);
      if (r() < 0.45) actions.push({ kind: "touch", side: won, unit: set, at: stamp("2026-11-08T15:00:00Z", t - 3), player_id: pick(r, P[won].slice(0, 7)).id, meta: { skill: pick(r, ["reception", "dig"], [3, 2]), grade: pick(r, ["perfect", "positive", "negative"], [3, 4, 2]) } });
      points.push({ unit: set, at: stamp("2026-11-08T15:00:00Z", t), won, by, type, server, player_id: player, assist_id: type === "kill" ? P[by][3].id : null, block_ids: type === "block" ? [player] : [] });
      if (won === "home") h += 1; else a += 1;
      server = won;
      if ((h === 8 || h === 16) && a < h && r() < 0.6) actions.push({ kind: "timeout", side: "away", unit: set, at: stamp("2026-11-08T15:00:00Z", t + 1) });
    }
    units.push({ unit_number: set, home_score: h, away_score: a });
    if (h > a) sets.home += 1; else sets.away += 1;
    t += 180; set += 1;
  }
  return setSportFeed({ id: "demo-volleyball", sport: "volleyball", homeName: "Abuja Stars", awayName: "Kumasi Sharks", H, A, home, away, points, actions, units, sets,
    info: { home: { coach: "Rose Ibe" }, away: { coach: "Kwesi Appiah" } } });
}

export function demoTennis() {
  const r = rng(443);
  const H = "demo-tn-a", A = "demo-tn-b";
  const home = [{ id: "demo-tn-a1", name: "Ayo Fashola", team_id: H }];
  const away = [{ id: "demo-tn-b1", name: "Kofi Darko", team_id: A }];
  const points = [], units = [];
  const sets = { home: 0, away: 0 };
  let t = 0, server = "home", set = 1;
  const pWin = { home: 0.62, away: 0.61 }; // chance the server wins the point
  const other = (s) => (s === "home" ? "away" : "home");
  while (sets.home < 2 && sets.away < 2) {
    const g = { home: 0, away: 0 };
    while (true) {
      const tiebreak = g.home === 6 && g.away === 6;
      const p = { home: 0, away: 0 };
      let tbServer = server, tbCount = 0;
      while (true) {
        const srv = tiebreak ? tbServer : server; const rcv = other(srv);
        const bp = !tiebreak && p[rcv] >= 3 && p[rcv] > p[srv];
        const first = r() < 0.62;
        const serverWins = r() < (first ? pWin[srv] + 0.08 : pWin[srv] - 0.12) - (bp ? 0.04 : 0);
        const won = serverWins ? srv : rcv;
        let type;
        if (serverWins) type = first && r() < 0.18 ? "ace" : pick(r, ["winner", "forced_error", "unforced_error"], [4, 3, 3]);
        else type = !first && r() < 0.16 ? "double_fault" : pick(r, ["winner", "forced_error", "unforced_error"], [4, 3, 4]);
        const by = ["forced_error", "unforced_error", "double_fault"].includes(type) ? other(won) : won;
        t += 25 + Math.floor(r() * 30);
        points.push({ unit: set, at: stamp("2026-11-08T11:00:00Z", t), won, by, type, server: srv, serve_no: first ? 1 : 2, ctx: { server: srv, break_point: bp } });
        p[won] += 1;
        if (tiebreak) { tbCount += 1; if (tbCount % 2 === 1) tbServer = other(tbServer); if ((p.home >= 7 || p.away >= 7) && Math.abs(p.home - p.away) >= 2) break; }
        else if ((p.home >= 4 || p.away >= 4) && Math.abs(p.home - p.away) >= 2) break;
      }
      const gw = p.home > p.away ? "home" : "away";
      g[gw] += 1; server = other(server);
      if (tiebreak) { units.push({ unit_number: set, home_score: g.home, away_score: g.away, tiebreak: { home: p.home, away: p.away } }); break; }
      if ((g.home >= 6 || g.away >= 6) && Math.abs(g.home - g.away) >= 2) { units.push({ unit_number: set, home_score: g.home, away_score: g.away }); break; }
    }
    const last = units[units.length - 1];
    if (last.home_score > last.away_score) sets.home += 1; else sets.away += 1;
    set += 1; t += 120;
  }
  return setSportFeed({ id: "demo-tennis", sport: "tennis", homeName: "Ayo Fashola", awayName: "Kofi Darko", H, A, home, away, points, actions: [], units, sets });
}

/* ---------------- Table tennis team tie ---------------- */
export function demoTie() {
  const H = "demo-tt-unilag", A = "demo-tt-knust";
  const home = roster(H, ["Segun Toriola", "Bode Abiodun", "Funmi Oshonaike"]);
  const away = roster(A, ["Derek Abrefa", "Felix Lartey", "Cynthia Kwabi"]);
  const [h1, h2, h3] = home.map((p) => p.id), [a1, a2, a3] = away.map((p) => p.id);
  const rub = (n, label, hp, ap, sets) => {
    const w = sets.filter(([x, y]) => x > y).length, l = sets.length - w;
    return { rubber_no: n, label, best_of: 5, home_players: hp, away_players: ap, sets: sets.map(([x, y]) => ({ home: x, away: y })), status: "completed", winner_side: w > l ? "home" : "away" };
  };
  const rubbers = [
    rub(1, "Singles 1", [h1], [a1], [[11, 8], [9, 11], [11, 6], [11, 9]]),
    rub(2, "Singles 2", [h2], [a2], [[7, 11], [11, 13], [11, 9], [8, 11]]),
    rub(3, "Doubles", [h1, h3], [a2, a3], [[11, 5], [11, 9], [12, 10]]),
    rub(4, "Singles 3", [h3], [a1], [[11, 7], [6, 11], [9, 11], [11, 8], [11, 9]]),
  ];
  const hs = rubbers.filter((x) => x.winner_side === "home").length;
  return {
    match: { id: "demo-tie", sport: "table tennis", status: "completed", home_team_id: H, away_team_id: A, home_team_name: "Lagos Paddlers", away_team_name: "Kumasi Spinners", home_score: hs, away_score: rubbers.length - hs, match_date: "2026-11-09" },
    tie: { format: "swaythling_lite", rubbers_to_win: 3, play_all: false },
    players: [...home, ...away], rubbers,
  };
}

/* ---------------- Athletics ---------------- */
export function demoAthletics() {
  const sprint = [
    ["Divine Okon", "Lagos Track Club", 4, "10.21", 1.4, 0.142], ["Kwabena Adu", "Accra Harriers", 5, "10.27", 1.4, 0.151],
    ["Usman Bala", "Kano Flyers", 3, "10.34", 1.4, 0.138], ["Eric Tetteh", "Accra Harriers", 6, "10.41", 1.4, 0.163],
    ["Tobi Amusan", "Ibadan AC", 7, "10.48", 1.4, 0.155], ["Samuel Nartey", "Cape Coast AC", 2, "10.52", 1.4, 0.171],
    ["Ifeanyi Obi", "Enugu Striders", 8, "10.66", 1.4, 0.149], ["Moses Agyeman", "Kumasi Sprint", 1, "", 1.4, null, "DQ"],
  ].map(([name, team, lane, mark, wind, reaction, code]) => ({ key: name, name, team, lane, mark, wind, reaction, special_code: code || null }));
  const jump = [
    ["Esther Adeyemi", "Ibadan AC", ["6.21", "6.38", "x", "6.44", "6.30", "6.41"]],
    ["Rita Mensah", "Accra Harriers", ["6.12", "x", "6.44", "6.29", "x", "6.18"]],
    ["Blessing Okafor", "Lagos Track Club", ["x", "6.27", "6.31", "x", "6.35", "x"]],
    ["Linda Asamoah", "Cape Coast AC", ["5.98", "6.05", "6.11", "6.02", "x", "6.09"]],
    ["Chiamaka Eze", "Enugu Striders", ["5.87", "x", "5.96", "6.00", "5.92", "x"]],
    ["Hawa Seidu", "Tamale Jumpers", ["x", "x", "x", "", "", ""]],
  ].map(([name, team, attempts]) => ({ key: name, name, team, attempts, special_code: attempts.every((v) => !v || v === "x") ? "NM" : null }));
  return {
    meet: { name: "SKOR Demo Open Meet", venue: "SKOR Demo Stadium", date: "2026-11-10" },
    events: [
      { id: "m100", name: "100m Men · Final", type: "time", wind: "+1.4 m/s", record: { mark: "10.25", holder: "K. Adu (2025)" }, rows: sprint },
      { id: "wlj", name: "Long Jump Women · Final", type: "distance", record: { mark: "6.40", holder: "R. Mensah (2025)" }, rows: jump },
    ],
  };
}

export const DEMO_SPORTS = [
  { slug: "basketball", name: "Basketball", icon: "🏀", engine: "basketball", blurb: "A full FIBA box score from the stat console: shooting splits, rebounds, assists, +/-, efficiency, score by quarter and team stats." },
  { slug: "volleyball", name: "Volleyball", icon: "🏐", engine: "volleyball", blurb: "Rally-by-rally scoring with rotations, FIVB player stats (attack, block, serve, reception), set durations and runs." },
  { slug: "tennis", name: "Tennis", icon: "🎾", engine: "tennis", blurb: "Point-by-point scoring with first and second serve stats, aces, double faults, break points won and saved, and tie-breaks." },
  { slug: "table-tennis", name: "Table tennis team tie", icon: "🏓", engine: "table-tennis", blurb: "A team tie of singles and doubles rubbers, first to three, with each player's record across the tie." },
  { slug: "athletics", name: "Athletics", icon: "🏃", engine: "athletics", blurb: "Track and field results with lanes, wind, reaction times, countback on field events, meet records and DQ/NM codes." },
];
