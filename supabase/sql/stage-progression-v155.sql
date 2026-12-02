alter table public.competition_stages add column if not exists auto_advance boolean not null default false;
alter table public.competition_stages add column if not exists progression_error text;
create or replace function private.advance_group_stage_v155(p_tournament text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare g public.competition_stages%rowtype;k public.competition_stages%rowtype;grp record;fixture record;
 qualifiers jsonb:='[]'; ranked jsonb; teams integer;expected integer;played integer;total integer;
 count_groups integer:=0;slots integer;round_size integer;round_no integer:=1;slot integer;label text;
 home jsonb;away jsonb;mid text;ids text[];existing_ids text[];v_count integer;v_stage text;err text;
begin
 perform pg_advisory_xact_lock(hashtext('stage-progress:'||p_tournament));
 select * into g from public.competition_stages where tournament_id=p_tournament and auto_advance and is_current and stage_type='group' order by order_index limit 1 for update;
 if not found then return jsonb_build_object('advanced',false,'reason','not_enabled');end if;
 select * into k from public.competition_stages where season_id=g.season_id and order_index>g.order_index and stage_type='knockout' order by order_index limit 1 for update;
 if not found then return jsonb_build_object('advanced',false,'reason','prepare_next_stage');end if;
 if g.qualifiers_per_group<>2 then return jsonb_build_object('advanced',false,'reason','automatic_draw_requires_two_qualifiers');end if;
 for grp in select * from public.tournament_groups where tournament_id=p_tournament order by group_order,group_name loop
  count_groups:=count_groups+1;
  select count(*) into teams from public.group_teams where group_id=grp.id;
  expected:=teams*(teams-1)/2*case when g.home_away then 2 else 1 end;
  select count(*),count(*) filter(where lower(m.status) in('completed','finished','ended','full time','full_time','ft') and upper(coalesce(m.publication_status,''))='PUBLISHED' and not coalesce(m.result_under_review,false)) into total,played
   from public.matches m where m.tournament_id=p_tournament and m.group_name=grp.group_name and (m.stage_id in(g.id,'stage-projection-'||g.id) or lower(replace(coalesce(m.stage,''),'_',' '))='group stage');
  if teams<2 or total<expected or played<>total then return jsonb_build_object('advanced',false,'reason','group_stage_incomplete');end if;
  with unique_rows as (
   select distinct on(s.team_id) s.* from public.standings s where s.tournament_id=p_tournament and s.group_name=grp.group_name and (s.stage_id is null or s.stage_id in(g.id,'stage-projection-'||g.id))
   order by s.team_id,(s.stage_id=g.id) desc nulls last,s.updated_at desc nulls last
  ), positions as (select *,row_number() over(order by points desc,goal_difference desc,goals_for desc,goals_against asc,won desc,team_id) pos from unique_rows)
  select jsonb_agg(jsonb_build_object('id',team_id,'name',team_name,'points',points,'gd',goal_difference,'gf',goals_for,'ga',goals_against,'won',won) order by pos) into ranked from positions;
  if coalesce(jsonb_array_length(ranked),0)<>teams then raise exception 'Group standings are incomplete';end if;
  -- Do not choose a winner or eliminate a team by alphabetical order when the sporting tiebreaks are unresolved.
  for slot in 0..least(1,teams-2) loop
   if ((ranked->slot) - 'id' - 'name')=((ranked->(slot+1)) - 'id' - 'name') then raise exception 'Resolve tied qualification positions in % before advancing',grp.group_name;end if;
  end loop;
  qualifiers:=qualifiers||jsonb_build_array(jsonb_build_object('winner',ranked->0,'runner',ranked->1));
 end loop;
 if count_groups<>g.groups_count or count_groups<2 or mod(count_groups,2)<>0 then raise exception 'Complete the configured groups before advancing';end if;
 slots:=count_groups; if (slots & (slots-1))<>0 then raise exception 'This automatic bracket requires a power-of-two qualifier count';end if;
 if exists(select 1 from public.matches m where m.tournament_id=p_tournament and m.stage_id in(k.id,'stage-projection-'||k.id) and lower(m.status) not in('scheduled','upcoming','draft','pending')) then raise exception 'Knockout already started; organizer review required';end if;
 v_stage:='stage-projection-'||k.id;
 -- Repair the legacy R16 builder's four mislabeled semi-finals as quarter-finals.
 if slots=8 and (select count(*) from public.matches where tournament_id=p_tournament and stage_id in(k.id,v_stage) and round_name='Semi-finals')=4
  and not exists(select 1 from public.matches where tournament_id=p_tournament and stage_id in(k.id,v_stage) and round_name ilike '%quarter%') then
  update public.matches set round_name='Quarter-finals' where tournament_id=p_tournament and stage_id in(k.id,v_stage) and round_name='Semi-finals';
 end if;
 round_size:=slots;
 while round_size>=1 loop
  label:=case round_size when 1 then 'Final' when 2 then 'Semi-finals' when 4 then 'Quarter-finals' else 'Round of '||(round_size*2) end;
  select array_agg(m.id order by m.created_at,m.id) into existing_ids from public.matches m where m.tournament_id=p_tournament and m.stage_id in(k.id,v_stage) and lower(m.round_name)=lower(label);
  if coalesce(array_length(existing_ids,1),0)>round_size then raise exception 'Prepared bracket has too many matches in %',label;end if;
  for slot in 1..round_size loop
   home:=null;away:=null;
   if round_no=1 then
    home:=qualifiers->(slot-1)->'winner';
    away:=qualifiers->(case when mod(slot,2)=1 then slot else slot-2 end)->'runner';
   end if;
   mid:=existing_ids[slot];
   if mid is null then
    mid:=gen_random_uuid()::text;
    insert into public.matches(id,tournament_id,competition_id,season_id,stage_id,stage,round_name,round_number,status,home_score,away_score,home_team_id,home_team_name,away_team_id,away_team_name,created_by)
    values(mid,p_tournament,g.competition_id,g.season_id,v_stage,'knockout',label,round_no,'Scheduled',0,0,home->>'id',coalesce(home->>'name',''),away->>'id',coalesce(away->>'name',''),g.created_by);
   else
    update public.matches set round_number=round_no,home_team_id=home->>'id',home_team_name=coalesce(home->>'name',''),away_team_id=away->>'id',away_team_name=coalesce(away->>'name','') where id=mid;
   end if;
   insert into public.knockout_slots(id,tournament_id,season_id,round_name,round_number,slot_number,match_id,status,is_final,home_team_id,home_team_name,away_team_id,away_team_name)
    select 'auto-stage:'||mid,p_tournament,g.season_id,label,round_no,slot,mid,'pending',round_size=1,home->>'id',home->>'name',away->>'id',away->>'name'
    where not exists(select 1 from public.knockout_slots where match_id=mid);
  end loop;
  round_size:=round_size/2;round_no:=round_no+1;
 end loop;
 for fixture in select * from public.matches where tournament_id=p_tournament and stage_id in(k.id,v_stage) and (round_name ilike '%3rd%' or round_name ilike '%third%') loop
  insert into public.knockout_slots(id,tournament_id,season_id,round_name,round_number,slot_number,match_id,status,is_final)
   select 'auto-stage:'||fixture.id,p_tournament,g.season_id,'Third place',round_no,1,fixture.id,'pending',false where not exists(select 1 from public.knockout_slots where match_id=fixture.id);
 end loop;
 update public.competition_stages set status='Completed',is_current=false,is_active=false,progression_error=null where id=g.id;
 update public.competition_stages set status='Active',is_current=true,is_active=true,fixtures_generated=true where id=k.id;
 update public.matches set publication_status='LIVE' where tournament_id=p_tournament and stage_id in(k.id,v_stage) and lower(status) in('scheduled','upcoming','pending');
 return jsonb_build_object('advanced',true,'stage_id',k.id);
exception when others then
 get stacked diagnostics err=message_text;
 update public.competition_stages set progression_error=err where id=g.id;
 return jsonb_build_object('advanced',false,'reason',err);
end $$;
revoke all on function private.advance_group_stage_v155(text) from public,anon,authenticated;
create or replace function private.group_stage_after_result_v155() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.waug_event_id is null and (old.status,old.home_score,old.away_score,old.publication_status,old.result_under_review) is distinct from (new.status,new.home_score,new.away_score,new.publication_status,new.result_under_review) then
  perform private.advance_group_stage_v155(new.tournament_id);
 end if;
 return new;
end $$;
revoke all on function private.group_stage_after_result_v155() from public,anon,authenticated;
create trigger zz_group_stage_after_result_v155 after update on public.matches for each row execute function private.group_stage_after_result_v155();
-- Enable the organizer's requested workflow for this active edition only.
update public.competition_stages set auto_advance=true where id='5074667e-cf99-482a-8206-0c35a826eb8a';
notify pgrst,'reload schema';
