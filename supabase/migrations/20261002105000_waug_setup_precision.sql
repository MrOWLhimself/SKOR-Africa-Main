-- Preserve fractional table points in canonical sport rules; avoid unrelated binding scans.
create or replace function public.waug_create_competition_v1(p_data jsonb,p_sport uuid default null) returns jsonb
language plpgsql security definer set search_path='' as $$
declare g public.multi_sport_games%rowtype; s public.game_sports%rowtype; r public.sport_rule_profiles%rowtype;
 ps public.platform_sports%rowtype; e public.sport_engines%rowtype; profile uuid; cb uuid; tb uuid; gb uuid;
 c text; t text; se text; n text; sl text; fmt text; cat text; sd date; ed date; rules jsonb; config jsonb; outdata jsonb; prior text;
begin
 select * into g from public.multi_sport_games where slug='waug-2026';
 if not private.waug_can(g.id,'setup',p_sport) then raise exception 'WAUG setup permission required for this sport' using errcode='42501'; end if;
 if jsonb_typeof(p_data)<>'object' or exists(select 1 from jsonb_object_keys(p_data) k where k not in ('name','slug','profile_id','format','category','start_date','end_date','points_win','points_draw','points_loss','rules_confirmed')) then raise exception 'Unsupported competition setup fields'; end if;
 if coalesce((p_data->>'rules_confirmed')::boolean,false) is not true then raise exception 'Confirm the competition rules before creating the draft'; end if;
 if p_sport is not null then
  select * into s from public.game_sports where id=p_sport and game_id=g.id for update;
  if not found then raise exception 'Programme does not belong to WAUG'; end if;
  if s.competition_id is not null or s.tournament_id is not null then
   if s.competition_id is null or s.tournament_id is null or not exists(select 1 from public.tournaments x join public.seasons y on y.id=x.season_id where x.id=s.tournament_id and x.competition_id=s.competition_id and y.competition_id=s.competition_id and y.tournament_id=x.id) then raise exception 'Existing programme linkage needs administrator review'; end if;
   return jsonb_build_object('sport_id',s.id,'slug',s.slug,'competition_id',s.competition_id,'tournament_id',s.tournament_id,'season_id',(select season_id from public.tournaments where id=s.tournament_id),'existing',true);
  end if;
 end if;
 select * into r from public.sport_rule_profiles where id=(p_data->>'profile_id')::uuid and status='active' and profile_type<>'waug_programme';
 if not found then raise exception 'Select an active sport rule profile'; end if;
 select * into ps from public.platform_sports where id=r.platform_sport_id and is_active;
 select * into e from public.sport_engines where id=r.engine_id and platform_sport_id=ps.id;
 if ps.id is null or e.id is null or e.lifecycle_status not in ('operator_partial','staging_verified','production_verified') then raise exception 'This sport engine is not available for competition setup'; end if;
 if s.platform_sport_id is not null and s.platform_sport_id<>ps.id then raise exception 'The selected rules belong to another sport'; end if;
 -- Existing unbound programme names must identify the selected platform sport.
 if p_sport is not null and s.platform_sport_id is null and lower(s.name) not like lower(ps.name)||'%' then raise exception 'Programme name must identify the selected sport'; end if;
 fmt:=coalesce(nullif(p_data->>'format',''),r.competition_format);
 if fmt<>r.competition_format and not (r.competition_format='league_or_knockout' and fmt in ('league','knockout','group_knockout')) and not (r.competition_format='group_knockout' and fmt='knockout') then raise exception 'Format is incompatible with the selected sport rules'; end if;
 if fmt in ('configurable','league_or_knockout') then raise exception 'Select a specific competition format'; end if;
 cat:=coalesce(nullif(p_data->>'category',''),'mixed');
 if cat not in ('men','women','mixed','open') then raise exception 'Invalid competition category'; end if;
 n:=coalesce(nullif(trim(p_data->>'name'),''),s.name);
 sl:=coalesce(nullif(trim(p_data->>'slug'),''),s.slug);
 if n is null or length(n) not between 3 and 120 or sl is null or sl !~ '^[a-z0-9]+(-[a-z0-9]+)*$' or length(sl)>100 then raise exception 'Provide a name and a valid URL slug'; end if;
 if p_sport is not null and (n<>s.name or sl<>s.slug) then raise exception 'Keep the existing programme name and URL'; end if;
 sd:=coalesce(nullif(p_data->>'start_date','')::date,g.start_date); ed:=coalesce(nullif(p_data->>'end_date','')::date,g.end_date);
 if sd<g.start_date or ed>g.end_date or ed<sd then raise exception 'Competition dates must be within the WAUG Games'; end if;
 -- Lock the Games to serialise duplicate programme creation, including double clicks.
 perform 1 from public.multi_sport_games where id=g.id for update;
 if p_sport is null and exists(select 1 from public.game_sports where game_id=g.id and (slug=sl or lower(trim(name))=lower(n))) then raise exception 'Programme already exists. Select it to open or complete its setup'; end if;
 rules:=r.rules;
 if (p_data ? 'points_win') or (p_data ? 'points_draw') or (p_data ? 'points_loss') then
  if r.scoring_mode='sets' then raise exception 'Set-based table points must follow the selected sport rules'; end if;
  if not (p_data ?& array['points_win','points_draw','points_loss']) or exists(select 1 from jsonb_each(p_data) x where x.key in ('points_win','points_draw','points_loss') and (jsonb_typeof(x.value)<>'number' or (x.value::text)::numeric<0 or (x.value::text)::numeric>100)) then raise exception 'Provide valid win, draw and loss points'; end if;
  rules:=rules||jsonb_build_object('points_win',p_data->'points_win','points_draw',p_data->'points_draw','points_loss',p_data->'points_loss');
 end if;
 -- Qualification profiles may carry the approved points rather than rules.
 rules:=r.qualification_rule||rules;
 if fmt in ('league','group_knockout','round_robin') and r.scoring_mode<>'sets' and not (rules ?& array['points_win','points_draw','points_loss']) then raise exception 'Confirm win, draw and loss points for this table format'; end if;
 prior:=coalesce(current_setting('skor.waug_operation',true),''); perform set_config('skor.waug_operation','enabled',true);
 if p_sport is null then
  insert into public.game_sports(game_id,name,slug,status,gender_mode) values(g.id,n,sl,'draft',cat) returning * into s;
 end if;
 insert into public.sport_rule_profiles(platform_sport_id,engine_id,slug,name,profile_type,is_official,status,competition_format,scoring_mode,best_of_default,participant_mode,rules,qualification_rule,version,source_authority,source_url,supersedes_profile_id,revision_notes)
 values(ps.id,e.id,'waug-2026-'||s.id::text,'WAUG 2026 · '||n,'waug_programme',false,'active',fmt,r.scoring_mode,r.best_of_default,r.participant_mode,rules,r.qualification_rule,r.version,r.source_authority,r.source_url,r.id,'Programme setup confirmed by authorised LOC operator. Official result approval remains separate.') returning id into profile;
 insert into public.competitions(name,slug,sport,status,is_public,created_by,platform_sport_id,timezone)
 values('WAUG 2026 · '||n,'waug-2026-'||sl,ps.name,'Draft',false,auth.uid(),ps.id,'Africa/Lagos') returning id into c;
 config:=jsonb_build_object('game_id',g.id,'game_sport_id',s.id,'category',cat,'format',fmt,'result_workflow','waug_verified_publication','rules_source','sport_rule_profile');
 insert into public.sport_engine_bindings(platform_sport_id,engine_id,rule_profile_id,context_type,context_id,competition_id,game_id,game_sport_id,status,config,created_by)
 values(ps.id,e.id,profile,'competition',c,c,g.id,s.id,'active',config,auth.uid()) returning id into cb;
 update public.competitions set sport_engine_binding_id=cb where id=c;
 insert into public.seasons(competition_id,name,year,status,is_public,created_by,start_date,end_date,victory_points,draw_points,defeat_points,ranking_categories)
 values(c,'WAUG 2026',2026,'Draft',false,auth.uid(),sd,ed,case when (rules->>'points_win')::numeric=trunc((rules->>'points_win')::numeric) then (rules->>'points_win')::numeric::integer else null end,case when (rules->>'points_draw')::numeric=trunc((rules->>'points_draw')::numeric) then (rules->>'points_draw')::numeric::integer else null end,case when (rules->>'points_loss')::numeric=trunc((rules->>'points_loss')::numeric) then (rules->>'points_loss')::numeric::integer else null end,'[]'::jsonb) returning id into se;
 insert into public.tournaments(competition_id,season_id,name,slug,sport,status,tournament_type,is_public,registration_open,created_by,platform_sport_id,start_date,end_date,victory_points,draw_points,defeat_points,ranking_categories,ranking_criteria,regulation_periods,period_duration_minutes,extra_time_enabled,min_players_per_team,max_players_per_team,matchday_lineup_rules)
 values(c,se,'WAUG 2026 · '||n,'waug-2026-'||sl||'-2026',ps.name,'Draft',fmt,false,false,auth.uid(),ps.id,sd,ed,case when (rules->>'points_win')::numeric=trunc((rules->>'points_win')::numeric) then (rules->>'points_win')::numeric::integer else null end,case when (rules->>'points_draw')::numeric=trunc((rules->>'points_draw')::numeric) then (rules->>'points_draw')::numeric::integer else null end,case when (rules->>'points_loss')::numeric=trunc((rules->>'points_loss')::numeric) then (rules->>'points_loss')::numeric::integer else null end,'[]'::jsonb,'[]'::jsonb,coalesce((rules->>'quarters')::integer,(rules->>'halves')::integer,(rules->>'rounds')::integer,1),coalesce((rules->>'quarter_minutes')::integer,(rules->>'half_minutes')::integer,(rules->>'round_minutes')::integer,1),false,coalesce((rules->>'players_on_field')::integer,(rules->>'players_on_court')::integer,1),100,jsonb_build_object('source','sport_rule_profile','profile_id',profile)) returning id into t;
 -- Legacy projection triggers can initialise a binding. Reuse it if present.
 insert into public.sport_engine_bindings(platform_sport_id,engine_id,rule_profile_id,context_type,context_id,competition_id,tournament_id,game_id,game_sport_id,status,config,created_by)
 values(ps.id,e.id,profile,'tournament',t,c,t,g.id,s.id,'active',config,auth.uid()) on conflict(context_type,context_id) do update set rule_profile_id=excluded.rule_profile_id,game_id=excluded.game_id,game_sport_id=excluded.game_sport_id,config=excluded.config returning id into tb;
 insert into public.sport_engine_bindings(platform_sport_id,engine_id,rule_profile_id,context_type,context_id,competition_id,tournament_id,game_id,game_sport_id,status,config,created_by)
 values(ps.id,e.id,profile,'game_sport',s.id::text,c,t,g.id,s.id,'active',config,auth.uid()) returning id into gb;
 perform public.assert_sport_engine_binding_ready('game_sport',s.id::text);
 update public.game_sports set platform_sport_id=ps.id,sport_engine_id=e.id,rule_profile_id=profile,engine_binding_id=gb,competition_id=c,tournament_id=t,gender_mode=cat,is_engine_ready=true where id=s.id;
 update public.tournaments set sport_engine_binding_id=tb where id=t;
 update public.seasons set tournament_id=t,status='Draft',is_public=false where id=se;
 update public.competitions set current_season_id=se,status='Draft',is_public=false where id=c;
 outdata:=jsonb_build_object('sport_id',s.id,'slug',sl,'competition_id',c,'season_id',se,'tournament_id',t,'engine_id',e.id,'rule_profile_id',profile,'format',fmt,'existing',false);
 perform private.waug_audit(g.id,'competition_setup',s.id,'create',null,outdata,'LOC created linked draft competition');
 perform set_config('skor.waug_operation',prior,true);
 return outdata;
end $$;

create or replace function private.waug_linked_write_guard() returns trigger
language plpgsql security definer set search_path='' as $$
declare j jsonb; previous jsonb; protected boolean:=false; begin
 j:=case when tg_op='DELETE' then to_jsonb(old) else to_jsonb(new) end;
 previous:=case when tg_op='UPDATE' then to_jsonb(old) else j end;
 if tg_table_name='sport_rule_profiles' then
  protected:=j->>'profile_type'='waug_programme' or previous->>'profile_type'='waug_programme';
 elsif tg_table_name='sport_engine_bindings' then
  protected:=private.is_waug_game(nullif(j->>'game_id','')::uuid) or private.is_waug_game(nullif(previous->>'game_id','')::uuid);
 else
  protected:=exists(select 1 from public.sport_engine_bindings b where b.game_id=(select id from public.multi_sport_games where slug='waug-2026') and (
   (tg_table_name='competitions' and b.competition_id in (j->>'id',previous->>'id')) or
   (tg_table_name='tournaments' and b.tournament_id in (j->>'id',previous->>'id')) or
   b.competition_id in (j->>'competition_id',previous->>'competition_id') or
   b.tournament_id in (j->>'tournament_id',previous->>'tournament_id') or
   (tg_table_name='matches' and exists(select 1 from public.seasons s where s.id in (j->>'season_id',previous->>'season_id') and s.competition_id=b.competition_id))));
 end if;
 if protected and coalesce(current_setting('skor.waug_operation',true),'')<>'enabled' then raise exception 'Manage WAUG records through Games operations' using errcode='42501'; end if;
 if tg_op='DELETE' then return old; else return new; end if;
end $$;

create index if not exists sport_engine_bindings_games_chain_idx on public.sport_engine_bindings(game_id,competition_id,tournament_id) where game_id is not null;
