# Archived backend code (do not deploy)

`legacy-src-supabase/` is the old `src/supabase/` folder. It was moved here on 2026-11-01.

- These are outdated "Phase 4" versions of several Edge Functions.
- The old match functions decide who is an admin from `user_metadata.role`, which any logged-in user can edit. **Never deploy them.**
- Production runs the newer versions, which check roles in the `app_users` table. That was confirmed against the live project on 2026-11-01.
- The Supabase CLI deploys only from `supabase/functions/`, so nothing in this folder can be deployed by accident.

To refresh `supabase/functions/` with exactly what is live, run:

    supabase functions download --project-ref cqnvtzzenifzeojeotcx --use-api
