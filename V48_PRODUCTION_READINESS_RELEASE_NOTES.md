# Reliability release 74.6.339
This release corrects coach signup and role sync, restricts WhatsApp sending to administrators, allows same-origin camera/location access, and adds award withdrawal with retained audit history. Awarded results are labelled in match-page result cards and separated from on-field goals in the goal summary.

Club OS links staff access and coach requests to the main club dashboard. Notification polling pauses in the background and slows after errors. The existing unread index is retained; two notification policies evaluate the user identity once per statement.

Two migrations apply RLS-aware public views, explicit search paths and narrower anonymous RPC grants. Supabase edge functions backend_gateway and auth-onboarding-v50-1 require deployment with JWT verification enabled.

The SEO audit's whitespace-sensitive false positive is corrected. Canonical mappings were already present.

Deployment: back up the current hosting files, upload the complete dist including .htaccess, retain previous hashed assets during the transition, and verify release.json. Database migrations have been applied to the connected project. Do not rerun them manually. Keep a backup of the previous frontend for rollback; additive database changes remain compatible with earlier frontend builds.

Validation and remaining operational checks are in RELEASE-339-READINESS.md. Passing source audits does not certify all permissions, load capacity or payment integrations.
