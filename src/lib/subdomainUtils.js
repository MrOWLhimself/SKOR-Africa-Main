// ─── Subdomain / Slug utilities for Skôr Africa ─────────────────────────────

export const RESERVED_WORDS = new Set([
  "admin", "app", "api", "www", "mail", "support", "scout", "dashboard",
  "auth", "login", "register", "tournament", "competition", "club", "player",
  "blog", "pricing", "news", "newsroom", "discover", "rankings", "fans",
  "fan-zone", "match-centre", "match", "season", "analytics", "wallet",
  "profile", "settings", "graphics", "athletics", "skor", "africa",
  "skôr", "null", "undefined", "static", "assets", "images", "media",
]);

/**
 * Convert any string to a valid subdomain slug.
 * "Lagos Street Football Cup" → "lagos-street-football-cup"
 */
export function generateSlug(name = "") {
  return name
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")   // strip accents
    .replace(/[^a-z0-9\s-]/g, "")      // remove special chars
    .trim()
    .replace(/\s+/g, "-")              // spaces → hyphens
    .replace(/-+/g, "-")               // collapse multiple hyphens
    .replace(/(^-|-$)/g, "");          // trim leading/trailing hyphens
}

/**
 * Returns null if valid, otherwise an error string.
 */
export function validateSubdomain(slug = "") {
  if (!slug) return "Subdomain is required.";
  if (slug.length < 2) return "Subdomain must be at least 2 characters.";
  if (slug.length > 63) return "Subdomain must be 63 characters or fewer.";
  if (!/^[a-z0-9][a-z0-9-]*[a-z0-9]$/.test(slug) && slug.length > 1)
    return "Only lowercase letters, numbers and hyphens are allowed. Must not start or end with a hyphen.";
  if (/^[0-9]+$/.test(slug)) return "Subdomain must contain at least one letter.";
  if (RESERVED_WORDS.has(slug)) return `"${slug}" is a reserved word and cannot be used.`;
  return null;
}

/**
 * Generate unique subdomain alternatives when original is taken.
 * Returns up to 3 suggestions.
 */
export function suggestAlternatives(slug = "") {
  const words = slug.split("-").filter(Boolean);
  const suggestions = [
    `${slug}-1`,
    `${slug}-fc`,
    words.length > 2 ? words.slice(0, 3).join("-") : `${slug}-ng`,
  ];
  return [...new Set(suggestions)];
}

/**
 * Check the current hostname and return null (main site) or the subdomain string.
 * Works in browser.
 */
export function getSubdomain(hostname = window.location.hostname) {
  const root = "skor.africa";
  if (hostname === root || hostname === `www.${root}`) return null;
  if (!hostname.endsWith(`.${root}`)) return null;
  const sub = hostname.slice(0, hostname.length - root.length - 1);
  if (!sub || sub.includes(".")) return null;   // nested subdomains not supported
  return sub;
}