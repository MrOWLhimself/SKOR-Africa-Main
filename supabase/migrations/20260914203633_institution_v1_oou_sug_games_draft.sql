-- OOU is the first consumer of the generic Institution architecture.
-- This creates a normal draft SKOR Competition/Tournament and normal team.
do $$
declare
  v_institution uuid; v_session uuid; v_sug uuid; v_department uuid; v_department_org uuid;
  v_sport uuid; v_engine uuid; v_rules uuid; v_competition text; v_tournament text; v_team text;
  v_comp_binding uuid; v_tournament_binding uuid;
begin
  select id into v_institution from public.institution_profiles where slug='olabisi-onabanjo-university';
  select id into v_session from public.academic_sessions where institution_id=v_institution and session_code='2026/27';
  select id into v_sug from public.institution_units where institution_id=v_institution and unit_type='sug' and slug='sug-sports';
  select id,sport_organization_id into v_department,v_department_org from public.institution_units where institution_id=v_institution and unit_type='department' and slug='computer-science';
  select ps.id,b.engine_id,b.rule_profile_id into v_sport,v_engine,v_rules
    from public.platform_sports ps join public.sport_engine_bindings b on b.platform_sport_id=ps.id
    where lower(ps.name)='football' and b.status='active' and b.engine_id is not null and b.rule_profile_id is not null
    order by case b.context_type when 'competition' then 0 else 1 end,b.created_at desc limit 1;
  if v_institution is null or v_session is null or v_sug is null or v_department is null then raise exception 'OOU Institution seed is incomplete'; end if;
  if v_sport is null or v_engine is null then raise exception 'Existing Football Sports Engine binding is unavailable'; end if;

  select id into v_competition from public.competitions where slug='oou-sug-games';
  if v_competition is null then
    insert into public.competitions(name,slug,sport,description,status,is_public,platform_sport_id)
    values('OOU SUG Games','oou-sug-games','Football','Official OOU SUG Games competition space powered by the existing SKOR Competition and Football Sports Engine.','Draft',false,v_sport)
    returning id into v_competition;
  end if;
  select id into v_comp_binding from public.sport_engine_bindings where context_type='competition' and competition_id=v_competition and status='active' limit 1;
  if v_comp_binding is null then
    insert into public.sport_engine_bindings(platform_sport_id,engine_id,rule_profile_id,context_type,context_id,competition_id,status,config)
    values(v_sport,v_engine,v_rules,'competition',v_competition,v_competition,'active','{"institution_product":"v1"}'::jsonb)
    returning id into v_comp_binding;
  end if;
  update public.competitions set platform_sport_id=v_sport,sport_engine_binding_id=v_comp_binding,updated_at=now() where id=v_competition;

  select id into v_tournament from public.tournaments where competition_id=v_competition and slug='oou-sug-games-2026-27';
  if v_tournament is null then
    insert into public.tournaments(competition_id,name,slug,sport,status,tournament_type,is_public,registration_open,platform_sport_id,start_date,end_date)
    values(v_competition,'OOU SUG Games 2026/27','oou-sug-games-2026-27','Football','Draft','knockout',false,false,v_sport,'2026-10-01','2027-07-31')
    returning id into v_tournament;
  end if;
  select id into v_tournament_binding from public.sport_engine_bindings where context_type='tournament' and tournament_id=v_tournament and status='active' limit 1;
  if v_tournament_binding is null then
    insert into public.sport_engine_bindings(platform_sport_id,engine_id,rule_profile_id,context_type,context_id,competition_id,tournament_id,status,config)
    values(v_sport,v_engine,v_rules,'tournament',v_tournament,v_competition,v_tournament,'active','{"representation_type":"department"}'::jsonb)
    returning id into v_tournament_binding;
  end if;
  update public.tournaments set platform_sport_id=v_sport,sport_engine_binding_id=v_tournament_binding,updated_at=now() where id=v_tournament;

  select id into v_team from public.teams where tournament_id=v_tournament and lower(name)=lower('Computer Science');
  if v_team is null then
    insert into public.teams(name,tournament_id,competition_id,registration_status,is_permanent,registration_source)
    values('Computer Science',v_tournament,v_competition,'Confirmed',true,'institution') returning id into v_team;
  end if;
  insert into public.team_sport_organization_links(team_id,sport_organization_id,institution_id,academic_session_id,unit_id,relationship_type,is_primary)
    values(v_team,v_department_org,v_institution,v_session,v_department,'represents',true)
    on conflict(team_id,sport_organization_id,academic_session_id) do nothing;
  insert into public.institution_competition_scopes(institution_id,academic_session_id,competition_id,tournament_id,owner_unit_id,representation_type,oversight_context)
    values(v_institution,v_session,v_competition,v_tournament,v_sug,'department',jsonb_build_object('product','SKOR Institution','version','v1','status','production_safe_draft'))
    on conflict(institution_id,academic_session_id,competition_id,tournament_id) do update set owner_unit_id=excluded.owner_unit_id,representation_type=excluded.representation_type,updated_at=now();
end $$;
