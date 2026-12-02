# Release v74.6.184 (2026-11-01)

## Analytics: real visitor countries
- Countries showed "Unknown" for every visit: the analytics function only read the `cf-ipcountry` header, which Supabase does not pass through.
- `public_analytics` v20 (deployed): country now comes from a geo header when present, otherwise the device time zone (542 zones mapped; e.g. Africa/Lagos = Nigeria), otherwise a specific browser-language region (generic en-US / en-GB ignored). Verified: a Lagos-time phone visit stored as Nigeria.
- Tracker sends the device time zone and language with page views and events.
- Analytics page: note that countries are recorded from 1 Nov 2026 (earlier visits stay Unknown); the Top Cities panel is hidden while it only contains Unknown (city needs IP location, which this setup does not have).

## Admin audit fixes
- Shared data client: requests for more than 1,000 rows now read page by page. Previously every `list(..., 5000)` stopped at 1,000 rows (e.g. Platform Stats showed 1,000 players instead of 6,457; 37 call sites affected across the app).
- Security: `platform_configs` is publicly readable, and the Player Repair page offered to save the Anthropic and Paystack secret keys into it. The form is replaced by instructions to use Supabase Edge Function secrets, and the database now rejects secret-like key names. (No secrets were stored there.)
- Player career totals (goals, assists, appearances, cards) on player profiles were all 0: now kept automatically as the sum of competition registrations; back-filled (460 players with goals, 1,319 with appearances). Command Center top scorers and Rankings Hall now have data.
- Rankings Hall read `career_goals` from the `players` table, which has no stats columns: now reads player profiles.
- Checked against the live database: 52 tables, their columns and 10 admin functions used by 42 admin pages; analytics data function for all ranges (0.6-2.6 s); commercial console, platform health and identity review queues all run.

Service worker release: v74.6.200.
