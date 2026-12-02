# v74.6.169: Consistent competition audience and sponsor analytics

The overall report includes the competition public page, all linked tournaments and their match pages. Tournament analytics opens at this overall scope; organizers can select a single edition. The overall page-view breakdown shows competition, tournament and match visits separately. The edition table includes the shared competition-page row so its page counts reconcile with the total.

Stored tournament slug URLs and canonical match URLs now resolve to their edition or fixture even when the historic entity ID was missing. Matching uses exact stored IDs/slugs or recognized URL paths, not text search or invented visits. Client tracking also records these routes correctly. Each page-view row counts once. Overall browser visitors and sessions are deduplicated across pages; they are not calculated by adding each page's unique counts. Tournament tab openings stay separate.

Sponsor audience figures use the same audience aggregator. Qualified advertising events now supply both campaign and sponsor delivery metrics. Older sponsor records are preserved separately and never added to tracked advertising. Ad sessions are distinct ad-session hashes, separate from audience sessions. Campaign and sponsor reporting default to 30 days, with 7/30/90/365-day and all-time controls. The audience and sponsor date controls within competition analytics stay synchronized.

Published snapshots retain their existing figures and publication dates. New snapshots use the corrected audience and ad sources and include the page-type breakdown. No snapshots, page-view records, ad-event records, payments or campaign delivery settings were changed by this release.

Backend deployment: private.competition_audience_report_v2 and public.build_competition_sponsor_report_v1 were updated. The public audience wrapper remains an invoker. Existing management authorization, security-definer status and ACLs were verified unchanged. Cross-competition edition/sponsor requests and unauthenticated requests were rejected in verification. Source SQL and transactional verification are in supabase/sql.

At 09:22 Lagos on 23 October 2026, Freshers Cup's rolling 30-day report showed 3,898 page views: 1,590 competition, 1,638 tournament and 670 match views. The two editions accounted for 2,274 and 34 visits respectively, in addition to the shared competition page. Advertising showed 1,692 qualified impressions, 21 clicks and 704 ad sessions. These are measurements at that check, not fixed display values.

Validation: live reconciliation over five date ranges; page-type, edition and daily sums; sponsor audience parity; campaign advertising parity; access-denial checks; four route attribution tests; actual audience, sponsor, campaign and modal browser layouts at 320/390/1280 pixels; changed-file ESLint; complete production build; asset and startup checks.

Deploy the contents of skor-africa-v74.6.169-hostinger-dist.zip to apply the frontend scope, controls, breakdowns and route-tracking fixes. The reporting backend is already live. All v74.6.168 match-news changes remain included.
