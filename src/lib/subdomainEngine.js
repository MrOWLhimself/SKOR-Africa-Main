// ─── Production Subdomain + Microsite Engine for SKÔR Africa ────────────────
//
// Purpose:
// - Resolve club.skor.africa and competition.skor.africa without scanning the whole DB.
// - Support custom domains for clubs and competitions.
// - Keep reserved words safe.
// - Provide one shared place for microsite URL + SEO helpers.

export const ROOT_DOMAIN = "skor.africa";

export const MAIN_HOSTS = new Set([
  ROOT_DOMAIN,
  `www.${ROOT_DOMAIN}`,
  "localhost",
  "127.0.0.1",
]);

export const RESERVED_SUBDOMAINS = new Set([
  "admin", "api", "app", "assets", "auth", "blog", "cdn", "club", "clubs",
  "competition", "competitions", "dashboard", "discover", "docs", "fan-zone",
  "fans", "help", "images", "login", "mail", "match", "match-centre", "media",
  "news", "newsroom", "player", "players", "pricing", "rankings", "register",
  "root", "scout", "season", "settings", "skor", "static", "status", "support",
  "team", "teams", "tournament", "tournaments", "wallet", "www",
]);

export function normalizeSubdomain(value = "") {
  return String(value || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9-]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/(^-|-$)/g, "")
    .slice(0, 63);
}

export function isReservedSubdomain(value = "") {
  return RESERVED_SUBDOMAINS.has(normalizeSubdomain(value));
}

export function validateProductionSubdomain(value = "") {
  const subdomain = normalizeSubdomain(value);
  if (!subdomain) return "Subdomain is required.";
  if (subdomain.length < 2) return "Subdomain must be at least 2 characters.";
  if (subdomain.length > 63) return "Subdomain must be 63 characters or fewer.";
  if (!/^[a-z0-9][a-z0-9-]*[a-z0-9]$/.test(subdomain)) {
    return "Use lowercase letters, numbers and hyphens only. Do not start or end with a hyphen.";
  }
  if (/^[0-9]+$/.test(subdomain)) return "Subdomain must contain at least one letter.";
  if (isReservedSubdomain(subdomain)) return `"${subdomain}" is reserved.`;
  return null;
}


export function normalizeCustomDomain(value = "") {
  let host=String(value||"").trim().toLowerCase().replace(/^https?:\/\//,"").split("/")[0].replace(/\.$/,"").replace(/^www\./,"");
  if(!host||host.length>253||host.includes(":")||host==="localhost"||/^\d{1,3}(?:\.\d{1,3}){3}$/.test(host)) return "";
  if(!/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(host)) return "";
  if(host===ROOT_DOMAIN||host.endsWith(`.${ROOT_DOMAIN}`)) return "";
  return host;
}
function verifiedCustomDomain(record) {
  return record?.custom_domain_status === "verified" || Boolean(record?.custom_domain_verified_at);
}

export function classifyHostname(hostname = "") {
  const host = String(hostname || "").toLowerCase().replace(/:\d+$/, "");
  if (!host) return { type: "main", hostname: host };

  if (MAIN_HOSTS.has(host)) return { type: "main", hostname: host };

  if (host.endsWith(`.${ROOT_DOMAIN}`)) {
    const subdomain = host.slice(0, host.length - ROOT_DOMAIN.length - 1);
    if (!subdomain || subdomain.includes(".")) {
      return { type: "invalid-subdomain", hostname: host, subdomain };
    }
    if (isReservedSubdomain(subdomain)) {
      return { type: "main", hostname: host, subdomain };
    }
    return { type: "subdomain", hostname: host, subdomain };
  }

  return { type: "custom-domain", hostname: host };
}

async function first(entity, filter) {
  if (!entity?.filter) return null;
  const rows = await entity.filter(filter, "", 1).catch(() => []);
  return rows?.[0] || null;
}

function publicValue(record, setting) {
  if (setting && setting.is_published === false) return false;
  if (record && record.is_public === false) return false;
  return true;
}

export async function resolveSkorSubdomain(skor, subdomain) {
  const slug = normalizeSubdomain(subdomain);
  if (!slug || isReservedSubdomain(slug)) {
    return { status: "not_found", subdomain: slug };
  }

  const [
    competitionBySubdomain,
    competitionBySlug,
    clubSetting,
    clubBySubdomain,
    clubBySlug,
  ] = await Promise.all([
    first(skor.entities.Competition, { subdomain: slug }),
    first(skor.entities.Competition, { slug }),
    first(skor.entities.ClubSiteSetting, { subdomain: slug }),
    first(skor.entities.Club, { subdomain: slug }),
    first(skor.entities.Club, { slug }),
  ]);

  const competition = competitionBySubdomain || competitionBySlug;
  if (competition) {
    if (!verifiedCustomDomain(competition)) return { status:"unverified",type:"competition",hostname:host };
    return {
      status: publicValue(competition) ? "ok" : "private",
      type: "competition",
      subdomain: slug,
      record: competition,
      canonicalSlug: competition.subdomain || competition.slug || slug,
    };
  }

  if (clubSetting?.club_id) {
    if (!verifiedCustomDomain(clubSetting)) return { status:"unverified",type:"club",hostname:host };
    const club = await first(skor.entities.Club, { id: clubSetting.club_id });
    if (club) {
      return {
        status: publicValue(club, clubSetting) ? "ok" : "private",
        type: "club",
        subdomain: slug,
        record: club,
        setting: clubSetting,
        canonicalSlug: club.id,
      };
    }
  }

  const club = clubBySubdomain || clubBySlug;
  if (club) {
    return {
      status: publicValue(club) ? "ok" : "private",
      type: "club",
      subdomain: slug,
      record: club,
      canonicalSlug: club.id,
    };
  }

  return { status: "not_found", subdomain: slug };
}

export async function resolveSkorCustomDomain(skor, hostname) {
  const host = normalizeCustomDomain(hostname);
  if (!host) return { status: "not_found", hostname: host };

  const [clubSetting, competition] = await Promise.all([
    first(skor.entities.ClubSiteSetting, { custom_domain: host }),
    first(skor.entities.Competition, { custom_domain: host }),
  ]);

  if (competition) {
    if (!verifiedCustomDomain(competition)) return { status:"unverified",type:"competition",hostname:host };
    return {
      status: publicValue(competition) ? "ok" : "private",
      type: "competition",
      hostname: host,
      record: competition,
      canonicalSlug: competition.subdomain || competition.slug || competition.id,
    };
  }

  if (clubSetting?.club_id) {
    if (!verifiedCustomDomain(clubSetting)) return { status:"unverified",type:"club",hostname:host };
    const club = await first(skor.entities.Club, { id: clubSetting.club_id });
    if (club) {
      return {
        status: publicValue(club, clubSetting) ? "ok" : "private",
        type: "club",
        hostname: host,
        record: club,
        setting: clubSetting,
        canonicalSlug: club.id,
      };
    }
  }

  return { status: "not_found", hostname: host };
}

export function micrositeUrl(type, record, setting) {
  const sub = type === "club"
    ? (setting?.subdomain || record?.subdomain || record?.slug)
    : (record?.subdomain || record?.slug);
  if (sub) return `https://${normalizeSubdomain(sub)}.${ROOT_DOMAIN}`;
  const custom=(setting?.custom_domain&&verifiedCustomDomain(setting)?setting.custom_domain:(record?.custom_domain&&verifiedCustomDomain(record)?record.custom_domain:""));
  if (custom) return `https://${normalizeCustomDomain(custom)}`;
  return `https://${ROOT_DOMAIN}`;
}

export function setMicrositeMeta({ title, description, image, url, type = "website" }) {
  if (typeof document === "undefined") return;
  if (title) document.title = title;

  const set = (key, value, attr = key.startsWith("og:") || key.startsWith("twitter:") ? "property" : "name") => {
    if (!value) return;
    let el = document.querySelector(`meta[${attr}="${key}"]`);
    if (!el) {
      el = document.createElement("meta");
      el.setAttribute(attr, key);
      document.head.appendChild(el);
    }
    el.setAttribute("content", String(value));
  };

  set("description", description);
  set("og:title", title);
  set("og:description", description);
  set("og:type", type);
  set("og:url", url);
  set("og:image", image);
  set("twitter:card", image ? "summary_large_image" : "summary");
  set("twitter:title", title);
  set("twitter:description", description);
  set("twitter:image", image);

  let canonical = document.querySelector('link[rel="canonical"]');
  if (!canonical && url) {
    canonical = document.createElement("link");
    canonical.setAttribute("rel", "canonical");
    document.head.appendChild(canonical);
  }
  if (canonical && url) canonical.setAttribute("href", url);
}
