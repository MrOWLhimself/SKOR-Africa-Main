# V19 live backend

The following backend changes were deployed to Supabase project `cqnvtzzenifzeojeotcx` during the V19 build.

Migration:
- `media_marketplace_contributors_commercial_v19`

Edge Functions:
- `media-commerce-control` v2, JWT required
- `media-marketplace-public` v1, public checkout/list/verify endpoint with server-side Paystack enforcement when `PAYSTACK_SECRET_KEY` is configured

The migration adds marketplace products/orders/items/downloads, contributor profiles/roles/assignments/submissions/earnings, social account/post/metric snapshots, commercial events and commercial report snapshots.

Paid marketplace checkout requires `PAYSTACK_SECRET_KEY` in Supabase Edge Function secrets. Without it, paid products remain configured but checkout returns a clear `PAYSTACK_NOT_CONFIGURED` response instead of releasing the file.
