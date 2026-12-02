import test from "node:test";
import assert from "node:assert/strict";
import { formatsFor, setsWon, tiePlayerRecords } from "../../src/lib/teamTies.js";

test("formats per sport", () => {
  assert.equal(formatsFor("Table Tennis")[0].rubbers.length, 5);
  assert.equal(formatsFor("tennis").find((f) => f.key === "davis").rubbers[2].kind, "doubles");
  assert.deepEqual(formatsFor("chess"), []);
});

test("player records across rubbers", () => {
  const feed = {
    players: [{ id: "h1", name: "Ade" }, { id: "h2", name: "Bayo" }, { id: "a1", name: "Chidi" }, { id: "a2", name: "Dayo" }],
    rubbers: [
      { rubber_no: 1, status: "completed", winner_side: "home", home_players: ["h1"], away_players: ["a1"], sets: [{ home: 11, away: 7 }, { home: 9, away: 11 }, { home: 11, away: 5 }] },
      { rubber_no: 2, status: "completed", winner_side: "away", home_players: ["h1", "h2"], away_players: ["a1", "a2"], sets: [{ home: 5, away: 11 }, { home: 8, away: 11 }] },
      { rubber_no: 3, status: "scheduled", home_players: ["h2"], away_players: ["a2"], sets: [] },
    ],
  };
  const r = Object.fromEntries(tiePlayerRecords(feed).map((x) => [x.id, x]));
  assert.deepEqual(setsWon(feed.rubbers[0].sets), { home: 2, away: 1 });
  assert.equal(r.h1.played, 2); assert.equal(r.h1.won, 1); assert.equal(r.h1.lost, 1);
  assert.equal(r.h1.setsW, 2); assert.equal(r.h1.setsL, 3);
  assert.equal(r.a1.won, 1); assert.equal(r.h2.played, 1);
  assert.equal(r.h1.ptsW, 31 + 13); assert.equal(r.h1.ptsL, 23 + 22);
});
