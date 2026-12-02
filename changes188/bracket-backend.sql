alter table public.matches add column if not exists match_label text;
alter table public.matches add column if not exists home_placeholder text;
alter table public.matches add column if not exists away_placeholder text;
-- Explicit source references support uneven direct-qualifier / playoff fields.
alter table public.knockout_slots add column if not exists bracket_engine text;
alter table public.knockout_slots add column if not exists home_source jsonb;
alter table public.knockout_slots add column if not exists away_source jsonb;

create or replace function private.bracket_rank_v188(p_tournament text,p_group text,p_rank integer)
returns jsonb language plpgsql security definer set search_path='' as $$
declare rows jsonb; item jsonb; other jsonb;
begin
 with latest as (
 select distinct on(s.team_id) s.*,t.name actual_name
 from public.standings s join public.teams t on t.id=s.team_id
 where s.tournament_id=p_tournament and t.tournament_id=p_tournament
 and lower(coalesce(t.registration_status,'')) in ('approved','confirmed')
 and lower(trim(coalesce(s.group_name,'')))=lower(trim(coalesce(p_group,'')))
 and lower(coalesce(s.stage_type,'')) not like '%knock%'
 order by s.team_id,s.updated_at desc nulls last
 ), ranked as (
 select *,row_number() over(order by points desc,goal_difference desc,goals_for desc,won desc,goals_against asc,team_id) pos from latest
 )
 select jsonb_agg(jsonb_build_object('id',team_id,'name',actual_name,'points',points,'gd',goal_difference,'gf',goals_for,'won',won,'ga',goals_against) order by pos) into rows from ranked;
 item:=rows->(p_rank-1);
 if item is null or p_rank<1 then raise exception 'Position % is missing from the % table',p_rank,coalesce(nullif(p_group,''),'league');end if;
 for other in select value from jsonb_array_elements(rows) loop
  if other->>'id'<>item->>'id' and (other-'id'-'name')=(item-'id'-'name') then
   raise exception 'Qualification positions are tied in %. Resolve the table before creating the bracket',coalesce(nullif(p_group,''),'league');
  end if;
 end loop;
 return jsonb_build_object('id',item->>'id','name',item->>'name');
end $$;
revoke all on function private.bracket_rank_v188(text,text,integer) from public,anon,authenticated;

create or replace function private.create_progression_bracket_v188(p_tournament_id text,p_plan jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare t public.tournaments%rowtype; g jsonb; pair jsonb; src jsonb; node jsonb; nodes jsonb:='[]'; entrants jsonb:='[]'; sources jsonb:='[]'; used jsonb:='[]';
 names text[]:='{}'; used_teams text[]:='{}'; table_name text; direct integer; first_rank integer; last_rank integer; ranks integer[]; n integer; po integer:=0;
 i integer;j integer;r integer;size integer;code text;round_label text;key text;mid text;sid text;stage_id text;stage_ref text;
 mapping jsonb:='{}'; resolved jsonb:='{}'; h jsonb;a jsonb; hs jsonb;asrc jsonb;hp text;ap text; fixture_count integer:=0; third boolean;
begin
 if auth.uid() is null then raise exception 'Authentication required';end if;
 if not coalesce(private.can_manage_tournament(p_tournament_id),false) and not coalesce(private.current_user_is_admin(),false) then raise exception 'Organizer permission required';end if;
 perform pg_advisory_xact_lock(hashtext('stage-progress:'||p_tournament_id));
 select * into t from public.tournaments where id=p_tournament_id for update;
 if not found then raise exception 'Tournament not found';end if;
 perform 1 from public.matches where tournament_id=t.id for update;
 if exists(select 1 from public.knockout_slots where tournament_id=t.id)
 or exists(select 1 from public.matches where tournament_id=t.id and lower(coalesce(stage,'')) like '%knock%') then raise exception 'A bracket already exists. Review it before creating another.';end if;
 if not exists(select 1 from public.matches where tournament_id=t.id) then raise exception 'Play the league or group stage first';end if;
 if exists(select 1 from public.matches where tournament_id=t.id and (
 lower(coalesce(status,'')) not in ('completed','finished','ended','full time','full-time','full_time','ft','cancelled','canceled')
 or (lower(coalesce(status,'')) not in ('cancelled','canceled') and (upper(coalesce(publication_status,''))<>'PUBLISHED' or coalesce(result_under_review,false)))
 )) then raise exception 'Finish and publish all league or group results before saving the bracket';end if;
 if jsonb_typeof(p_plan->'scopes') is distinct from 'array' or jsonb_array_length(p_plan->'scopes') not between 1 and 16 then raise exception 'Choose qualification tables';end if;
 third:=coalesce((p_plan->>'third_place')::boolean,false);
 for g in select value from jsonb_array_elements(p_plan->'scopes') loop
  table_name:=trim(coalesce(g->>'group_name',''));
  if lower(table_name)=any(names) then raise exception 'Duplicate qualification table';end if;
  names:=array_append(names,lower(table_name));
  direct:=coalesce((g->>'direct_qualifiers')::integer,0);
  if direct<0 or direct>32 then raise exception 'Invalid direct qualifier count';end if;
  for i in 1..direct loop entrants:=entrants||jsonb_build_array(jsonb_build_object('group_name',table_name,'rank',i));end loop;
  first_rank:=coalesce((g->>'playoff_rank_start')::integer,0);last_rank:=coalesce((g->>'playoff_rank_end')::integer,0);
  if first_rank=0 and last_rank=0 then continue;end if;
  if first_rank<>direct+1 or last_rank<first_rank or last_rank>64 or mod(last_rank-first_rank+1,2)<>0 then raise exception 'Playoffs must follow the direct qualifiers and contain an even number of teams';end if;
  if jsonb_typeof(g->'playoff_pairs') is distinct from 'array' then raise exception 'Choose playoff pairings';end if;
  ranks:='{}';
  for pair in select value from jsonb_array_elements(g->'playoff_pairs') loop
   if jsonb_typeof(pair)<>'array' or jsonb_array_length(pair)<>2 then raise exception 'Choose two opponents for each playoff';end if;
   for j in 0..1 loop
    i:=(pair->>j)::integer;
    if i<first_rank or i>last_rank or i=any(ranks) then raise exception 'Use each playoff position once within its table';end if;
    ranks:=array_append(ranks,i);
   end loop;
   po:=po+1;key:='PO'||po;
   nodes:=nodes||jsonb_build_array(jsonb_build_object('key',key,'round',0,'slot',po,'round_name','Playoffs','home',jsonb_build_object('group_name',table_name,'rank',pair->0),'away',jsonb_build_object('group_name',table_name,'rank',pair->1)));
   entrants:=entrants||jsonb_build_array(jsonb_build_object('winner',key));
  end loop;
  if cardinality(ranks)<>last_rank-first_rank+1 then raise exception 'Every playoff position must be paired';end if;
 end loop;
 n:=jsonb_array_length(entrants);
 if n not in(4,8,16,32) then raise exception 'Direct qualifiers plus playoff winners must total 4, 8, 16 or 32';end if;
 -- Only first-round order is supplied by the organiser. Build every later route here.
 for node in select value from jsonb_array_elements(p_plan->'matches') where (value->>'round')::integer=1 order by (value->>'slot')::integer loop
  for src in select value from jsonb_array_elements(jsonb_build_array(node->'home',node->'away')) loop
   if not entrants @> jsonb_build_array(src) or used @> jsonb_build_array(src) then raise exception 'Use every knockout qualifier exactly once';end if;
   used:=used||jsonb_build_array(src);sources:=sources||jsonb_build_array(src);
  end loop;
 end loop;
 if jsonb_array_length(sources)<>n then raise exception 'The knockout draw is incomplete';end if;
 if coalesce((p_plan->>'protected_groups')::boolean,false) then
  if cardinality(names)<>8 or po<>0 or exists(select 1 from jsonb_array_elements(p_plan->'scopes') x where (x->>'direct_qualifiers')::integer<>2) then raise exception 'Group separation requires eight groups with two qualifiers';end if;
  for i in 0..7 loop
   if exists(select 1 from jsonb_array_elements(sources) with ordinality x(value,pos) where pos<=8 and lower(value->>'group_name')=names[i+1])
    and exists(select 1 from jsonb_array_elements(sources) with ordinality x(value,pos) where pos>8 and lower(value->>'group_name')=names[i+1]) then null;
   else raise exception 'Group opponents must occupy opposite halves';end if;
  end loop;
 end if;
 size:=n;r:=1;
 while size>=2 loop
  code:=case size when 2 then 'FINAL' when 4 then 'SF' when 8 then 'QF' else 'R'||size end;
  round_label:=case size when 2 then 'Final' when 4 then 'Semi-finals' when 8 then 'Quarter-finals' else 'Round of '||size end;
  used:='[]';
  for i in 0..size/2-1 loop
   key:=code||case when size=2 then '' else (i+1)::text end;
   nodes:=nodes||jsonb_build_array(jsonb_build_object('key',key,'round',r,'slot',i+1,'round_name',round_label,'home',sources->(i*2),'away',sources->(i*2+1)));
   used:=used||jsonb_build_array(jsonb_build_object('winner',key));
  end loop;
  sources:=used;size:=size/2;r:=r+1;
 end loop;
 if third then nodes:=nodes||jsonb_build_array(jsonb_build_object('key','3RD','round',r,'slot',1,'round_name','Third place','home',jsonb_build_object('loser','SF1'),'away',jsonb_build_object('loser','SF2')));end if;
 -- Resolve ranks using the database, never trust client-supplied team IDs.
 for node in select value from jsonb_array_elements(nodes) loop
  mapping:=mapping||jsonb_build_object(node->>'key',gen_random_uuid()::text);
  for src in select value from jsonb_array_elements(jsonb_build_array(node->'home',node->'away')) where value ? 'rank' loop
   h:=private.bracket_rank_v188(t.id,src->>'group_name',(src->>'rank')::integer);
   if h->>'id'=any(used_teams) then raise exception 'A team cannot qualify through two tables';end if;
   used_teams:=array_append(used_teams,h->>'id');
   resolved:=resolved||jsonb_build_object(src::text,h);
  end loop;
 end loop;
 -- Keep the recipe and suppress legacy automatic draws for this managed bracket.
 update public.tournaments set qualification_rules=coalesce(qualification_rules,'{}')||jsonb_build_object('bracket_engine','v188','bracket_plan',p_plan,'automatic_seeding',false,'auto_progression',false,'knockout_field',n,'playoff_legs',1) where id=t.id;
 update public.competition_stages set status='Completed',is_current=false,is_active=false where tournament_id=t.id and stage_type in('league','group');
 select id into stage_id from public.competition_stages where tournament_id=t.id and stage_type='knockout' order by order_index limit 1;
 if stage_id is null and t.season_id is not null and t.competition_id is not null then
  stage_id:=gen_random_uuid()::text;
  insert into public.competition_stages(id,competition_id,season_id,tournament_id,name,slug,stage_type,order_index,status,is_current,is_active,fixtures_generated,created_by)
  values(stage_id,t.competition_id,t.season_id,t.id,'Playoffs and knockout','playoffs-knockout-v188','knockout',coalesce((select max(order_index)+1 from public.competition_stages where tournament_id=t.id),1),'Active',true,true,true,auth.uid());
 elsif stage_id is not null then
  update public.competition_stages set status='Active',is_current=true,is_active=true,fixtures_generated=true where id=stage_id;
 end if;
 if stage_id is not null then stage_ref:='stage-projection-'||stage_id;
 else
  insert into public.tournament_stages(tournament_id,stage_name,stage_type,status,created_by) values(t.id,'Playoffs and knockout','knockout','active',auth.uid()) returning id into stage_ref;
 end if;
 for node in select value from jsonb_array_elements(nodes) loop
  mid:=mapping->>(node->>'key');hs:=node->'home';asrc:=node->'away';
  h:=resolved->(hs::text);a:=resolved->(asrc::text);
  hp:=case when hs?'rank' then coalesce(nullif(hs->>'group_name',''),'League')||' position '||(hs->>'rank') when hs?'winner' then 'Winner '||(hs->>'winner') else 'Loser '||(hs->>'loser') end;
  ap:=case when asrc?'rank' then coalesce(nullif(asrc->>'group_name',''),'League')||' position '||(asrc->>'rank') when asrc?'winner' then 'Winner '||(asrc->>'winner') else 'Loser '||(asrc->>'loser') end;
  if hs?'winner' or hs?'loser' then hs:=hs||jsonb_build_object('match_id',mapping->>coalesce(hs->>'winner',hs->>'loser'));end if;
  if asrc?'winner' or asrc?'loser' then asrc:=asrc||jsonb_build_object('match_id',mapping->>coalesce(asrc->>'winner',asrc->>'loser'));end if;
  insert into public.matches(id,tournament_id,competition_id,season_id,stage_id,stage,round_name,round_number,match_label,status,publication_status,home_team_id,away_team_id,home_team_name,away_team_name,home_placeholder,away_placeholder,created_by)
   values(mid,t.id,t.competition_id,t.season_id,stage_ref,'knockout',node->>'round_name',(node->>'round')::integer,node->>'key','Scheduled','LIVE',h->>'id',a->>'id',coalesce(h->>'name',''),coalesce(a->>'name',''),hp,ap,auth.uid());
  insert into public.knockout_slots(tournament_id,season_id,round_name,round_number,slot_number,match_id,status,is_final,home_team_id,away_team_id,home_team_name,away_team_name,home_placeholder,away_placeholder,bracket_engine,home_source,away_source)
   values(t.id,t.season_id,node->>'round_name',(node->>'round')::integer,(node->>'slot')::integer,mid,'pending',node->>'key'='FINAL',h->>'id',a->>'id',h->>'name',a->>'name',hp,ap,'v188',hs,asrc);
  fixture_count:=fixture_count+1;
 end loop;
 return jsonb_build_object('success',true,'qualified_teams',n,'playoffs',po,'fixtures_count',fixture_count,'message','Bracket created. Published winners advance to their assigned slots.');
end $$;
revoke all on function private.create_progression_bracket_v188(text,jsonb) from public,anon,authenticated;
create or replace function public.create_progression_bracket_v188(p_tournament_id text,p_plan jsonb)
returns jsonb language sql security invoker set search_path='' as $$select private.create_progression_bracket_v188(p_tournament_id,p_plan)$$;
grant usage on schema private to authenticated;
grant execute on function private.create_progression_bracket_v188(text,jsonb) to authenticated;
revoke all on function public.create_progression_bracket_v188(text,jsonb) from public,anon;
grant execute on function public.create_progression_bracket_v188(text,jsonb) to authenticated;

create or replace function private.advance_bracket_v188()
returns trigger language plpgsql security definer set search_path='' as $$
declare s public.knockout_slots%rowtype; target record; winner text;loser text;wn text;ln text;desired text;desired_name text;old_id text;hp integer;ap integer; side text;src jsonb;
begin
 select * into s from public.knockout_slots where match_id=new.id and bracket_engine='v188' limit 1;
 if not found then return new;end if;
 perform pg_advisory_xact_lock(hashtext('bracket-result:'||new.tournament_id));
 if lower(new.status) in('completed','finished','ended','ft','full time','full-time','full_time') and upper(coalesce(new.publication_status,''))='PUBLISHED' and not coalesce(new.result_under_review,false) then
  hp:=coalesce(new.home_score_pens,new.home_penalty_score);ap:=coalesce(new.away_score_pens,new.away_penalty_score);
  if new.home_score>new.away_score or (new.home_score=new.away_score and coalesce(new.went_to_pens,false) and hp>ap) then
   winner:=new.home_team_id;wn:=new.home_team_name;loser:=new.away_team_id;ln:=new.away_team_name;
  elsif new.away_score>new.home_score or (new.home_score=new.away_score and coalesce(new.went_to_pens,false) and ap>hp) then
   winner:=new.away_team_id;wn:=new.away_team_name;loser:=new.home_team_id;ln:=new.home_team_name;
  else raise exception 'A knockout result needs a winner. Resolve the penalty shootout before publishing';end if;
 end if;
 for target in select k.*,m.status match_status from public.knockout_slots k join public.matches m on m.id=k.match_id
  where k.tournament_id=new.tournament_id and k.bracket_engine='v188' and (k.home_source->>'match_id'=new.id or k.away_source->>'match_id'=new.id) for update of k,m loop
  foreach side in array array['home','away'] loop
   src:=case when side='home' then target.home_source else target.away_source end;
   if src->>'match_id' is distinct from new.id then continue;end if;
   desired:=case when src?'loser' then loser else winner end;desired_name:=case when src?'loser' then ln else wn end;
   old_id:=case when side='home' then target.home_team_id else target.away_team_id end;
   if old_id is not distinct from desired then continue;end if;
   if lower(target.match_status) not in('scheduled','upcoming','pending','draft') then raise exception 'The next match has started. Resolve it before changing this qualifier';end if;
   if side='home' then
    update public.knockout_slots set home_team_id=desired,home_team_name=desired_name where id=target.id;
    update public.matches set home_team_id=desired,home_team_name=coalesce(desired_name,''),updated_at=now() where id=target.match_id;
   else
    update public.knockout_slots set away_team_id=desired,away_team_name=desired_name where id=target.id;
    update public.matches set away_team_id=desired,away_team_name=coalesce(desired_name,''),updated_at=now() where id=target.match_id;
   end if;
  end loop;
 end loop;
 update public.knockout_slots set winner_team_id=winner,home_score_90=new.home_score,away_score_90=new.away_score,home_score_pens=hp,away_score_pens=ap,went_to_pens=coalesce(new.went_to_pens,false),status=case when winner is null then 'pending' else 'Completed' end where id=s.id;
 return new;
end $$;
revoke all on function private.advance_bracket_v188() from public,anon,authenticated;
drop trigger if exists advance_bracket_v188 on public.matches;
create trigger advance_bracket_v188 after update of status,publication_status,result_under_review,home_score,away_score,home_score_pens,away_score_pens,home_penalty_score,away_penalty_score,went_to_pens on public.matches for each row execute function private.advance_bracket_v188();

-- Leave old brackets on their original progression path.
do $patch$
declare definition text;
begin
 select pg_get_functiondef('public.advance_validated_knockout_result(text)'::regprocedure) into definition;
 if position('explicit_bracket_v188' in definition)=0 then
  definition:=regexp_replace(definition,'begin',E'begin\n  if exists(select 1 from public.knockout_slots where match_id=p_match_id and bracket_engine=''v188'') then return jsonb_build_object(''advanced'',false,''reason'',''explicit_bracket_v188'');end if;','i');
  execute definition;
 end if;
 select pg_get_functiondef('private.advance_group_stage_v155(text)'::regprocedure) into definition;
 if position('explicit_bracket_v188' in definition)=0 then
  definition:=regexp_replace(definition,'begin',E'begin\n  if exists(select 1 from public.tournaments where id=p_tournament and qualification_rules->>''bracket_engine''=''v188'') then return jsonb_build_object(''advanced'',false,''reason'',''explicit_bracket_v188'');end if;','i');
  execute definition;
 end if;
 select pg_get_functiondef('public.auto_seed_group_knockout(text)'::regprocedure) into definition;
 if position('explicit_bracket_v188' in definition)=0 then
  definition:=regexp_replace(definition,'begin',E'begin\n  if exists(select 1 from public.tournaments where id=p_tournament_id and qualification_rules->>''bracket_engine''=''v188'') then return jsonb_build_object(''advanced'',false,''reason'',''explicit_bracket_v188'');end if;','i');
  execute definition;
 end if;
end $patch$;
notify pgrst,'reload schema';
