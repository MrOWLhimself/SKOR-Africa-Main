# Telegram chat and channel update

## Live changes

The bot now opens on a compact matchday desk: Today, Live scores, Competitions, My follows, Alert settings and More. Club, athlete, trial, news and archive links sit under More. WAUG is no longer promoted on the home menu or a special welcome flow. Existing Games records and subscribers are preserved.

Both bot routers and the command menu were deployed. Telegram confirmed the v41 webhook, thirteen commands, no pending updates and no webhook error. The chat remains native Telegram: layout, type and colors are controlled by the Telegram client.

A channel outbox now captures new kickoff, goal and full-time transitions on published tournaments (excluding WAUG mirror events). The channel worker runs once per minute with credential authentication, row locking, publication checks, bounded retries and sent receipts. Unique event keys prevent repeated database updates from adding duplicate jobs. Telegram does not support idempotent sendMessage calls, so a lost response or failed receipt write can still cause a duplicate on retry.

## Required connection

No channel ID was configured in the server environment or database. In a private bot chat, a linked SKOR platform administrator must send /channel and forward a post from the existing SKOR channel, or provide its @username or numeric ID. The bot verifies channel type, its administrator status and Post messages permission before enabling delivery. The invite URL alone cannot be resolved by the Bot API.

Until connected, automatic posting is disabled. No historical match backfill or test announcement was sent. Channel status is available through /channel and the admin setup endpoint.

## Validation

Six focused unit tests passed: home navigation, match cards, content escaping, channel permission checks, unauthorized connection rejection and retry classification. Existing bot navigation, edition pagination, old-router forwarding and webhook-secret tests passed with Telegram calls mocked. All four deployed function entrypoints compiled. Live metadata checks confirmed RLS on both new tables, service-only claim execution and the active minute schedule. Live post delivery still requires the channel connection and a new match event.

## Deployment files

- supabase/sql/telegram-channel-v154.sql
- supabase/sql/telegram-channel-schedule-v154.sql
- supabase/functions/telegram-bot-v41 (all modules)
- supabase/functions/telegram-bot
- supabase/functions/telegram-ui-setup-v41
- supabase/functions/telegram-channel-worker

These backend changes are already deployed. No Hostinger dist upload is needed for them. Source frontend remains v74.6.153.
