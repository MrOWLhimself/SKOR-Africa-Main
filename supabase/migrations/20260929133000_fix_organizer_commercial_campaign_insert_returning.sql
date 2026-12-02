-- A newly inserted campaign must be visible to its creator for PostgREST
-- INSERT ... RETURNING. The lookup helper cannot see the new row yet.
drop policy if exists commercial_campaign_manager_all on public.commercial_campaigns;
create policy commercial_campaign_manager_all on public.commercial_campaigns
for all to authenticated
using (created_by = (select auth.uid()) or private.can_manage_commercial_campaign(id))
with check (
  private.current_user_is_admin()
  or (competition_id is not null and private.can_manage_competition(competition_id))
);
