# Competition Operations permission hotfix

Applied the database migration `operation_space_returning_visibility_v158` to fix a 403 during the organizer's existing `INSERT ... RETURNING` workspace creation request.

The SELECT policy previously called a STABLE helper which looked up the newly inserted row before that row was visible to the helper's snapshot. The policy now evaluates the existing creator ownership rule directly on the returned row, then retains the existing management helper for delegated access. The source-scoped INSERT policy is unchanged. No frontend deployment is required for this database fix.

An isolated temporary-table test reproduced the original denial and verified the deployed SELECT predicate permits the creator's inserted row, rejects a forged creator, and hides rows from unrelated accounts. No real workspace records were created by the test.
