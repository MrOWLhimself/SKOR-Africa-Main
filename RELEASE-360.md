# Release 360 (74.6.360): crawlers get real files

- `.htaccess` sent every request from social crawlers (facebookexternalhit, WhatsApp, X, LinkedIn...) to `social-meta.php`, and every request from search crawlers (Googlebot, Bingbot...) to `seo-render.php`, including requests for real files such as images.
- Effect:
  - Instagram fetched the cover image of the DSL and IHFL stories and got an HTML page, so Meta refused the post (error 9004).
  - Google Images received a summary page instead of the site's own images.
- Fix: both rules now skip any path that is a real file (`RewriteCond %{REQUEST_FILENAME} !-f`), so images, PDFs and other static files are served as-is. Page URLs still get the server-rendered summaries.

Includes everything from v353 to v359.
