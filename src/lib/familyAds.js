/* global URL, sessionStorage */
// House adverts for the SKOR family of platforms. They fill ad slots that have no paid campaign, so a slot is
// never an empty hole. Copy comes from each platform's own site (ticketpass.ng, blankroom.online, sellaris.app).

export const FAMILY_BRANDS = {
  skor: {
    name: "SKOR Africa",
    url: "/create/competition",
    internal: true,
    messages: [
      { eyebrow: "For organisers", headline: "Every goal deserves to be remembered.", line: "Fixtures, live scores, tables and player stats for the games nobody else covers.", cta: "Run your competition free", ctaShort: "Start free", headShort: "Every goal deserves to be remembered.", url: "/create/competition" },
      { eyebrow: "For fans", headline: "Your team. Live. Every minute.", line: "Follow a competition and get goals and results on your lock screen.", cta: "Open Match Centre", ctaShort: "Go live", headShort: "Your team. Live. Every minute.", url: "/match-centre" },
    ],
  },
  ticketpass: {
    name: "TicketPass",
    url: "https://ticketpass.ng/",
    messages: [
      { eyebrow: "Events near you", headline: "The night you'll talk about for years starts at the gate.", line: "Tickets, event stays and voting in one place. Your QR pass works even offline.", cta: "Find an event", ctaShort: "Find events", headShort: "Your best night starts at the gate.", url: "https://ticketpass.ng/" },
      { eyebrow: "Weddings, birthdays, owambe", headline: "Send the invite. Watch the RSVPs roll in.", line: "Digital invitations on WhatsApp, guest lists, QR passes and asoebi payments.", cta: "Create an invite", ctaShort: "Invite", headShort: "Send the invite. Watch RSVPs roll in.", url: "https://invite.ticketpass.ng/" },
    ],
  },
  blankroom: {
    name: "BlankRoom",
    url: "https://blankroom.online/",
    messages: [
      { eyebrow: "Put on the mask", headline: "Say what you really think. No name needed.", line: "Share one link. Friends tell you the truth without a name, and you can answer them.", cta: "Get my link", ctaShort: "Get link", headShort: "Say what you really think. No name.", url: "https://blankroom.online/" },
      { eyebrow: "Can you read my mind?", headline: "How well do your friends really know you?", line: "Free mind games and anonymous questions for your WhatsApp status.", cta: "Play now", ctaShort: "Play", headShort: "How well do your friends know you?", url: "https://blankroom.online/" },
    ],
  },
  sellaris: {
    name: "Sellaris",
    url: "https://sellaris.app/",
    messages: [
      { eyebrow: "For your business", headline: "NEPA goes. Your sales don't stop.", line: "POS, stock and staff for Nigerian businesses. Sales save offline and sync when the network returns.", cta: "Start 14-day free trial", ctaShort: "Try free", headShort: "NEPA goes. Your sales don't stop.", url: "https://sellaris.app/" },
      { eyebrow: "Priced in Naira", headline: "Run your shop like a big business.", line: "Sales, inventory, expenses and payroll in one app built for how Nigerian businesses work.", cta: "Try Sellaris free", ctaShort: "Try free", headShort: "Run your shop like a big business.", url: "https://sellaris.app/" },
    ],
  },
};

export const FAMILY_ORDER = ["skor", "ticketpass", "blankroom", "sellaris"];

// Every commercial placement mapped to one of the seven ad shapes (sizes from commercial_placements).
export const FAMILY_FORMATS = {
  billboard: { desktop: [970, 250], mobile: [320, 100] },
  leaderboard: { desktop: [728, 90], mobile: [320, 100] },
  inline: { desktop: [600, 300], mobile: [300, 250] },
  rectangle: { desktop: [300, 250], mobile: [300, 250] },
  halfpage: { desktop: [300, 600], mobile: [300, 600] },
  native: { desktop: [640, 360], mobile: [640, 360] },
  anchor: { desktop: [320, 50], mobile: [320, 50] },
};

const BANNER_KEYS = new Set(["competition_fixtures_inline", "competition_standings_inline", "match_lineup_inline", "match_statistics_inline", "discover_inline", "games_hub_inline", "home_feed_inline", "tournament_overview_inline", "newsroom_article_inline", "match_centre_list_inline", "network_inline", "clubs_directory_inline", "predict_inline", "fan_zone_inline", "sports_hub_inline"]);
export function familyFormatForPlacement(key = "") {
  if (/_hero$/.test(key)) return "billboard";
  if (BANNER_KEYS.has(key)) return "leaderboard";
  return "inline";
}

// One brand per slot, rotating daily, and different slots on the same page show different brands.
// One rotation for the whole visit: each advert shown takes the next brand, so slots on a page differ and the
// next page starts where the last one stopped. Each brand alternates its two messages.
const STORE = "skor_family_ad_rotation";
let memory = { n: 0, b: {} };
const read = () => { try { return JSON.parse(sessionStorage.getItem(STORE) || "null") || memory; } catch { return memory; } };
const save = (st) => { memory = st; try { sessionStorage.setItem(STORE, JSON.stringify(st)); } catch { /* storage can be unavailable */ } };
export function pickFamilyAd({ slot = "", brand = null, page = "" } = {}) {
  const day = Math.floor(Date.now() / 864e5);
  const st = read();
  let id = brand && FAMILY_BRANDS[brand] ? brand : null;
  if (!id) { id = FAMILY_ORDER[(day + st.n) % FAMILY_ORDER.length]; st.n += 1; }
  const b = FAMILY_BRANDS[id];
  const k = st.b[id] || 0; st.b[id] = k + 1; save(st);
  const message = b.messages[(day + k) % b.messages.length];
  return { id, brand: b, message, slot, page };
}

export function familyHref(message, brandId, slot) {
  if (!/^https?:/.test(message.url)) return message.url;
  const u = new URL(message.url);
  u.searchParams.set("utm_source", "skor.africa");
  u.searchParams.set("utm_medium", "house_ad");
  u.searchParams.set("utm_campaign", "skor_family");
  if (slot) u.searchParams.set("utm_content", slot);
  return u.toString();
}
