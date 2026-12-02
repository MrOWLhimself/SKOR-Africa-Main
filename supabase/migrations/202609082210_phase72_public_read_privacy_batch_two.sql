begin;

drop policy if exists game_predictions_public_read on public.game_predictions;
drop policy if exists prediction_challenges_public_read on public.prediction_challenges;
drop policy if exists tournament_referees_public_read on public.tournament_referees;

revoke select on public.game_predictions from anon;
revoke select on public.prediction_challenges from anon;
revoke select on public.tournament_referees from anon;

drop policy if exists tournament_referees_authorized_read on public.tournament_referees;
create policy tournament_referees_authorized_read
on public.tournament_referees for select to authenticated
using (
  created_by = (select auth.uid())
  or private.can_manage_tournament(tournament_id)
  or (select private.current_user_is_admin())
);

commit;
