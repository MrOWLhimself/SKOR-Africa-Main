# v74.6.168: Match news and competition featured images

Completed match reports now open with a news headline and a factual narrative, followed by structured goals, cards and substitutions. The writer uses approved recorded events and configured match periods. Missing scorer records and inconsistent or organizer-assigned timings are qualified. Own goals and administrative walkovers are handled separately from played goals.

The publisher uses the competition logo as its featured image, with the tournament logo as a fallback. Both supported image fields are populated. Articles without an available logo are blocked with an actionable upload message. Existing report links, publication status and original publication dates are retained during regeneration.

Newsroom, blog cards and article pages show these logos without cropping. Match news headlines appear below the featured logo on the article and newsroom lead card. Other editorial photography retains its existing layout.

The live publish-match-report-v2 function is version 6, with JWT verification, shared match edit authorization, completed/published result checks and match-review blocking checks preserved. No authorization policies or database functions were changed. Six existing published Freshers Cup automated reports were updated in place; their public readability was verified.

Validation: eight news-generation tests; actual newsroom, blog and article browser checks at 320, 390 and 1280 pixels; changed-page ESLint; complete production build and asset integrity/startup checks; anonymous article retrieval; unauthenticated publishing denied with HTTP 401.

Deployment: the backend and six existing articles are live. Upload the contents of skor-africa-v74.6.168-hostinger-dist.zip to deploy the frontend logo layout. The source ZIP includes the report publisher and its helper module.
