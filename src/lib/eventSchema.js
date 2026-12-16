// Google's Event rich results ask every Event (SportsEvent included) for an image, a description and a
// location with an address. Pages describe their events with whatever they know; this fills the gaps from
// the page itself so no Event item goes out without them. Existing values are never overwritten.
const EVENT_TYPES = new Set(["Event", "SportsEvent"]);

const isEvent = (node) => {
  const t = node["@type"];
  return Array.isArray(t) ? t.some((x) => EVENT_TYPES.has(x)) : EVENT_TYPES.has(t);
};

function fillPlace(location) {
  if (typeof location === "string") return location.trim() ? { "@type": "Place", name: location.trim(), address: location.trim() } : undefined;
  if (!location || typeof location !== "object" || Array.isArray(location)) return location;
  if (location.address || !location.name) return location;
  return { ...location, address: String(location.name) };
}

export function completeEventSchema(data, { description, image } = {}) {
  const walk = (node, depth) => {
    if (Array.isArray(node)) return node.map((n) => walk(n, depth));
    if (!node || typeof node !== "object") return node;
    const out = {};
    for (const [k, v] of Object.entries(node)) out[k] = walk(v, k === "@graph" ? depth : depth + 1);
    if (isEvent(out)) {
      if (!out.description) {
        out.description = depth === 0 && description
          ? description
          : `Fixtures, results and match records for ${out.name || "this event"} on SKOR Africa.`;
      }
      if (!out.image && image) out.image = [image];
      if (out.location !== undefined) {
        const place = fillPlace(out.location);
        if (place === undefined) delete out.location; else out.location = place;
      }
    }
    return out;
  };
  return walk(data, 0);
}
