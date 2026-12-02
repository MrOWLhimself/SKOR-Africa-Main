-- V74.6.12: one-action first-stage -> knockout transition.
-- Reads the saved automation recipe, validates completion, selects qualifiers from
-- the final group/league table, preserves the completed stage, and creates the full bracket.

create or replace function public.v74_6_12_start_next_stage(p_tournament_id text)
returns jsonb
language plpgsql
security definer
set search_path='public','private'
as $$
declare
  t public.tournaments%rowtype;
  rules jsonb;
  fmt text;
  take_per_group integer;
  playoff_field integer;
  incomplete integer;
  existing_ko integer;
  qualifier_ids text[];
  qualifier_names text[];
  qualifier_count integer;
  v_stage public.tournament_stages%rowtype;
  current_count integer;
  round_number integer := 1;
  slot_count integer;
  slot integer;
  round_name text;
  previous_round_name text;
  match_id text;
  home_id text;
  away_id text;
  home_name text;
  away_name text;
  fixture_count integer := 0;
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  if not private.can_manage_tournament(p_tournament_id) and not private.current_user_is_admin() then
    raise exception 'Organizer permission required';
  end if;

  select * into t from public.tournaments where id=p_tournament_id for update;
  if not found then raise exception 'Tournament not found'; end if;

  rules := coalesce(t.qualification_rules,'{}'::jsonb);
  fmt := lower(coalesce(rules->>'format',t.tournament_type,''));
  take_per_group := greatest(1,coalesce(nullif(rules->>'qualify_per_group','')::integer,2));
  playoff_field := greatest(2,coalesce(nullif(rules->>'playoff_field','')::integer,nullif(rules->>'knockout_field','')::integer,4));

  if fmt not in ('group_knockout','group + knockout','groups + knockout','league_knockout','league + knockout','league_playoff','league + playoff') then
    raise exception 'This competition format has no configured knockout transition';
  end if;

  select count(*) into existing_ko from public.matches
  where tournament_id=p_tournament_id and lower(coalesce(stage,''))='knockout';
  if existing_ko>0 then raise exception 'Knockout stage already exists'; end if;

  select count(*) into incomplete from public.matches
  where tournament_id=p_tournament_id
    and lower(coalesce(stage,''))<>'knockout'
    and lower(coalesce(status,'')) not in ('completed','finished','full time','full-time','ft');
  if incomplete>0 then raise exception 'Finish the current stage before starting the knockout stage'; end if;

  if fmt in ('group_knockout','group + knockout','groups + knockout') then
    with ranked as (
      select s.team_id,t2.name as team_name,s.group_name,
             row_number() over (
               partition by s.group_name
               order by coalesce(s.rank_position,999999),coalesce(s.points,0) desc,
                        coalesce(s.goal_difference,s.points_difference,0) desc,
                        coalesce(s.goals_for,s.points_scored,0) desc,t2.name
             ) rn
      from public.standings s
      join public.teams t2 on t2.id=s.team_id and t2.tournament_id=p_tournament_id
      where s.tournament_id=p_tournament_id
        and nullif(trim(coalesce(s.group_name,'')),'') is not null
        and lower(coalesce(t2.registration_status,'')) in ('approved','confirmed')
    ), qualified as (
      select * from ranked where rn<=take_per_group
    )
    select array_agg(team_id order by rn,group_name),array_agg(team_name order by rn,group_name),count(*)
      into qualifier_ids,qualifier_names,qualifier_count
    from qualified;
  else
    select array_agg(x.team_id order by x.pos),array_agg(x.team_name order by x.pos),count(*)
      into qualifier_ids,qualifier_names,qualifier_count
    from (
      select s.team_id,t2.name team_name,
             row_number() over(order by coalesce(s.rank_position,999999),coalesce(s.points,0) desc,
                                      coalesce(s.goal_difference,s.points_difference,0) desc,
                                      coalesce(s.goals_for,s.points_scored,0) desc,t2.name) pos
      from public.standings s
      join public.teams t2 on t2.id=s.team_id and t2.tournament_id=p_tournament_id
      where s.tournament_id=p_tournament_id
        and lower(coalesce(t2.registration_status,'')) in ('approved','confirmed')
        and nullif(trim(coalesce(s.group_name,'')),'') is null
      order by pos
      limit playoff_field
    ) x;
  end if;

  if qualifier_count is null or qualifier_count<2 then raise exception 'No valid qualifiers could be determined from the final standings'; end if;
  if (qualifier_count & (qualifier_count-1))<>0 then
    raise exception 'Automatic knockout requires 2, 4, 8, 16 or 32 qualifiers. Current field: %',qualifier_count;
  end if;

  -- Preserve the completed stage. We never delete or rewrite its fixtures/table.
  update public.tournament_stages
  set status='completed'
  where tournament_id=p_tournament_id and lower(coalesce(stage_type,''))<>'knockout' and lower(coalesce(status,''))<>'completed';

  insert into public.tournament_stages(tournament_id,stage_name,stage_type,stage_order,status,created_by)
  values(p_tournament_id,'Knockout','knockout',coalesce((select max(stage_order)+1 from public.tournament_stages where tournament_id=p_tournament_id),1),'upcoming',auth.uid())
  returning * into v_stage;

  current_count := qualifier_count;
  while current_count>=2 loop
    round_name := case when current_count=2 then 'Final' when current_count=4 then 'Semi-Final' when current_count=8 then 'Quarter-Final' else 'Round of '||current_count end;
    slot_count := current_count/2;
    for slot in 1..slot_count loop
      if round_number=1 then
        home_id:=qualifier_ids[(slot-1)*2+1]; away_id:=qualifier_ids[(slot-1)*2+2];
        home_name:=qualifier_names[(slot-1)*2+1]; away_name:=qualifier_names[(slot-1)*2+2];
      else
        home_id:=null; away_id:=null;
        home_name:='Winner '||previous_round_name||' '||((slot-1)*2+1);
        away_name:='Winner '||previous_round_name||' '||(slot*2);
      end if;
      match_id:=gen_random_uuid()::text;
      insert into public.matches(id,tournament_id,competition_id,season_id,stage_id,home_team_id,away_team_id,home_team_name,away_team_name,status,stage,round_number,round_name,created_by)
      values(match_id,p_tournament_id,t.competition_id,t.season_id,v_stage.id,home_id,away_id,home_name,away_name,'Scheduled','Knockout',round_number,round_name,auth.uid());
      insert into public.knockout_slots(tournament_id,season_id,round_name,round_number,slot_number,home_team_id,away_team_id,home_team_name,away_team_name,home_placeholder,away_placeholder,match_id,status,is_final)
      values(p_tournament_id,t.season_id,round_name,round_number,slot,home_id,away_id,
             case when round_number=1 then home_name else null end,case when round_number=1 then away_name else null end,
             case when round_number>1 then home_name else null end,case when round_number>1 then away_name else null end,
             match_id,'pending',current_count=2);
      fixture_count:=fixture_count+1;
    end loop;
    previous_round_name:=round_name;
    current_count:=slot_count;
    round_number:=round_number+1;
  end loop;

  return jsonb_build_object('success',true,'transition','knockout','stage_id',v_stage.id,
    'qualified_teams',qualifier_count,'fixtures_count',fixture_count,'stage_history_preserved',true,
    'message',format('%s qualified teams moved into the knockout stage. The completed first stage remains available in history.',qualifier_count));
end;
$$;

revoke all on function public.v74_6_12_start_next_stage(text) from public,anon;
grant execute on function public.v74_6_12_start_next_stage(text) to authenticated;
