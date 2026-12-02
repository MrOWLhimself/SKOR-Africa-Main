import test from "node:test";
import assert from "node:assert/strict";
import { buildSetBox, rotate, sportKind } from "../../src/lib/setSportBox.js";

const H = "h", A = "a";
const players = [...[1, 2, 3, 4, 5, 6, 7, 8].map((n) => ({ id: `h${n}`, name: `H${n}`, shirt: n, team_id: H })), ...[1, 2, 3, 4, 5, 6, 7].map((n) => ({ id: `a${n}`, name: `A${n}`, shirt: n, team_id: A }))];
let t = 0;
const at = () => new Date(Date.UTC(2026, 9, 9, 10, 0, t++ * 20)).toISOString();
const six = (s) => [1, 2, 3, 4, 5, 6].map((n) => `${s}${n}`);

test("rotation helper", () => { assert.deepEqual(rotate([1, 2, 3, 4, 5, 6]), [2, 3, 4, 5, 6, 1]); assert.equal(sportKind("Beach Volleyball"), "volleyball"); });

test("volleyball: rotation, server credit, kills/assists/blocks, reception, team totals", () => {
  t = 0;
  const actions = [
    { id: "l1", kind: "lineup", side: "home", unit: 1, meta: { positions: six("h"), libero: ["h8"] }, at: at() },
    { id: "l2", kind: "lineup", side: "away", unit: 1, meta: { positions: six("a"), libero: [] }, at: at() },
  ];
  const points = [
    // home serves first (h1). Rally 1: home ace -> home keeps serve
    { seq: 1, unit: 1, by: "home", won: "home", type: "ace", server: "home", at: at() },
    // Rally 2: away kill by a4 (assist a2) -> side-out, away rotates: server becomes a2
    { seq: 2, unit: 1, by: "away", won: "away", type: "kill", player_id: "a4", assist_id: "a2", server: "home", at: at() },
    // Rally 3: away serves (a2): service error -> home side-out, home rotates (h2 serves)
    { seq: 3, unit: 1, by: "away", won: "home", type: "service_error", server: "away", at: at() },
    // Rally 4: home serving h2: block point by h3 + h4
    { seq: 4, unit: 1, by: "home", won: "home", type: "block", block_ids: ["h3", "h4"], server: "home", at: at() },
    // Rally 5: home attack error by h5 -> away side-out (a3 serves next)
    { seq: 5, unit: 1, by: "home", won: "away", type: "attack_error", player_id: "h5", server: "home", at: at() },
  ];
  actions.push({ id: "t1", kind: "touch", side: "home", unit: 1, player_id: "h8", meta: { skill: "reception", grade: "perfect" }, at: points[2].at.replace("Z", "") });
  actions.push({ id: "to", kind: "timeout", side: "away", unit: 1, at: at() });
  const feed = { match: { sport: "Volleyball", home_team_id: H, away_team_id: A, home_team_name: "OAU", away_team_name: "ABUAD" }, players, points, actions,
    state: { units: [], unit_number: 1, unit_label: "set", current: { home: 3, away: 2 }, server: "away", sets: { home: 0, away: 0 }, decided: false } };
  const box = buildSetBox(feed);
  const h = Object.fromEntries(box.teams.home.rows.map((r) => [r.id, r]));
  const a = Object.fromEntries(box.teams.away.rows.map((r) => [r.id, r]));
  assert.equal(h.h1.aces, 1); assert.equal(h.h1.srvAtt, 2, "h1 served rallies 1 and 2");
  assert.equal(a.a2.srvErr, 1); assert.equal(a.a2.srvAtt, 1);
  assert.equal(h.h2.srvAtt, 2, "h2 served rallies 4 and 5");
  assert.equal(a.a4.kills, 1); assert.equal(a.a2.assists, 1);
  assert.equal(h.h3.blocks, 1); assert.equal(h.h4.blocks, 1);
  assert.equal(box.teams.home.totals.blocks, 1, "one team block point");
  assert.equal(h.h5.attErr, 1);
  assert.equal(h.h8.recAtt, 1); assert.equal(h.h8.libero, true);
  assert.equal(box.teams.home.totals.points, 2); // ace + block
  assert.equal(box.teams.home.totals.oppErrors, 1);
  assert.equal(box.teams.away.totals.total, 2);
  assert.equal(box.serverPlayer, "a3", "away rotated twice: a2 then a3");
  assert.deepEqual(box.onCourt.away.slice(0, 2), ["a3", "a4"]);
  assert.equal(box.sets[0].timeouts.away, 1);
  assert.equal(box.runs.home.n, 2);
});

test("tennis: serve stats and break points", () => {
  t = 0;
  const points = [
    { seq: 1, unit: 1, by: "home", won: "home", type: "ace", server: "home", serve_no: 1, ctx: {}, at: at() },
    { seq: 2, unit: 1, by: "home", won: "away", type: "double_fault", server: "home", serve_no: 2, ctx: {}, at: at() },
    { seq: 3, unit: 1, by: "away", won: "away", type: "winner", server: "home", serve_no: 2, ctx: { break_point: true }, at: at() },
    { seq: 4, unit: 1, by: "home", won: "home", type: "winner", server: "away", serve_no: 1, ctx: { break_point: true }, at: at() },
  ];
  const box = buildSetBox({ match: { sport: "Tennis", home_team_id: H, away_team_id: A }, players, points, actions: [], state: { units: [], unit_number: 1, unit_label: "set", current: {}, sets: { home: 0, away: 0 } } });
  const T = box.tennis;
  assert.equal(T.home.aces, 1); assert.equal(T.home.dfs, 1);
  assert.equal(T.home.firstIn, 33.3); assert.equal(T.home.firstWon, 100); assert.equal(T.home.secondWon, 0);
  assert.equal(T.away.bp, "1/1"); assert.equal(T.home.bpSaved, "0/1");
  assert.equal(T.home.bp, "1/1", "home won the break point on away serve");
  assert.equal(T.home.won, 2); assert.equal(T.away.won, 2);
});
