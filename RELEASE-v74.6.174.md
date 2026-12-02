# v74.6.174 registration repair

Live database: added nullable text fields clubs.short_name and clubs.sport through migration add_club_registration_short_name_and_sport, then requested PostgREST schema reload. Verified both columns exist. No existing club values changed.

Frontend: registration drafts serialize photo ArrayBuffer data before IndexedDB storage, then reconstruct a File after reload. Existing File-based drafts remain readable. This avoids browser-backed blob persistence in the email verification flow. Deploy the Hostinger ZIP contents to activate it.

Validation: six registration unit tests passed, including exact photo byte/name/type preservation through structured cloning. Full production build and required audits passed. Not yet verified on the affected phones or with a new live registration.

Operations: Supabase restart completed. SQL queries recovered. Latest session check: 32 sessions, two active, zero blocked. Recovery does not establish the original outage cause or guarantee it cannot recur.
