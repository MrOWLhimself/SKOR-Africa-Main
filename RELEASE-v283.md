# SKOR Africa v283: Street Set becomes SKOR Ballers

- New name: SKOR Ballers, with three levels: Ballers (free, any group), Ballers Stars (celebrity, influencer, charity
  and media games; verified) and Ballers Elite (ex-pros, executives, private member groups; verified).
- New landing page at /ballers: hero with a pitchside preview, live totals, the story ("the best game of your week
  deserves a scoreboard"), how it works in 4 steps, an example Sunday timeline, the 9 awards, the three levels with
  apply buttons (Contact form subjects "Ballers Stars" / "Ballers Elite"), the group directory with level filters,
  FAQ (with FAQ schema) and a final call to action.
- Group pages at /ballers/:slug show the level badge (Stars / Elite / Verified). SKOR admins see a control on the
  group page to set the level, verified badge and featured placement. Featured and Stars/Elite groups list first.
- "King of the Set" is now "King of the Pitch". Invite links and WhatsApp messages use /ballers.
- Old /street and /street/:slug links keep working (redirect / same page).
- Menu, SEO render, sitemap and llms.txt updated.

## Database (run in the SQL editor)
- 20261118350000_skor_ballers_tiers.sql: tier, verified and featured on street_sets; street_list_sets returns them;
  skor_ballers_badge, skor_ballers_set_tier (admins), skor_ballers_stats.
