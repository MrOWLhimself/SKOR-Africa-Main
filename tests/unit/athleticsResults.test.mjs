import test from "node:test";
import assert from "node:assert/strict";
import { attemptMarks, beats, formatMark, laneDraw, parseMark, qualifyAcrossHeats, rankEntries, windLegal } from "../../src/lib/athleticsResults.js";

test("marks", () => {
  assert.equal(parseMark("10.52"), 10.52);
  assert.equal(parseMark("1:52.34"), 112.34);
  assert.equal(parseMark("2:05:30"), 7530);
  assert.equal(parseMark("7.45m", "distance"), 7.45);
  assert.equal(parseMark(""), null);
  assert.equal(formatMark(112.34), "1:52.34");
  assert.equal(formatMark(10.5), "10.50");
  assert.equal(formatMark(7530), "2:05:30");
});

test("ranking: 800m with minutes, ties share a place", () => {
  const pos = rankEntries([
    { key: "a", mark: parseMark("1:52.34") }, { key: "b", mark: parseMark("1:49.90") }, { key: "c", mark: parseMark("59.80") },
    { key: "d", mark: parseMark("1:52.34") }, { key: "e", mark: null, special_code: "DNF" },
  ], "time");
  assert.equal(pos.get("c"), 1); assert.equal(pos.get("b"), 2);
  assert.equal(pos.get("a"), 3); assert.equal(pos.get("d"), 3); assert.equal(pos.has("e"), false);
});

test("field countback breaks ties on the next best attempt", () => {
  const pos = rankEntries([
    { key: "a", mark: 7.2, attempts: ["7.20", "X", "6.90"] },
    { key: "b", mark: 7.2, attempts: ["7.05", "7.20", "X"] },
    { key: "c", mark: 7.3, attempts: ["7.30"] },
  ], "distance");
  assert.equal(pos.get("c"), 1); assert.equal(pos.get("b"), 2); assert.equal(pos.get("a"), 3);
  assert.deepEqual(attemptMarks(["7.20", "X", "-", "6.90"], "distance"), [7.2, 6.9]);
});

test("qualification: Q by place, q fastest losers", () => {
  const heats = [
    [{ key: "a1", mark: 10.4, position: 1 }, { key: "a2", mark: 10.6, position: 2 }, { key: "a3", mark: 10.7, position: 3 }],
    [{ key: "b1", mark: 10.5, position: 1 }, { key: "b2", mark: 10.65, position: 2 }, { key: "b3", mark: 10.9, position: 3 }],
  ];
  const q = qualifyAcrossHeats(heats, { perHeat: 1, fastest: 2, resultType: "time" });
  assert.equal(q.get("a1"), "Q"); assert.equal(q.get("b1"), "Q");
  assert.equal(q.get("a2"), "q"); assert.equal(q.get("b2"), "q"); assert.equal(q.has("a3"), false);
});

test("lane draw, wind, records", () => {
  const l = laneDraw(["s1", "s2", "s3", "s4", "s5"]);
  assert.deepEqual([...l.values()], [4, 5, 3, 6, 7]);
  assert.equal(windLegal(2.0), true); assert.equal(windLegal(2.1), false); assert.equal(windLegal(null), true);
  assert.equal(beats(10.3, 10.4, "time"), true); assert.equal(beats(7.1, 7.2, "distance"), false); assert.equal(beats(5, null), true);
});
