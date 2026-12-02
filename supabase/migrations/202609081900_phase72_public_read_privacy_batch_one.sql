begin;

drop view if exists public.public_poll_vote_activity;
drop view if exists public.public_tournament_follower_counts;

create or replace function public.get_public_poll_vote_activity(
  p_tournament_id text,
  p_limit integer default 10000
)
returns table (
  id text,
  poll_id text,
  tournament_id text,
  selected_ids jsonb,
  created_at timestamptz
)
language plpgsql
security definer
set search_path = ''
as $$
begin
  if nullif(btrim(p_tournament_id), '') is null then
    raise exception 'Tournament ID is required';
  end if;

  return query
  select v.id, v.poll_id, v.tournament_id, v.selected_ids, v.created_at
  from public.poll_votes v
  where v.tournament_id = p_tournament_id
  order by v.created_at desc
  limit greatest(1, least(coalesce(p_limit, 10000), 10000));
end;
$$;

create or replace function public.get_public_tournament_follower_count(
  p_competition_id text,
  p_tournament_id text,
  p_game_id uuid
)
returns table (follower_count bigint)
language plpgsql
security definer
set search_path = ''
as $$
begin
  if nullif(btrim(p_competition_id), '') is null
     and nullif(btrim(p_tournament_id), '') is null
     and p_game_id is null then
    raise exception 'Competition, tournament, or game ID is required';
  end if;

  return query
  select count(*)::bigint
  from public.tournament_followers f
  where (p_competition_id is null or f.competition_id = p_competition_id)
    and (p_tournament_id is null or f.tournament_id = p_tournament_id)
    and (p_game_id is null or f.game_id = p_game_id);
end;
$$;

revoke all on function public.get_public_poll_vote_activity(text, integer) from public;
revoke all on function public.get_public_tournament_follower_count(text, text, uuid) from public;
grant execute on function public.get_public_poll_vote_activity(text, integer) to anon, authenticated, service_role;
grant execute on function public.get_public_tournament_follower_count(text, text, uuid) to anon, authenticated, service_role;

drop policy if exists club_claims_public_read on public.club_claims;
drop policy if exists match_result_verifications_public_read on public.match_result_verifications;
drop policy if exists poll_votes_public_read on public.poll_votes;
drop policy if exists scout_notes_public_read on public.scout_notes;
drop policy if exists single_match_followers_public_read on public.single_match_followers;
drop policy if exists tournament_followers_public_read on public.tournament_followers;
drop policy if exists tournament_moderators_public_read on public.tournament_moderators;

revoke select on public.club_claims from anon;
revoke select on public.match_result_verifications from anon;
revoke select on public.poll_votes from anon;
revoke select on public.scout_notes from anon;
revoke select on public.single_match_followers from anon;
revoke select on public.tournament_followers from anon;
revoke select on public.tournament_moderators from anon;

drop policy if exists poll_votes_authorized_read on public.poll_votes;
create policy poll_votes_authorized_read
on public.poll_votes for select to authenticated
using (
  user_id = (select auth.uid())::text
  or (tournament_id is not null and private.can_manage_tournament(tournament_id))
  or (select private.current_user_is_admin())
);

drop policy if exists scout_notes_authorized_read on public.scout_notes;
create policy scout_notes_authorized_read
on public.scout_notes for select to authenticated
using (
  created_by = (select auth.uid())
  or (select private.current_user_is_admin())
);

drop policy if exists single_match_followers_authorized_read on public.single_match_followers;
create policy single_match_followers_authorized_read
on public.single_match_followers for select to authenticated
using (
  user_id = (select auth.uid())::text
  or created_by = (select auth.uid())
  or exists (
    select 1 from public.single_match_events e
    where e.id = single_match_followers.event_id
      and e.created_by = (select auth.uid())
  )
  or (select private.current_user_is_admin())
);

drop policy if exists tournament_followers_authorized_read on public.tournament_followers;
create policy tournament_followers_authorized_read
on public.tournament_followers for select to authenticated
using (
  user_id = (select auth.uid())::text
  or (tournament_id is not null and private.can_manage_tournament(tournament_id))
  or (competition_id is not null and private.can_manage_competition(competition_id))
  or (select private.current_user_is_admin())
);

commit;
