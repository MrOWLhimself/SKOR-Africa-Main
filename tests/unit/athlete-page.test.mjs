import test from "node:test";
import assert from "node:assert/strict";
import { ratingColor, fmtRating, displayName, shortCompetition, contribution, totalsOf, statTiles, athleteTitle, topHonour, imgUrl } from "../../src/lib/athlete.js";
import { scoutSnapshot } from "../../src/lib/athleteTraits.js";

test("rating colour rule and format", () => {
  assert.equal(ratingColor(9.48), "#C8F031");
  assert.equal(ratingColor(9.0), "#C8F031");
  assert.equal(ratingColor(8.9), "#7BD88F");
  assert.equal(ratingColor(7.0), "#7BD88F");
  assert.equal(ratingColor(6.99), "#F5B82E");
  assert.equal(fmtRating(6.816), "6.8");
  assert.equal(fmtRating(null), "–");
});

test("names are title-cased, mixed case kept", () => {
  assert.equal(displayName("Sulaimon Kareem olashile"), "Sulaimon Kareem Olashile");
  assert.equal(displayName("ADEBAYO o'neil"), "Adebayo O'Neil");
  assert.equal(displayName("DeShawn McKay"), "DeShawn McKay");
});

test("short competition labels", () => {
  assert.equal(shortCompetition("Inter Hostel Football League — Season 6"), "IHFL S6");
  assert.equal(shortCompetition("TASFUED SUG CUP — Olympics Season 2026"), "TASFUED SUG CUP 2026");
  assert.equal(shortCompetition("GR10"), "GR10");
});

test("contribution text has words only", () => {
  assert.equal(contribution({ g: 3, a: 1, y: 1, motm: true }), "Hat-trick · 1 assist · Yellow card · MOTM");
  assert.equal(contribution({ g: 2 }), "Brace");
  assert.equal(contribution({ cs: true, saves: 4 }), "Clean sheet · 4 saves");
});

test("totals, tiles and scout rules by position", () => {
  const rows = [{ g: 3, a: 1, mins: 60, rating: 9.48, res: "W", start: true, motm: true }, { g: 0, mins: 50, rating: 6.05, res: "L" }, { g: 1, mins: 90, rating: null, res: "D" }];
  const t = totalsOf(rows);
  assert.equal(t.apps, 3); assert.equal(t.g, 4); assert.equal(t.rated, 2); assert.equal(fmtRating(t.rating), "7.8");
  assert.deepEqual(statTiles(t, "Forward").map((x) => x.label), ["Apps", "Goals", "Assists", "Avg rating", "Minutes", "Mins/goal", "Goals/game", "MOTM"]);
  const gk = totalsOf([{ cs: true, saves: 5, mins: 90, res: "W" }]);
  assert.deepEqual(statTiles(gk, "Goalkeeper").map((x) => x.label), ["Apps", "Clean sheets", "Saves", "Conceded", "Avg rating", "Minutes", "MOTM"]);
  assert.ok(scoutSnapshot(gk, "gk").bars.some((b) => b.label === "Clean sheet rate"));
  assert.deepEqual(scoutSnapshot({ apps: 0 }, "att"), { bars: [], traits: [] });
});

test("title, honour badge and image transform", () => {
  assert.equal(athleteTitle({ name: "sulaimon kareem", position: "Forward", team: "Social Studies" }), "Sulaimon Kareem · Forward · Social Studies | SKOR Africa");
  assert.equal(topHonour([{ kind: "motm", label: "Man of the Match" }, { kind: "official", label: "Golden Boot", tournament: "Inter Hostel Football League — Season 6" }]), "GOLDEN BOOT · IHFL S6");
  assert.match(imgUrl("https://x.supabase.co/storage/v1/object/public/uploads/a.jpg", 680), /render\/image\/public\/uploads\/a\.jpg\?width=680&quality=75&resize=contain$/);
  assert.equal(imgUrl("https://example.com/a.jpg", 680), "https://example.com/a.jpg");
});
