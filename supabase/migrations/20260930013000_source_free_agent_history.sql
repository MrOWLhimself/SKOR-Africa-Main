create or replace function public.sync_1xcup_player_snapshot(p_payload jsonb,p_checked_at timestamptz default now()) returns jsonb
language plpgsql security definer set search_path=public,pg_temp as $$
declare v_profile text; v_registration record; v_external text:=p_payload->>'id'; v_url text; v_source uuid; v_team text;
begin
 select id into v_source from competition_sync_sources where id='15de7a2e-d346-41eb-b849-c6d67c6d4b75';
 if p_payload->>'selectedSeasonId'<>'1' or p_payload->'stats' is null then raise exception 'SOURCE_SEASON_OR_STATS_INVALID'; end if;
 v_url:='https://1xcup.ng/players/'||(p_payload->>'slug');
 if (p_payload->>'slug') !~ ('-'||v_external||'$') then raise exception 'SOURCE_IDENTITY_MISMATCH'; end if;
 select local_id into v_profile from competition_sync_entity_links where source_id=v_source and entity_type='PLAYER' and external_id=v_external;
 select local_id into v_team from competition_sync_entity_links where source_id=v_source and entity_type='TEAM' and external_id=substring(p_payload->>'clubSlug' from '[0-9]+$');
 if v_team is null and p_payload->>'clubSlug' is null and v_profile is not null then
 select team_id into v_team from tournament_players where profile_id=v_profile and tournament_id='1xcup-2026-tournament';
 end if;
 if v_team is null then return jsonb_build_object('ok',false,'external_id',v_external,'reason','TEAM_MAPPING_REQUIRED'); end if;
 if v_profile is null then
 perform pg_advisory_xact_lock(hashtext(v_source::text||v_external));
 select local_id into v_profile from competition_sync_entity_links where source_id=v_source and entity_type='PLAYER' and external_id=v_external;
 if v_profile is null then
 select id into v_profile from player_profiles where unique_code='1xcup:'||v_external;
 if v_profile is null then
 v_profile:=gen_random_uuid()::text;
 insert into player_profiles(id,full_name,unique_code,is_public,verification_status) values(v_profile,p_payload->>'name','1xcup:'||v_external,true,'unverified');
 end if;
 insert into competition_sync_entity_links(source_id,entity_type,external_id,local_id,display_name,metadata) values(v_source,'PLAYER',v_external,v_profile,p_payload->>'name',jsonb_build_object('source_url',v_url,'identity_method','official_external_id'));
 insert into tournament_players(id,tournament_id,season_id,competition_id,team_id,profile_id,display_name,position,source) values(gen_random_uuid()::text,'1xcup-2026-tournament','1xcup-2026','1xcup-competition',v_team,v_profile,p_payload->>'name',p_payload->>'position','1xCup public website');
 end if;
 end if;
 select id,team_id into v_registration from tournament_players where profile_id=v_profile and tournament_id='1xcup-2026-tournament';
 if not found or (select count(*) from tournament_players where profile_id=v_profile and tournament_id='1xcup-2026-tournament')<>1 then
 return jsonb_build_object('ok',false,'external_id',v_external,'reason','REGISTRATION_REVIEW_REQUIRED'); end if;
 insert into competition_source_player_snapshots values(v_source,v_external,'1xcup-2026','1xcup-competition','1xcup-2026-tournament',v_profile,v_registration.id,v_team,p_payload->>'name',v_url,p_payload,p_checked_at)
 on conflict(source_id,external_id,season_id) do update set source_payload=excluded.source_payload,checked_at=excluded.checked_at,player_name=excluded.player_name,team_id=excluded.team_id,tournament_player_id=excluded.tournament_player_id where competition_source_player_snapshots.checked_at<=excluded.checked_at;
 update competition_sync_entity_links set metadata=coalesce(metadata,'{}')||jsonb_build_object('player_stats_checked_at',p_checked_at),updated_at=now() where source_id=v_source and entity_type='PLAYER' and external_id=v_external;
 update player_profiles set age=case when (p_payload->>'age')~'^[0-9]+$' then (p_payload->>'age')::numeric else age end,
 nationality=coalesce(nullif(p_payload->>'country',''),nationality), primary_position=coalesce(nullif(p_payload->>'position',''),primary_position),updated_at=now()
 where id=v_profile and nullif(user_id,'') is null;
 return jsonb_build_object('ok',true,'external_id',v_external,'profile_id',v_profile);
end $$;
