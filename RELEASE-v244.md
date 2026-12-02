# SKOR Africa v244: no more broken pages on slow networks after an upload

Problem: on a slow connection the service worker shows its saved copy of the site after 3 seconds. After a new upload that
copy points at JS files that no longer exist (404, "Failed to fetch dynamically imported module", e.g. SkorMatchDesk). The
v241 auto-reload got the same saved copy again, so it stopped and showed the error screen.

Fixes:
- When an old build file is missing, the app deletes the saved copies of the site and reloads, so the reload waits for the
  live site. This works whichever service worker version the phone is running.
- The service worker does the same clean-up as soon as it sees a missing build file.
- The 3-second shortcut on slow networks only uses a real saved copy of the site. It no longer shows the "You are offline"
  page while the network is slow but working. The offline page is only for a failed network.
- Only real web pages are saved as the site's start page.
- The error screen's "Reload page" button also clears the saved copies first.

Tested: site opened and saved by the service worker, new build swapped in, page loads slowed to 6 s, then opening the Live
Centre (a file that changed between builds). Result: one automatic reload, new build, Live Centre shown, no error screen.
