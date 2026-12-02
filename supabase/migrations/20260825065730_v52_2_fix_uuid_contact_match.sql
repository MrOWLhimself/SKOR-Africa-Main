-- Fix the contact candidate branch after PostgreSQL rejected min(uuid).
create or replace function private.resolve_tournament_player_identity(
  p_tournament_player_id text,
  p_create_profile boolean default true,
  p_performed_by uuid default null,
  p_run_id uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = public,private,pg_catalog
as $function$
declare
  tp public.tournament_players%rowtype;
  existing_profile public.player_profiles%rowtype;
  matched_person_id uuid;
  matched_profile_id text;
  new_person_id uuid;
  new_profile_id text;
  normalized_name text;
  normalized_email text;
  normalized_phone text;
  contact_candidate_count integer := 0;
  name_candidate_count integer := 0;
  method text;
  confidence numeric;
  final_status text;
begin
  select * into tp from public.tournament_players where id=p_tournament_player_id for update;
  if not found then raise exception 'Tournament player not found'; end if;

  if tp.sport_person_id is not null then
    update public.tournament_players
    set identity_status=case when profile_id is null then 'linked' else 'verified' end,
        identity_confidence=coalesce(identity_confidence,1),
        identity_resolution_method=coalesce(identity_resolution_method,'existing_person_link'),
        identity_resolved_at=coalesce(identity_resolved_at,now())
    where id=tp.id;
    return jsonb_build_object('success',true,'status','already_linked','person_id',tp.sport_person_id,'profile_id',tp.profile_id);
  end if;

  normalized_name:=private.identity_normalize_name(tp.display_name);
  normalized_email:=private.identity_normalize_email(tp.player_email);
  normalized_phone:=private.identity_normalize_phone(tp.player_phone);

  if nullif(tp.profile_id,'') is not null then
    select * into existing_profile from public.player_profiles where id=tp.profile_id;
    if existing_profile.id is not null and existing_profile.sport_person_id is not null then
      matched_person_id:=existing_profile.sport_person_id;
      matched_profile_id:=existing_profile.id;
      method:='existing_profile_link';confidence:=1;
    end if;
  end if;

  if matched_person_id is null and normalized_name is not null
     and (normalized_email is not null or normalized_phone is not null) then
    select count(distinct sp.id) into contact_candidate_count
    from public.sport_people sp
    where private.identity_normalize_name(sp.full_name)=normalized_name
      and ((normalized_email is not null and sp.email_normalized=normalized_email)
        or (normalized_phone is not null and private.identity_normalize_phone(sp.phone_normalized)=normalized_phone))
      and sp.status<>'merged';

    if contact_candidate_count=1 then
      select sp.id,pp.id into matched_person_id,matched_profile_id
      from public.sport_people sp
      left join public.player_profiles pp on pp.sport_person_id=sp.id
      where private.identity_normalize_name(sp.full_name)=normalized_name
        and ((normalized_email is not null and sp.email_normalized=normalized_email)
          or (normalized_phone is not null and private.identity_normalize_phone(sp.phone_normalized)=normalized_phone))
        and sp.status<>'merged'
      order by pp.created_at nulls last,pp.id limit 1;
      method:='unique_name_contact_match';confidence:=.95;
    end if;
  end if;

  if matched_person_id is null then
    insert into public.sport_people(full_name,nationality,photo_url,email_normalized,phone_normalized,status)
    values(tp.display_name,tp.nationality,tp.photo_url,normalized_email,normalized_phone,'provisional')
    returning id into new_person_id;
    matched_person_id:=new_person_id;method:='new_provisional_identity';confidence:=.50;
  end if;

  if matched_profile_id is null and p_create_profile then
    insert into public.player_profiles(full_name,primary_position,nationality,photo_url,current_team,sport_person_id,public_slug,is_public,verification_status,profile_completeness)
    select tp.display_name,tp.position,tp.nationality,tp.photo_url,t.name,matched_person_id,
      private.player_profile_slug(tp.display_name,matched_person_id::text),true,'unverified',10
    from public.tournament_players current_tp left join public.teams t on t.id=current_tp.team_id
    where current_tp.id=tp.id returning id into new_profile_id;
    matched_profile_id:=new_profile_id;
  end if;

  if matched_profile_id is null then
    select id into matched_profile_id from public.player_profiles
    where sport_person_id=matched_person_id order by created_at nulls last,id limit 1;
  end if;

  select count(*) into name_candidate_count from public.player_profiles pp
  where pp.id is distinct from matched_profile_id
    and private.identity_normalize_name(pp.full_name)=normalized_name;

  final_status:=case when method='new_provisional_identity' and name_candidate_count>0 then 'review_required'
    when method='new_provisional_identity' then 'provisional' else 'linked' end;

  update public.tournament_players set sport_person_id=matched_person_id,
    profile_id=coalesce(matched_profile_id,profile_id),identity_status=final_status,
    identity_confidence=confidence,identity_resolution_method=method,identity_resolved_at=now()
  where id=tp.id;

  insert into public.sport_identity_links(entity_type,person_id,source_table,source_id,confidence,link_status,metadata)
  values('person',matched_person_id,'tournament_players',tp.id,confidence,
    case when final_status='review_required' then 'provisional' else final_status end,
    jsonb_build_object('method',method,'profile_id',matched_profile_id,'tournament_id',tp.tournament_id))
  on conflict(source_table,source_id) do update set person_id=excluded.person_id,confidence=excluded.confidence,
    link_status=excluded.link_status,metadata=excluded.metadata;

  insert into public.player_identity_audit_log(run_id,tournament_player_id,old_profile_id,new_profile_id,
    old_person_id,new_person_id,action,method,confidence,evidence,performed_by)
  values(p_run_id,tp.id,tp.profile_id,matched_profile_id,tp.sport_person_id,matched_person_id,
    case when method='new_provisional_identity' then 'provisional_created' else 'linked' end,
    method,confidence,jsonb_build_object('name_present',normalized_name is not null,
      'email_present',normalized_email is not null,'phone_present',normalized_phone is not null),p_performed_by);

  if final_status='review_required' then
    insert into public.sport_identity_review_queue(source_table,source_id,display_name,tournament_id,
      candidate_profile_id,candidate_person_id,reason,confidence,metadata)
    select 'tournament_players',tp.id,tp.display_name,tp.tournament_id,pp.id,pp.sport_person_id,
      'possible_duplicate_name_review',.35,
      jsonb_build_object('created_person_id',matched_person_id,'team_id',tp.team_id,'policy','No name-only merge')
    from public.player_profiles pp where pp.id is distinct from matched_profile_id
      and private.identity_normalize_name(pp.full_name)=normalized_name on conflict do nothing;
    insert into public.player_identity_audit_log(run_id,tournament_player_id,new_profile_id,new_person_id,
      action,method,confidence,evidence,performed_by)
    values(p_run_id,tp.id,matched_profile_id,matched_person_id,'review_queued','possible_duplicate_name',.35,
      jsonb_build_object('candidate_count',name_candidate_count),p_performed_by);
  end if;

  return jsonb_build_object('success',true,'status',final_status,'method',method,'confidence',confidence,
    'person_id',matched_person_id,'profile_id',matched_profile_id,'review_candidates',name_candidate_count);
end
$function$;

revoke all on function private.resolve_tournament_player_identity(text,boolean,uuid,uuid) from public,anon,authenticated;

