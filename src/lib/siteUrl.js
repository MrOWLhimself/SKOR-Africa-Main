export const SITE_ORIGIN = "https://skor.africa";

export const CANONICAL_ALIASES = {
  "/competition/gatig-2026": "/gatig",
  "/competition/nuga-unical-2026": "/nuga28",
  "/competition/eko-2026": "/eko2026",
};

function cleanPath(pathname = "/") {
  let path = String(pathname || "/").trim();
  try {
    if (/^https?:\/\//i.test(path)) {
      const u = new URL(path);
      path = `${u.pathname}${u.search || ""}`;
    }
  } catch (error) { console.warn('[SKOR recovery] src/lib/siteUrl.js', error); }
  const [rawPath, search = ""] = path.split("?");
  let p = `/${String(rawPath || "/").replace(/^\/+/, "")}`.replace(/\/{2,}/g, "/");
  if (p.length > 1) p = p.replace(/\/+$/, "");
  const alias = CANONICAL_ALIASES[p];
  if (alias) p = alias;
  return { pathname: p || "/", search: search ? `?${search}` : "" };
}

export function canonicalPath(pathname = "/") {
  return cleanPath(pathname).pathname;
}

export function canonicalUrl(value = "/") {
  const { pathname, search } = cleanPath(value);
  // Known canonical aliases never inherit query strings.
  const isAliasInput = Object.prototype.hasOwnProperty.call(
    CANONICAL_ALIASES,
    String(value || "").split("?")[0].replace(/^https?:\/\/(?:www\.)?skor\.africa/i, "").replace(/\/+$/, "") || "/"
  );
  return `${SITE_ORIGIN}${pathname === "/" ? "/" : pathname}${isAliasInput ? "" : search}`;
}

export function absoluteAssetUrl(value) {
  if (!value) return `${SITE_ORIGIN}/icon-512.png`;
  try {
    const u = new URL(String(value), `${SITE_ORIGIN}/`);
    if (u.protocol !== "https:") return `${SITE_ORIGIN}/icon-512.png`;
    if (u.hostname === "www.skor.africa") u.hostname = "skor.africa";
    return u.toString();
  } catch {
    return `${SITE_ORIGIN}/icon-512.png`;
  }
}
