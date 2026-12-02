# v265: real sponsor measurement (includes v264 player contact privacy)

Problem (TASFUED Fresher's Cup 7.0, Midas Street Food, title sponsor):
- Season summary showed ₦9,000,000; the sponsor record says ₦500,000. The summary multiplied the package by the number of
  metric rows (500,000 x 18). Fixed in the database (now ₦500,000).
- "534 impressions / 862 engagements / 0 clicks" were not measured. The organiser's browser added +1 "impression" and
  +1/+5 "engagements" (+₦250/₦1,000 "value") each time a match event was recorded. No sponsor placement tracked views,
  and the banner's WhatsApp/website buttons had no click tracking.

Database (applied live, 20261118110000_sponsor_tracking_fix.sql):
- Generated rows relabelled live_event_estimate; excluded from impressions, engagements, clicks and value
  (still visible as estimated_live_events).
- skor_track_sponsor: impressions, daily reach and website/WhatsApp clicks per sponsor, placement and day.
- Organiser sponsor report leaves the estimates out.

App:
- Impressions (half on screen for 1 second, once per page per session, bots ignored) on: competition splash, title name,
  overview banner, competition site partner strip, match scoreboard.
- Clicks on the banner's WhatsApp/website buttons. A WhatsApp link is now labelled "Chat on WhatsApp".
- Match events no longer write sponsor metrics.
