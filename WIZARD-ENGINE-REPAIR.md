# Competition wizard backend repair

Applied live on 20 October 2026. The finalization RPC was present and executable by authenticated users, but called attach_sport_engine with five arguments while the installed signature accepts four. Removed the obsolete fifth argument from the competition and tournament calls, preserving authentication, ownership checks and execute grants. Reloaded the API schema cache.

Read-only verification confirms both repaired calls resolve to the installed signature, old calls are absent, authentication and ownership checks remain present, anonymous execute remains disabled, and the saved draft remains incomplete. A workflow test against the real draft was blocked by automatic approval review and was not run. The user should retry the wizard to verify the full creation flow. No frontend upload is needed for this database repair.
