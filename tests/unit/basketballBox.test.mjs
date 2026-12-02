import test from "node:test";
import assert from "node:assert/strict";
import { buildBox, minutesRows, shotZone } from "../../src/lib/basketballBox.js";

const H = "h", A = "a";
const players = [
  ...[1, 2, 3, 4, 5, 6].map((n) => ({ id: `h${n}`, name: `Home ${n}`, shirt: n, team_id: H })),
  ...[1, 2, 3, 4, 5, 6].map((n) => ({ id: `a${n}`, name: `Away ${n}`, shirt: n, team_id: A })),
  { id: "h9", name: "Home DNP", shirt: 9, team_id: H },
];
let seq = 0;
const ev = (o) => ({ seq: ++seq, period: 1, ...o });
const five = (t) => [1, 2, 3, 4, 5].map((n) => `${t}${n}`);
const feed = (events) => ({ match: { home_team_id: H, away_team_id: A, home_team_name: "Nile", away_team_name: "Lead City" }, config: { quarters: 4, quarter_minutes: 10, ot_minutes: 5, fouls_to_bonus: 5 }, players, events });

test("box score: shots, assists, rebounds, minutes, plus/minus, efficiency, flow", () => {
  seq = 0;
  const events = [
    ev({ type: "lineup", team_id: H, clock: 600, meta: { on: five("h"), starting: true } }),
    ev({ type: "lineup", team_id: A, clock: 600, meta: { on: five("a"), starting: true } }),
    ev({ type: "shot_2", team_id: H, player_id: "h1", made: true, assist_id: "h2", clock: 580 }),          // 2-0
    ev({ type: "shot_3", team_id: A, player_id: "a1", made: false, clock: 560 }),
    ev({ type: "reb_off", team_id: A, player_id: "a2", clock: 558 }),
    ev({ type: "shot_2", team_id: A, player_id: "a2", made: true, clock: 556 }),                           // 2-2 second chance
    ev({ type: "steal", team_id: H, player_id: "h3", opp_id: "a3", clock: 540 }),
    ev({ type: "shot_3", team_id: H, player_id: "h3", made: true, tags: ["fast_break"], clock: 536 }),     // 5-2 from TO + fast break
    ev({ type: "sub", team_id: H, in_id: "h6", out_id: "h1", clock: 300 }),
    ev({ type: "foul", team_id: A, player_id: "a4", opp_id: "h6", foul_type: "shooting", clock: 290 }),
    ev({ type: "ft", team_id: H, player_id: "h6", made: true, clock: 290 }),                               // 6-2 bench
    ev({ type: "ft", team_id: H, player_id: "h6", made: false, clock: 290 }),
    ev({ type: "reb_def", team_id: A, clock: 289 }),                                                        // team rebound
    ev({ type: "shot_2", team_id: A, player_id: "a1", made: true, x: 8, y: 50, clock: 100 }),              // 6-4 paint
    ev({ type: "turnover", team_id: H, clock: 60 }),                                                        // team TO
  ];
  const box = buildBox(feed(events), { nowPeriod: 1, nowClock: 0 });
  const h = Object.fromEntries(box.teams.home.rows.map((r) => [r.id, r]));
  const a = Object.fromEntries(box.teams.away.rows.map((r) => [r.id, r]));
  assert.deepEqual(box.score, { home: 6, away: 4 });
  assert.equal(h.h1.pts, 2); assert.equal(h.h2.ast, 1); assert.equal(h.h3.stl, 1); assert.equal(a.a3.tov, 1);
  assert.equal(h.h1.sec, 300, "h1 played 10:00 -> 5:00");
  assert.equal(h.h6.sec, 300, "h6 played 5:00 -> 0:00");
  assert.equal(a.a1.sec, 600);
  assert.equal(h.h9.dnp, true);
  assert.equal(h.h6.fd, 1); assert.equal(a.a4.pf, 1);
  assert.equal(h.h6.ftm, 1); assert.equal(h.h6.fta, 2);
  // h1 on court for 2-0, 2-2, 5-2 => +3; h6 on court for FT 1 and the away paint basket => -1
  assert.equal(h.h1.pm, 3); assert.equal(h.h6.pm, -1); assert.equal(h.h2.pm, 2);
  // EFF h3: 3 pts + 1 stl = 4
  assert.equal(h.h3.eff, 4);
  assert.equal(box.teams.away.adv.second, 2);
  assert.equal(box.teams.home.adv.fromTo, 3);
  assert.equal(box.teams.home.adv.fast, 3);
  assert.equal(box.teams.home.adv.bench, 1);
  assert.equal(box.teams.away.adv.paint.pts, 2);
  assert.equal(box.teams.away.totals.dreb, 1, "team rebound in totals");
  assert.equal(box.teams.home.totals.tov, 1, "team turnover in totals");
  assert.equal(box.teamFouls.away, 1);
  assert.equal(box.flow.timesTied, 1);
  assert.equal(box.flow.leadChanges, 0);
  assert.deepEqual(box.flow.biggestLead.home, { n: 4, at: "6-2" });
  assert.equal(box.flow.biggestRun.home.n, 4);
  // 5-minute marks: Q1 5' = 5-2, Q1 end = 6-4
  assert.deepEqual(box.intervals.map((i) => [i.label, i.home, i.away]), [["Q1 5'", 5, 2], ["Q1 end", 6, 4]]);
  const mins = Object.fromEntries(minutesRows(box).map((r) => [r.player_id, r]));
  assert.equal(mins.h6.seconds, 300); assert.equal(mins.h9, undefined);
});

test("minutes continue across quarters; legacy quick-score rows count", () => {
  seq = 0;
  const events = [
    ev({ type: "lineup", team_id: H, clock: 600, meta: { on: five("h"), starting: true } }),
    ev({ type: "two_point_made", team_id: H, player_id: "h1", points: 2, clock: 500 }),
    ev({ type: "shot_2", team_id: H, player_id: "h1", made: true, period: 2, clock: 300 }),
  ];
  const box = buildBox(feed(events), { nowPeriod: 2, nowClock: 300 });
  const h1 = box.teams.home.rows.find((r) => r.id === "h1");
  assert.equal(h1.sec, 900); assert.equal(h1.pts, 4); assert.equal(h1.fga, 2);
  assert.deepEqual(box.periods.map((p) => [p.label, p.home]), [["Q1", 2], ["Q2", 2]]);
});

test("shot zones", () => {
  assert.equal(shotZone(8, 50).paint, true);
  assert.equal(shotZone(40, 50).three, true);
  assert.equal(shotZone(3, 2).three, true, "corner three");
  assert.equal(shotZone(25, 50).zone, "mid_range");
  assert.equal(shotZone(92, 50).paint, true, "right basket");
});

test("coach technical is not a team foul; fast break from turnover; captain; totals +/-", () => {
  seq = 0;
  const events = [
    ev({ type: "lineup", team_id: H, clock: 600, meta: { on: five("h"), starting: true } }),
    ev({ type: "lineup", team_id: A, clock: 600, meta: { on: five("a"), starting: true } }),
    ev({ type: "steal", team_id: H, player_id: "h2", opp_id: "a1", clock: 590 }),
    ev({ type: "shot_2", team_id: H, player_id: "h1", made: true, tags: ["fast_break"], clock: 586 }),
    ev({ type: "foul", team_id: A, foul_type: "technical_coach", clock: 500 }),
    ev({ type: "foul", team_id: A, player_id: "a2", foul_type: "personal", clock: 480 }),
  ];
  const f = feed(events); f.info = { home: { captain_id: "h1", coach: "S Gomot" } };
  const box = buildBox(f);
  assert.equal(box.teams.home.adv.fastFromTo, 2);
  assert.equal(box.teams.away.totals.coach_pf, 1);
  assert.equal(box.teamFouls.away, 1, "only the player foul counts");
  assert.equal(box.teams.home.rows.find((r) => r.id === "h1").captain, true);
  assert.equal(box.teams.home.totals.pm, 2); assert.equal(box.teams.away.totals.pm, -2);
  assert.equal(box.teams.home.staff.coach, "S Gomot");
});

test("3x3: inside arc = 1 point, beyond arc = 2, one period labelled Game", () => {
  seq = 0;
  const events = [
    ev({ type: "lineup", team_id: H, clock: 600, meta: { on: ["h1", "h2", "h3"], starting: true } }),
    ev({ type: "shot_2", team_id: H, player_id: "h1", made: true, clock: 590 }),
    ev({ type: "shot_3", team_id: H, player_id: "h2", made: true, clock: 580 }),
    ev({ type: "ft", team_id: H, player_id: "h3", made: true, clock: 570 }),
  ];
  const f = feed(events); f.match.sport = "Basketball 3x3"; f.config = { quarters: 1, quarter_minutes: 10, ot_minutes: 5, fouls_to_bonus: 7 };
  const box = buildBox(f);
  assert.equal(box.score.home, 4);
  assert.equal(box.x3, true); assert.equal(box.shot.label2, "1PT");
  assert.equal(box.periods[0].label, "Game");
  assert.equal(box.teams.home.rows.find((r) => r.id === "h2").p3m, 1);
});
