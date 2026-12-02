-- Complete the person -> public profile -> tournament player chain.
-- Existing person ids remain canonical. New unresolved rows pass through the
-- platform identity resolver, which creates provisional identities and queues
-- same-name candidates for human review rather than merging on name alone.
insert into public.player_profiles (
  full_name, primary_position, nationality, photo_url, current_team,
  sport_person_id, public_slug, is_public, verification_status, profile_completeness
)
select distinct on (tp.sport_person_id)
  tp.display_name, tp.position, tp.nationality, tp.photo_url, team.name,
  tp.sport_person_id,
  private.player_profile_slug(tp.display_name, tp.sport_person_id::text),
  true, 'unverified', 10
from public.tournament_players tp
left join public.teams team on team.id = tp.team_id
where tp.profile_id is null
  and tp.sport_person_id is not null
  and not exists (
    select 1 from public.player_profiles profile
    where profile.sport_person_id = tp.sport_person_id
  )
order by tp.sport_person_id, tp.created_at nulls last, tp.id;

update public.tournament_players tp
set profile_id = profile.id,
    identity_status = case when tp.identity_status = 'verified' then 'verified' else 'linked' end,
    identity_confidence = coalesce(tp.identity_confidence, 1),
    identity_resolution_method = coalesce(tp.identity_resolution_method, 'existing_person_profile_repair'),
    identity_resolved_at = coalesce(tp.identity_resolved_at, now())
from public.player_profiles profile
where tp.profile_id is null
  and tp.sport_person_id = profile.sport_person_id;

do $repair$
declare player_row record;
begin
  for player_row in
    select id from public.tournament_players
    where profile_id is null and sport_person_id is null
    order by created_at nulls last, id
  loop
    begin
      perform private.resolve_tournament_player_identity(player_row.id, true, null, null);
    exception when others then
      insert into public.player_identity_audit_log (
        tournament_player_id, action, method, confidence, evidence
      ) values (
        player_row.id, 'repair_failed', 'v71_12_2_batch_repair', 0,
        jsonb_build_object('sqlstate', sqlstate, 'message', sqlerrm)
      );
    end;
  end loop;
end
$repair$;
