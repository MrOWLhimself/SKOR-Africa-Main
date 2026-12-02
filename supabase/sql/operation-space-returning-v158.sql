-- INSERT ... RETURNING applies SELECT RLS before a STABLE lookup helper can
-- see the newly inserted row. Creators are already authorized by the helper;
-- evaluate that same ownership rule directly on the returned row.
-- The existing source-scoped INSERT policy is intentionally unchanged.
alter policy competition_operation_spaces_select
on public.competition_operation_spaces
to authenticated
using (created_by = (select auth.uid()) or private.can_manage_operation_space(id));
