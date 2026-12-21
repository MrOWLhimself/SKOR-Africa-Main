import test from "node:test";
import assert from "node:assert/strict";
import { setupSteps } from "../../src/lib/organizerSetup.js";

test("a new competition starts at the season step", () => {
  const s = setupSteps({});
  assert.equal(s.list.find((x) => !x.done).key, "season");
});

test("teams then fixtures then match day", () => {
  assert.equal(setupSteps({ hasSeason: true, teams: 1 }).list.find((x) => !x.done).key, "teams");
  assert.equal(setupSteps({ hasSeason: true, teams: 3 }).list.find((x) => !x.done).key, "fixtures");
  assert.equal(setupSteps({ hasSeason: true, teams: 3, fixtures: 6 }).list.find((x) => !x.done).key, "play");
});

test("playing or finished competitions drop off the checklist", () => {
  assert.equal(setupSteps({ hasSeason: true, teams: 4, fixtures: 6, played: true }), null);
  assert.equal(setupSteps({ ended: true }), null);
});
