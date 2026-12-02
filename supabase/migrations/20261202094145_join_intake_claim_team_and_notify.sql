-- join_intake_claim_team_and_notify (already applied to the live database)
create or replace function public.claim_my_join_intakes()
 returns jsonb language plpgsql security definer set search_path to 'public'
as $function$
declare
  v_uid text := auth.uid()::text;
  v_email text := lower(coalesce(auth.jwt()->>'email',''));
  v_profile_id text;
  v_count integer := 0;
  v_return text;
  v_joined jsonb := '[]';
  r record; t record;
begin
  if v_uid is null or v_email = '' then raise exception 'Authentication required'; end if;
  select id into v_profile_id from public.player_profiles where user_id=v_uid order by created_at asc limit 1;

  for r in select * from public.join_intakes where lower(contact_email)=v_email and status='pending_verification' order by created_at asc
  loop
    if r.intake_type='club_competition' then
      if r.club_id is not null then
        update public.clubs set owner_user_id=coalesce(owner_user_id,v_uid), manager_user_id=coalesce(manager_user_id,v_uid), manager_email=coalesce(manager_email,v_email),
          claim_status=case when claim_status is null or lower(claim_status) in ('unclaimed','pending') then 'claimed' else claim_status end, updated_at=now()
        where id=r.club_id and (owner_user_id is null or owner_user_id=v_uid or lower(coalesce(manager_email,''))=v_email);
        insert into public.club_roles(id,club_id,user_id,user_email,role,status,assigned_at)
        values(gen_random_uuid()::text,r.club_id,v_uid,v_email,'manager','active',now()) on conflict do nothing;
      end if;
      if r.team_id is not null then
        update public.teams set manager_user_id=coalesce(manager_user_id,v_uid)
        where id=r.team_id and lower(coalesce(manager_email,''))=v_email;
      end if;
      if r.team_registration_id is not null then
        update public.team_registrations set manager_user_id=v_uid, contact_verified_at=now(), updated_at=now(),
          description='Joined from the competition link. Email verified.'
        where id=r.team_registration_id and lower(coalesce(manager_email,''))=v_email;
      end if;
      select id, name, slug, created_by into t from public.tournaments where id=r.tournament_id;
      if t.created_by is not null then
        insert into public.app_notifications(user_id,type,title,body,action_url,entity_type,entity_id,metadata)
        values(t.created_by,'team_joined','New team joined ' || t.name,
          coalesce(r.payload->>'club_name','A team') || ' joined from your competition link and verified their email. Review and approve them.',
          '/organizer/tournament/' || t.id || '?tab=teams','team',coalesce(r.team_id, r.team_registration_id),'{}'::jsonb);
      end if;
      v_joined := v_joined || jsonb_build_object('club', r.payload->>'club_name', 'competition', t.name, 'team_id', r.team_id);
      v_return := coalesce(r.payload->>'return_path', v_return);
    elsif r.intake_type in ('player_team','player_club') then
      if v_profile_id is null then
        insert into public.player_profiles(user_id,full_name,primary_position,jersey_number,whatsapp,photo_url,availability,is_public,created_by)
        values(v_uid,coalesce(nullif(r.payload->>'display_name',''),nullif(r.contact_name,''),'Unnamed Player'),nullif(r.payload->>'position',''),nullif(r.payload->>'jersey_number','')::numeric,coalesce(nullif(r.payload->>'whatsapp',''),r.contact_phone),nullif(r.payload->>'photo_url',''),'Available',true,auth.uid())
        returning id into v_profile_id;
      end if;
      if r.tournament_player_id is not null then
        update public.tournament_players set user_id=v_uid, claimed_by_user_id=auth.uid(), profile_id=coalesce(profile_id,v_profile_id), claim_status='claimed', contact_verified_at=now()
        where id=r.tournament_player_id and lower(coalesce(player_email,''))=v_email;
      end if;
      if r.team_player_id is not null then
        update public.team_players set user_id=v_uid, profile_id=coalesce(profile_id,v_profile_id), contact_verified_at=now()
        where id=r.team_player_id and lower(coalesce(player_email,''))=v_email;
      end if;
      v_return := coalesce(r.payload->>'return_path', v_return);
    end if;
    update public.join_intakes set status='verified',linked_user_id=v_uid,verified_at=now(),updated_at=now() where id=r.id;
    v_count:=v_count+1;
  end loop;
  return jsonb_build_object('claimed',v_count,'profile_id',v_profile_id,'joined',v_joined,'return_path',v_return);
end $function$;;
