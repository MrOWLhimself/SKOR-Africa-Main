create or replace function public.resolve_player_identity_review(
  p_review_id uuid,
  p_approve boolean,
  p_note text default null
)
returns jsonb
language plpgsql
security definer
set search_path=public,private,pg_catalog
as $$
declare
  q public.sport_identity_review_queue%rowtype;
  tp public.tournament_players%rowtype;
  candidate_person uuid;
  old_person uuid;
  old_profile text;
begin
  select * into q from public.sport_identity_review_queue where id=p_review_id for update;
  if q.id is null then raise exception 'Review item not found'; end if;
  if not ((select private.current_user_is_admin()) or (q.tournament_id is not null and private.can_manage_tournament(q.tournament_id))) then
    raise exception 'Identity review access required';
  end if;
  if q.status<>'pending' then
    return jsonb_build_object('success',false,'error','Review already resolved','status',q.status);
  end if;

  select * into tp from public.tournament_players where id=q.source_id for update;
  if tp.id is null then raise exception 'Tournament player no longer exists'; end if;

  if not p_approve then
    update public.sport_identity_review_queue
    set status='rejected',updated_at=now(),metadata=metadata||jsonb_build_object('resolution_note',p_note,'resolved_by',auth.uid())
    where id=q.id;
    return jsonb_build_object('success',true,'status','rejected','source_id',q.source_id);
  end if;

  if q.candidate_profile_id is null then raise exception 'No candidate profile selected'; end if;
  select sport_person_id into candidate_person from public.player_profiles where id=q.candidate_profile_id;
  if candidate_person is null then raise exception 'Candidate profile has no canonical sport person'; end if;

  old_person:=tp.sport_person_id;
  old_profile:=tp.profile_id;

  update public.tournament_players
  set profile_id=q.candidate_profile_id,sport_person_id=candidate_person,
      identity_status='verified',identity_confidence=1,
      identity_resolution_method='human_review_merge',identity_resolved_at=now()
  where id=tp.id;

  update public.player_match_records
  set profile_id=q.candidate_profile_id,updated_at=now()
  where tournament_player_id=tp.id;

  update public.match_events
  set profile_id=q.candidate_profile_id
  where player_id=tp.id and (profile_id is null or profile_id=old_profile);

  update public.match_player_awards
  set profile_id=q.candidate_profile_id,person_id=candidate_person,updated_at=now()
  where tournament_player_id=tp.id;

  insert into public.sport_identity_links(entity_type,person_id,source_table,source_id,confidence,link_status,metadata)
  values('person',candidate_person,'tournament_players',tp.id,1,'verified',
    jsonb_build_object('method','human_review_merge','review_id',q.id,'note',p_note,'previous_person_id',old_person,'previous_profile_id',old_profile))
  on conflict(source_table,source_id) do update
  set person_id=excluded.person_id,confidence=1,link_status='verified',metadata=excluded.metadata;

  insert into public.player_identity_audit_log(
    tournament_player_id,old_profile_id,new_profile_id,old_person_id,new_person_id,
    action,method,confidence,evidence,performed_by
  ) values(
    tp.id,old_profile,q.candidate_profile_id,old_person,candidate_person,
    'merged','human_review_merge',1,jsonb_build_object('review_id',q.id,'note',p_note),auth.uid()
  );

  update public.sport_identity_review_queue
  set status=case when id=q.id then 'approved' else 'superseded' end,
      updated_at=now(),metadata=metadata||jsonb_build_object('resolution_note',p_note,'resolved_by',auth.uid(),'selected_review_id',q.id)
  where source_table=q.source_table and source_id=q.source_id and status='pending';

  if old_profile is not null and old_profile<>q.candidate_profile_id
     and not exists(select 1 from public.tournament_players where profile_id=old_profile) then
    update public.player_profiles set is_public=false,updated_at=now() where id=old_profile;
  end if;

  if old_person is not null and old_person<>candidate_person
     and not exists(select 1 from public.tournament_players where sport_person_id=old_person) then
    update public.sport_people set status='merged',merged_into_id=candidate_person,updated_at=now() where id=old_person;
  end if;

  return jsonb_build_object('success',true,'status','approved','source_id',q.source_id,
    'profile_id',q.candidate_profile_id,'person_id',candidate_person,'previous_profile_id',old_profile,'previous_person_id',old_person);
end $$;

revoke all on function public.resolve_player_identity_review(uuid,boolean,text) from public,anon;
grant execute on function public.resolve_player_identity_review(uuid,boolean,text) to authenticated;

