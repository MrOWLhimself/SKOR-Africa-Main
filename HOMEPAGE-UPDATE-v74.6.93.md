# Homepage update, v74.6.93

Keeps the SKOR charcoal, neon green and bold typography. Introduces published multi-sport Games, athlete and club discovery, clearer organiser and sponsor copy, newsroom imagery when a published cover is available, a permanent Telegram section and a browser installation section for desktop, Android and iOS.

Telegram uses the verified https://t.me/skorafrica_bot link as a fallback and refreshes through the shared Supabase client. The previous direct fetch used environment variables without the shared client's production fallback, so Telegram could disappear from the page.

PWA installation shares the browser's single-use install event across the homepage and global banner. Supported browsers open their native install prompt; others receive platform-specific instructions. Already installed apps display an installed state. The copy does not promise offline live scores.

Homepage hero labels follow the selected match status. Upcoming matches are filtered by the Lagos calendar date in both the public backend query and presentation. The backend migration has already been applied. The homepage does not change the status of old scheduled matches.

Checks: homepage date/status regression, statistics and public projection regression, competition sync audit, targeted ESLint and Vite build with asset integrity check. Local visual preview was unavailable because the cloud browser blocked access to the local preview address.

Upload the contents of the dist archive, including .htaccess and assets, to the Hostinger public directory. This package includes the preceding player statistics and duplicate leaderboard corrections.
