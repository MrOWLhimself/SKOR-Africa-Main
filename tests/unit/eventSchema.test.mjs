import test from "node:test";
import assert from "node:assert/strict";
import { completeEventSchema } from "../../src/lib/eventSchema.js";

const page = { description: "Tonic FC vs Young Strikers FC on 2026-10-31.", image: "https://skor.africa/og.jpg" };

test("match event gets description, image and an address from the venue name", () => {
  const out = completeEventSchema({ "@context": "https://schema.org", "@type": "SportsEvent", name: "A vs B", location: { "@type": "Place", name: "Inspire Sports Arena" } }, page);
  assert.equal(out.description, page.description);
  assert.deepEqual(out.image, [page.image]);
  assert.equal(out.location.address, "Inspire Sports Arena");
});

test("existing values are kept", () => {
  const out = completeEventSchema({ "@type": "SportsEvent", name: "Cup", description: "Own", image: "x.jpg", location: { "@type": "Place", name: "Ground", address: "Lagos" } }, page);
  assert.equal(out.description, "Own");
  assert.equal(out.image, "x.jpg");
  assert.equal(out.location.address, "Lagos");
});

test("events nested in a graph and superEvent are completed; other nodes are untouched", () => {
  const out = completeEventSchema({ "@context": "https://schema.org", "@graph": [
    { "@type": "NewsArticle", headline: "H" },
    { "@type": "SportsEvent", name: "A vs B", location: { "@type": "Place", name: "Pitch" }, superEvent: { "@type": "SportsEvent", name: "1xCup 2026" } },
  ] }, page);
  assert.equal(out["@graph"][0].description, undefined);
  assert.equal(out["@graph"][0].image, undefined);
  const ev = out["@graph"][1];
  assert.equal(ev.description, page.description);
  assert.equal(ev.location.address, "Pitch");
  assert.match(ev.superEvent.description, /1xCup 2026/);
  assert.deepEqual(ev.superEvent.image, [page.image]);
});

test("a text location becomes a Place with an address; an empty one is dropped", () => {
  assert.deepEqual(completeEventSchema({ "@type": "SportsEvent", name: "E", location: "Lagos" }, page).location, { "@type": "Place", name: "Lagos", address: "Lagos" });
  assert.equal("location" in completeEventSchema({ "@type": "SportsEvent", name: "E", location: "  " }, page), false);
});
