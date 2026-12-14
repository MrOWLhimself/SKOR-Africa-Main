# SKOR Africa Facebook and Instagram publishing

Implementation prepared on December 12, 2026. This update adds a Social publishing section to /admin/newsroom and a Social sharing tab to the standard article editor.

## Current deployment status

The database tables, publication trigger, save RPC and newsroom-social Edge Function are deployed to project cqnvtzzenifzeojeotcx. The frontend build is prepared, not uploaded to Hostinger. There are no connected accounts and no queued jobs. Meta credentials, account authorization and the worker schedule still need setup. No social posts have been sent.

## Frontend deployment

The Hostinger ZIP contains the built site files. Back up the current public_html before replacing files, preserve server secrets, and upload the build contents into the existing document root. The build is based on the v74.6.348 source used in this workspace, including the earlier newsroom editor and author-page fixes. If a newer frontend has been deployed elsewhere, merge the changed source files into that version and rebuild instead of replacing it with this older baseline.

The source patch ZIP contains changed source files, the database migration, Edge Function, schedule SQL and tests. The database migration is already applied on this project. Do not run it again there.

## Meta setup

Create or use a Meta developer app with Facebook Login for Business and the relevant Facebook Pages and Instagram publishing products. Configure this exact valid OAuth redirect URI:

https://cqnvtzzenifzeojeotcx.supabase.co/functions/v1/newsroom-social

Set the app domain to skor.africa and configure the required privacy policy and data-deletion information. Obtain the access level required for the accounts using the app. Developer-role accounts can be used for development testing; broader use can require Meta App Review and business verification. Permissions requested by this implementation:

- pages_show_list
- pages_read_engagement
- pages_manage_posts
- instagram_basic
- instagram_content_publish

The Instagram account must be a professional account linked to the Facebook Page for this implementation's Facebook Login flow. The person connecting needs permission to create Page content. A Meta Business Login configuration may be required depending on your app's setup; complete the app-specific login configuration before testing authorization.

## Server configuration

In Supabase Edge Function secrets, set the following. Do not paste secret values into the frontend or chat.

| Secret | Value |
| --- | --- |
| META_APP_ID | Meta developer app ID |
| META_APP_SECRET | Meta developer app secret |
| META_GRAPH_VERSION | v26.0 (default), or a supported version you have tested |
| SOCIAL_TOKEN_KEY | A base64-encoded random 32-byte AES key |
| SOCIAL_WORKER_SECRET | A separate random high-entropy secret for the scheduled worker |

Generate SOCIAL_TOKEN_KEY with a secure local tool such as `openssl rand -base64 32`. Generate a different value for SOCIAL_WORKER_SECRET. Store the identical worker secret in Supabase Vault under the name `social_worker_secret`. Keep the encryption key backed up securely; replacing it requires reconnecting accounts.

Run supabase/functions/newsroom-social/schedule.sql after secrets are configured and activation is authorized. It sets a one-minute delivery schedule using Vault. Each invocation handles one platform job; two accounts may take separate minutes. Without the Vault secret the schedule makes no request. The Edge Function must keep verify_jwt=false because its OAuth callback is public, while all other operations perform their own authentication. The worker requires SOCIAL_WORKER_SECRET; account operations require a verified Supabase user and a newsroom role.

## Connect and activate

Open /admin/newsroom?section=social as a newsroom publisher. Click Connect Facebook and Instagram, authorize Meta, and choose the SKOR Africa Page. Tokens stay encrypted on the server. Connecting leaves publishing and automatic sharing off. Enable publishing for the desired accounts, then enable automatic sharing of new articles if wanted.

Before the first real delivery, preview the chosen article and explicitly approve the test post. A production worker probe was blocked by automatic approval review because it could send queued posts; all delivery testing performed so far used local simulations.

## Editor workflow

The standard editor offers account defaults, share when published, or do not share per platform. Captions are editable. Instagram can use a separate public JPEG image URL; otherwise it uses the featured image. Facebook uses a link post and the article's link-preview image. The Instagram preview requires a public JPEG supported by Meta, up to 8 MB with an aspect ratio between 4:5 and 1.91:1. Meta validates the actual media; an invalid image produces a failed job without stopping Facebook.

Publication from the dashboard or direct backend writes triggers the same queue. Drafts do not enqueue. Scheduled articles enqueue when their status changes to Published. Updates to Published stories do not repost. Existing stories are not backfilled when accounts are connected. Games-specific editor forms retain their existing authorization/save flow and use account defaults when the underlying blog post becomes Published.

## Delivery and recovery

Recent deliveries show queued, processing, waiting, published, failed, uncertain or cancelled. Successful responses store the remote ID and a link where available. Failed jobs have a Retry control. Retry after correcting the account or media issue. Account changes cancel pending jobs for the old account when processed. Unpublishing cancels queued or waiting jobs, but cannot retract a request already in flight or a post already published.

Explicit transient Meta errors retry with backoff. Network timeouts during publishing and interrupted workers become uncertain and are never automatically resent. Check the social account before an operator resolves an uncertain job. There is deliberately no one-click resend for uncertain jobs in this first version. Reconnecting an expired/revoked account is available through the connection flow.

## Validation

- Full production build and its required repository checks passed.
- Seven local worker tests cover authentication, successful publishing, no duplicate reprocessing, transient rejection, uncertain delivery, disconnection and Instagram processing/permalink behavior.
- Local PostgreSQL-compatible tests cover the queue trigger, atomic preferences, duplicate prevention, cancellation, exclusive claiming and permission restrictions.
- Production read-only checks confirmed anonymous callers cannot invoke the social-save RPC, browser users cannot read the token table, and no accounts or jobs exist.
- Live Meta authorization and publication are not tested until credentials and accounts are available.

Run worker tests from the source root: `node --test tests/unit/newsroomSocialWorker.test.mjs`. The queue test uses the separate social-test-tools package: run `npm ci` in that folder, then `node queue-test.mjs` with the sibling source directory present.

Official references: https://developers.facebook.com/docs/graph-api/reference/page/feed/ and https://developers.facebook.com/documentation/instagram-platform/content-publishing
