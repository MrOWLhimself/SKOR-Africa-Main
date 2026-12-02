# SKOR Africa v284: sitemap and "Try again" fixes

- Service worker no longer answers requests for server files (.xml, .php, .txt, .json, feeds). Opening
  /news-sitemap.xml or /sitemap.xml in a browser that has SKOR installed used to load the app shell, and the router
  treated "news-sitemap.xml" as an institution page, which failed to load.
- Institution pages: the "Try again" button crashed ("n.reload is not a function") because it called
  location.reload() on React Router's location object. It now reloads the page.
- The console note "Banner not shown: beforeinstallpromptevent.preventDefault() called" is expected: SKOR holds the
  install prompt and offers it from its own install sheet.
