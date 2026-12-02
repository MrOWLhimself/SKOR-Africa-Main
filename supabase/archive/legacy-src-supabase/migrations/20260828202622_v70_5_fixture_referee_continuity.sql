create or replace function public.v70_5_generate_fixtures(
  p_tournament_id text,
  p_stage text default 'group',
  p_num_groups integer default 1,
  p_teams_advance_per_group integer default 2
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_t public.tournaments%rowtype;
  v_stage public.tournament_stages%rowtype;
  v_stage_type text := lower(coalesce(p_stage,'group'));
  v_team_ids text[];
  v_team_names text[];
  v_team_count integer := 0;
  v_existing integer := 0;
  v_groups integer := greatest(1,coalesce(p_num_groups,1));
  v_take integer := greatest(1,coalesce(p_teams_advance_per_group,2));
  v_i integer;
  v_j integer;
  v_g integer;
  v_round integer;
  v_fixture_count integer := 0;
  v_round_number integer := 1;
  v_current_count integer;
  v_slot_count integer;
  v_slot integer;
  v_round_name text;
  v_previous_round_name text;
  v_match_id text;
  v_home_id text;
  v_away_id text;
  v_home_name text;
  v_away_name text;
  v_home_placeholder text;
  v_away_placeholder text;
  v_has_group_standings boolean := false;
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  if v_stage_type not in ('group','league','knockout') then raise exception 'Unsupported fixture stage: %', v_stage_type; end if;
  if not private.can_manage_tournament(p_tournament_id) and not private.current_user_is_admin() then
    raise exception 'Organizer permission required';
  end if;

  select * into v_t from public.tournaments where id=p_tournament_id for update;
  if not found then raise exception 'Tournament not found'; end if;

  select count(*) into v_existing
  from public.tournament_stages
  where tournament_id=p_tournament_id and lower(coalesce(stage_type,''))=v_stage_type;
  if v_existing>0 then raise exception 'FIXTURE_STAGE_EXISTS: % fixtures already exist', v_stage_type; end if;

  select array_agg(id order by name,id), array_agg(name order by name,id), count(*)
    into v_team_ids,v_team_names,v_team_count
  from public.teams
  where tournament_id=p_tournament_id
    and lower(coalesce(registration_status,'')) in ('approved','confirmed');

  if v_team_count<2 then raise exception 'Approve at least two teams before generating fixtures'; end if;

  if v_stage_type='knockout' then
    select exists(
      select 1 from public.standings
      where tournament_id=p_tournament_id and nullif(trim(coalesce(group_name,'')),'') is not null
    ) into v_has_group_standings;

    if v_has_group_standings then
      with ranked as (
        select s.team_id,t.name as team_name,s.group_name,
               row_number() over (
                 partition by s.group_name
                 order by coalesce(s.rank_position,999999), coalesce(s.points,0) desc,
                          coalesce(s.goal_difference,s.points_difference,0) desc,
                          coalesce(s.goals_for,s.points_scored,0) desc, t.name
               ) as rn
        from public.standings s
        join public.teams t on t.id=s.team_id and t.tournament_id=p_tournament_id
        where s.tournament_id=p_tournament_id
          and nullif(trim(coalesce(s.group_name,'')),'') is not null
          and lower(coalesce(t.registration_status,'')) in ('approved','confirmed')
      ), qualified as (
        select * from ranked where rn<=v_take
      )
      select array_agg(team_id order by group_name,rn),array_agg(team_name order by group_name,rn),count(*)
        into v_team_ids,v_team_names,v_team_count
      from qualified;
    end if;

    if v_team_count<2 or (v_team_count & (v_team_count-1))<>0 then
      raise exception 'Automatic knockout requires 2, 4, 8, 16 or 32 qualified teams. Current field: %',v_team_count;
    end if;
  end if;

  insert into public.tournament_stages(
    tournament_id,stage_name,stage_type,stage_order,status,teams_advance,created_by
  ) values (
    p_tournament_id,
    case v_stage_type when 'group' then 'Group Stage' when 'league' then 'League' else 'Knockout' end,
    v_stage_type,
    coalesce((select max(stage_order)+1 from public.tournament_stages where tournament_id=p_tournament_id),1),
    'upcoming',
    case when v_stage_type='group' then v_take else null end,
    auth.uid()
  ) returning * into v_stage;

  if v_stage_type='group' then
    v_groups:=least(v_groups,v_team_count);
    for v_g in 1..v_groups loop
      insert into public.tournament_groups(tournament_id,stage_id,group_name,group_order)
      values(p_tournament_id,v_stage.id,'Group '||chr(64+v_g),v_g);
      v_round:=1;
      for v_i in 1..v_team_count loop
        if ((v_i-1)%v_groups)+1<>v_g then continue; end if;
        update public.teams set group_number=v_g where id=v_team_ids[v_i];
        for v_j in (v_i+1)..v_team_count loop
          if v_j>v_team_count then exit; end if;
          if ((v_j-1)%v_groups)+1<>v_g then continue; end if;
          insert into public.matches(
            tournament_id,competition_id,season_id,stage_id,home_team_id,away_team_id,
            home_team_name,away_team_name,status,stage,group_name,round_number,round_name,created_by
          ) values (
            p_tournament_id,v_t.competition_id,v_t.season_id,v_stage.id,v_team_ids[v_i],v_team_ids[v_j],
            v_team_names[v_i],v_team_names[v_j],'Scheduled','Group '||chr(64+v_g),'Group '||chr(64+v_g),v_round,'Group '||chr(64+v_g),auth.uid()
          );
          v_fixture_count:=v_fixture_count+1;
          v_round:=v_round+1;
        end loop;
      end loop;
    end loop;

  elsif v_stage_type='league' then
    v_round:=1;
    for v_i in 1..(v_team_count-1) loop
      for v_j in (v_i+1)..v_team_count loop
        insert into public.matches(
          tournament_id,competition_id,season_id,stage_id,home_team_id,away_team_id,
          home_team_name,away_team_name,status,stage,round_number,round_name,created_by
        ) values (
          p_tournament_id,v_t.competition_id,v_t.season_id,v_stage.id,v_team_ids[v_i],v_team_ids[v_j],
          v_team_names[v_i],v_team_names[v_j],'Scheduled','League',v_round,'Round '||v_round,auth.uid()
        );
        v_fixture_count:=v_fixture_count+1;
        v_round:=v_round+1;
      end loop;
    end loop;

  else
    v_current_count:=v_team_count;
    v_round_number:=1;
    v_previous_round_name:=null;
    while v_current_count>=2 loop
      v_round_name:=case
        when v_current_count=2 then 'Final'
        when v_current_count=4 then 'Semi-Final'
        when v_current_count=8 then 'Quarter-Final'
        else 'Round of '||v_current_count
      end;
      v_slot_count:=v_current_count/2;
      for v_slot in 1..v_slot_count loop
        if v_round_number=1 then
          v_home_id:=v_team_ids[(v_slot-1)*2+1];
          v_away_id:=v_team_ids[(v_slot-1)*2+2];
          v_home_name:=v_team_names[(v_slot-1)*2+1];
          v_away_name:=v_team_names[(v_slot-1)*2+2];
          v_home_placeholder:=null;
          v_away_placeholder:=null;
        else
          v_home_id:=null; v_away_id:=null;
          v_home_name:=null; v_away_name:=null;
          v_home_placeholder:='Winner '||v_previous_round_name||' '||((v_slot-1)*2+1);
          v_away_placeholder:='Winner '||v_previous_round_name||' '||(v_slot*2);
        end if;
        v_match_id:=gen_random_uuid()::text;
        insert into public.matches(
          id,tournament_id,competition_id,season_id,stage_id,home_team_id,away_team_id,
          home_team_name,away_team_name,status,stage,round_number,round_name,created_by
        ) values (
          v_match_id,p_tournament_id,v_t.competition_id,v_t.season_id,v_stage.id,v_home_id,v_away_id,
          coalesce(v_home_name,v_home_placeholder),coalesce(v_away_name,v_away_placeholder),'Scheduled','Knockout',v_round_number,v_round_name,auth.uid()
        );
        insert into public.knockout_slots(
          tournament_id,season_id,round_name,round_number,slot_number,
          home_team_id,away_team_id,home_team_name,away_team_name,
          home_placeholder,away_placeholder,match_id,status,is_final
        ) values (
          p_tournament_id,v_t.season_id,v_round_name,v_round_number,v_slot,
          v_home_id,v_away_id,v_home_name,v_away_name,
          v_home_placeholder,v_away_placeholder,v_match_id,'pending',v_current_count=2
        );
        v_fixture_count:=v_fixture_count+1;
      end loop;
      v_previous_round_name:=v_round_name;
      v_current_count:=v_slot_count;
      v_round_number:=v_round_number+1;
    end loop;
  end if;

  return jsonb_build_object(
    'success',true,'stage_id',v_stage.id,'stage',v_stage_type,
    'approved_teams',v_team_count,'fixtures_count',v_fixture_count,
    'message',case when v_stage_type='knockout' then 'Complete knockout bracket created. Future rounds populate automatically at Full Time.' else 'Fixtures generated from approved teams only.' end
  );
end;
$$;

revoke all on function public.v70_5_generate_fixtures(text,text,integer,integer) from public;
revoke all on function public.v70_5_generate_fixtures(text,text,integer,integer) from anon;
grant execute on function public.v70_5_generate_fixtures(text,text,integer,integer) to authenticated;
