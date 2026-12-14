# Release 356 (74.6.356): brand social links

- The official SKOR Africa accounts (Instagram, Facebook, YouTube and LinkedIn) now appear as icons in the main site footer and in the newsroom footer.
- The same accounts are added as schema.org `sameAs` on the site Organization (index.html), on the newsroom NewsMediaOrganization, on the article publisher and in the crawler view (seo-render.php). This lets Google connect the site to its social profiles in the knowledge panel.
- The X account is not included yet; it will be added once the handle is confirmed.
- A single source of truth lives in `src/lib/brand.js`.

Includes everything from v353, v354 and v355.
