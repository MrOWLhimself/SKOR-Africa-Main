-- SKOR Africa V71.10 follow-up
-- Reconcile legacy GATIG match awards to canonical Games athletes where source identity permits.
create or replace function private.sync_match_player_award_to_gatig_v71_10()
returns trigger language plpgsql security definer set search_path='' as $$
declare
  v public.match_player_awards%rowtype; ev public.game_events%rowtype; ath public.game_athletes%rowtype;
  tp public.tournament_players%rowtype; inst uuid; inst_name text; sport_name text; v_norm text; v_candidates int;
begin
  if tg_op='DELETE' then delete from public.game_individual_awards where source_type='match_player_awards' and source_id=old.id::text; return old; end if;
  v:=new;
  select e.* into ev from public.game_events e where e.source_match_id=v.match_id order by e.created_at desc limit 1;
  if not found then return new; end if;
  if v.tournament_player_id is not null then
    select * into tp from public.tournament_players where id::text=v.tournament_player_id limit 1;
    if tp.sport_person_id is not null then select a.* into ath from public.game_athletes a where a.game_id=ev.game_id and a.sport_person_id=tp.sport_person_id limit 1; end if;
  end if;
  if ath.id is null then select a.* into ath from public.game_athletes a where a.game_id=ev.game_id and lower(trim(a.full_name))=lower(trim(v.player_name)) and a.institution_id in (ev.home_institution_id,ev.away_institution_id) order by a.created_at limit 1; end if;
  if ath.id is null then
    v_norm:=trim(regexp_replace(lower(coalesce(v.player_name,'')),'[^a-z0-9 ]','','g'));
    select count(*) into v_candidates from public.game_athletes a where a.game_id=ev.game_id and a.institution_id in (ev.home_institution_id,ev.away_institution_id) and (trim(regexp_replace(lower(a.full_name),'[^a-z0-9 ]','','g')) like v_norm||'%' or v_norm like trim(regexp_replace(lower(a.full_name),'[^a-z0-9 ]','','g'))||'%');
    if v_candidates=1 then select a.* into ath from public.game_athletes a where a.game_id=ev.game_id and a.institution_id in (ev.home_institution_id,ev.away_institution_id) and (trim(regexp_replace(lower(a.full_name),'[^a-z0-9 ]','','g')) like v_norm||'%' or v_norm like trim(regexp_replace(lower(a.full_name),'[^a-z0-9 ]','','g'))||'%') limit 1; end if;
  end if;
  inst:=ath.institution_id;
  if inst is null and tp.team_id is not null then select i.id into inst from public.teams t join public.game_institutions i on i.game_id=ev.game_id and (lower(trim(i.short_name))=lower(trim(t.name)) or lower(trim(i.name))=lower(trim(t.name))) where t.id=tp.team_id limit 1; end if;
  if inst is null then select i.id into inst from public.game_institutions i where i.game_id=ev.game_id and (lower(trim(i.name))=lower(trim(coalesce(v.team_name,''))) or lower(trim(i.short_name))=lower(trim(coalesce(v.team_name,'')))) limit 1; end if;
  if inst is null and lower(trim(coalesce(v.team_name,'')))=lower(trim(coalesce(ev.home_name,''))) then inst:=ev.home_institution_id; end if;
  if inst is null and lower(trim(coalesce(v.team_name,'')))=lower(trim(coalesce(ev.away_name,''))) then inst:=ev.away_institution_id; end if;
  select i.name into inst_name from public.game_institutions i where i.id=inst; select s.name into sport_name from public.game_sports s where s.id=ev.sport_id;
  insert into public.game_individual_awards(game_id,sport_id,event_id,athlete_id,institution_id,award_type,award_label,award_scope,source_type,source_id,athlete_name,institution_name,sport_name,status,is_verified,awarded_at,verified_at,metadata,updated_at)
  values(ev.game_id,ev.sport_id,ev.id,ath.id,inst,lower(v.award_type),case when lower(v.award_type)='motm' then 'Player of the Match' else initcap(replace(lower(v.award_type),'_',' ')) end,'match','match_player_awards',v.id::text,v.player_name,inst_name,sport_name,case when v.is_verified then 'active' else 'revoked' end,v.is_verified,coalesce(v.awarded_at,now()),case when v.is_verified then coalesce(v.updated_at,now()) end,jsonb_build_object('match_id',v.match_id,'tournament_player_id',v.tournament_player_id,'team_id',v.team_id,'legacy_profile_id',v.profile_id),now())
  on conflict (source_type,source_id,award_type) where source_id is not null do update set athlete_id=excluded.athlete_id,institution_id=excluded.institution_id,athlete_name=excluded.athlete_name,institution_name=excluded.institution_name,sport_name=excluded.sport_name,status=excluded.status,is_verified=excluded.is_verified,metadata=excluded.metadata,updated_at=now();
  return new;
end $$;
update public.match_player_awards a set updated_at=now() where exists(select 1 from public.game_events e where e.source_match_id=a.match_id);
