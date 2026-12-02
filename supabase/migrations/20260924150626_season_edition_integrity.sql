-- Preserve the independently named season edition. Existing projection behavior otherwise stays intact.
create or replace function public.sync_tournament_to_competition_projection()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_has_active boolean;
  v_year numeric;
begin
  if new.season_id is not null then
    update public.seasons s
       set tournament_id = new.id,
           competition_id = coalesce(new.competition_id, s.competition_id),
           status = case when lower(coalesce(new.status,'')) in ('ended','completed') then 'Ended' else new.status end,
           start_date = coalesce(new.start_date, s.start_date),
           end_date = coalesce(new.end_date, s.end_date),
           champion_team_id = coalesce(new.champion_team_id, s.champion_team_id),
           champion_team_name = coalesce(new.champion_team_name, s.champion_team_name),
           top_scorer_name = coalesce(new.top_scorer_name, s.top_scorer_name),
           top_scorer_goals = coalesce(new.top_scorer_goals, s.top_scorer_goals),
           awards = coalesce(new.awards, s.awards),
           updated_at = now()
     where s.id = new.season_id or s.tournament_id = new.id;
  end if;

  update public.competition_hall_of_fames h
     set season_start_date = coalesce(new.start_date, h.season_start_date),
         season_end_date = coalesce(new.end_date, h.season_end_date),
         season_name = coalesce(new.name, h.season_name),
         updated_at = now()
   where h.tournament_id = new.id
      or (new.season_id is not null and h.season_id = new.season_id);

  if new.competition_id is not null then
    select exists(
      select 1 from public.tournaments t
       where t.competition_id = new.competition_id
         and t.id <> new.id
         and lower(coalesce(t.status,'')) not in ('ended','completed','cancelled','canceled')
    ) into v_has_active;

    update public.competitions c
       set status = case
         when lower(coalesce(new.status,'')) in ('ended','completed') and not v_has_active then 'Completed'
         when lower(coalesce(new.status,'')) not in ('ended','completed','cancelled','canceled') then 'Active'
         else c.status
       end,
       updated_at = now()
     where c.id = new.competition_id;
  end if;

  if lower(coalesce(new.status,'')) in ('ended','completed') and new.competition_id is not null and new.champion_team_name is not null then
    v_year := coalesce(extract(year from new.end_date), extract(year from new.start_date), extract(year from now()));
    insert into public.competition_hall_of_fames(
      id, competition_id, season_id, tournament_id, team_id, club_id, record_type, value,
      notes, season_year, season_name, team_name, club_name, title, competition_name,
      is_all_time, source, verified, season_start_date, season_end_date, created_at, updated_at
    )
    select
      coalesce((select id from public.competition_hall_of_fames where competition_id=new.competition_id and tournament_id=new.id and record_type='season_champion' limit 1), gen_random_uuid()::text),
      new.competition_id, new.season_id, new.id, new.champion_team_id,
      (select club_id from public.teams where id=new.champion_team_id limit 1),
      'season_champion',1, coalesce(new.name,'Tournament') || ' champions', v_year, new.name,
      new.champion_team_name,
      (select name from public.teams where id=new.champion_team_id limit 1),
      'Champions', (select name from public.competitions where id=new.competition_id), false,'tournament_projection',true,
      new.start_date,new.end_date,now(),now()
    on conflict (id) do update set
      team_id=excluded.team_id, club_id=excluded.club_id, team_name=excluded.team_name, club_name=excluded.club_name,
      season_name=excluded.season_name, season_year=excluded.season_year, season_start_date=excluded.season_start_date,
      season_end_date=excluded.season_end_date, verified=true, updated_at=now();
  end if;
  return new;
end;
$$;

-- SECURITY INVOKER retains the existing table RLS for every write.
drop trigger if exists trg_sync_tournament_to_competition_projection on public.tournaments;
create trigger trg_sync_tournament_to_competition_projection
after insert or update of status,start_date,end_date,champion_team_id,champion_team_name,top_scorer_name,top_scorer_goals,awards,name,competition_id,season_id
on public.tournaments for each row execute function public.sync_tournament_to_competition_projection();

create or replace function public.create_competition_season_v1(
  p_competition_id text, p_request_id uuid, p_details jsonb,
  p_stages jsonb default '[]', p_invited_team_ids text[] default '{}'
) returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
  c public.competitions%rowtype;
  s public.seasons%rowtype;
  source_team public.teams%rowtype;
  v_sid text := 'season-' || p_request_id::text;
  v_tid text := 'tournament-' || p_request_id::text;
  v_team text;
  v_source text;
  v_stage jsonb;
  v_year integer := (p_details->>'year')::integer;
  v_name text := trim(p_details->>'name');
  v_format text := p_details->>'tournament_type';
  v_start date := nullif(p_details->>'start_date','')::date;
  v_end date := nullif(p_details->>'end_date','')::date;
  v_max integer := coalesce((p_details->>'max_teams')::integer,16);
  v_fee numeric := coalesce((p_details->>'registration_fee')::numeric,0);
  v_win integer := coalesce((p_details->>'victory_points')::integer,3);
  v_draw integer := coalesce((p_details->>'draw_points')::integer,1);
  v_loss integer := coalesce((p_details->>'defeat_points')::integer,0);
  v_part boolean := coalesce((p_details->>'allow_part_payment')::boolean,false);
  v_deposit integer := coalesce((p_details->>'minimum_deposit_percent')::integer,100);
  v_sport_slug text;
begin
  if auth.uid() is null or not coalesce(private.can_manage_competition(p_competition_id),false) then
    raise exception 'Competition manager access required';
  end if;
  if p_request_id is null then raise exception 'Creation request ID required'; end if;
  -- Serialize creation within the competition, including duplicate request retries.
  select * into c from public.competitions where id=p_competition_id for update;
  if not found then raise exception 'Competition not found'; end if;
  select * into s from public.seasons where id=v_sid;
  if found then
    if s.competition_id is distinct from c.id or s.tournament_id is distinct from v_tid
       or not exists(select 1 from public.tournaments where id=v_tid and season_id=s.id and competition_id=c.id) then
      raise exception 'Creation request refers to an inconsistent edition';
    end if;
    return jsonb_build_object('season_id',s.id,'tournament_id',v_tid,'competition_id',c.id,'reused',true);
  end if;
  if coalesce(v_name,'')='' or v_year is null or v_year < 1900 or v_year > 3000 then
    raise exception 'A season name and valid year are required';
  end if;
  if v_format is null or v_format not in ('League','Knockout','Group + Knockout','League + Knockout','Round Robin','Round Robin + Knockout') then
    raise exception 'Unsupported season format';
  end if;
  if v_max < 2 or v_fee < 0 or v_deposit < 0 or v_deposit > 100 or v_end < v_start then
    raise exception 'Invalid season dates, capacity or payment settings';
  end if;
  if p_stages is null or jsonb_typeof(p_stages) <> 'array' or jsonb_array_length(p_stages)=0 then
    raise exception 'At least one season stage is required';
  end if;
  select slug into v_sport_slug from public.platform_sports
    where lower(name)=lower(c.sport) and is_active=true limit 1;
  if v_sport_slug is null then raise exception 'Competition sport is unavailable'; end if;

  insert into public.tournaments
    (id,competition_id,name,slug,sport,tournament_type,status,is_public,accent_color,max_teams,registration_fee,
     start_date,end_date,victory_points,draw_points,defeat_points,allow_part_payment,minimum_deposit_percent,created_by)
  values (v_tid,c.id,c.name || ' — ' || v_name,coalesce(c.slug,'competition') || '-' || p_request_id::text,
    c.sport,v_format,'Draft',c.is_public,coalesce(c.accent_color,'#BFFE00'),v_max,v_fee,v_start,v_end,
    v_win,v_draw,v_loss,v_part,v_deposit,auth.uid());
  perform public.attach_sport_engine('tournament',v_tid,v_sport_slug,'platform-default');
  insert into public.seasons
    (id,competition_id,tournament_id,year,name,tournament_type,status,start_date,end_date,max_teams,
     registration_fee,victory_points,draw_points,defeat_points,allow_part_payment,minimum_deposit_percent,created_by)
  values (v_sid,c.id,v_tid,v_year,v_name,v_format,'Draft',v_start,v_end,v_max,v_fee,v_win,v_draw,v_loss,v_part,v_deposit,auth.uid());
  update public.tournaments set season_id=v_sid where id=v_tid;
  if not found then raise exception 'Tournament link could not be saved'; end if;
  update public.competitions set current_season_id=v_sid where id=c.id;
  if not found then raise exception 'Current season could not be saved'; end if;

  for v_stage in select value from jsonb_array_elements(p_stages) loop
    insert into public.competition_stages
      (competition_id,season_id,tournament_id,name,slug,stage_type,format,order_index,is_active,status,
       fixtures_generated,home_away,groups_count,teams_per_group,qualifiers_per_group,created_by)
    values (c.id,v_sid,v_tid,v_stage->>'name',v_stage->>'slug',v_stage->>'stage_type',v_stage->>'format',
      (v_stage->>'order_index')::integer,coalesce((v_stage->>'is_active')::boolean,false),'Draft',false,false,
      coalesce((v_stage->>'groups_count')::integer,1),coalesce((v_stage->>'teams_per_group')::integer,4),
      coalesce((v_stage->>'qualifiers_per_group')::integer,2),auth.uid());
  end loop;
  for v_source in select distinct unnest(coalesce(p_invited_team_ids,'{}'::text[])) loop
    select tm.* into source_team from public.teams tm
      join public.tournaments t on t.id=tm.tournament_id
      where tm.id=v_source and t.competition_id=c.id;
    if not found then raise exception 'Invited team does not belong to this competition'; end if;
    insert into public.teams
      (tournament_id,season_id,competition_id,club_id,name,logo_url,captain_name,captain_whatsapp,
       payer_email,registration_status,amount_due,amount_paid,created_by)
    values (v_tid,v_sid,c.id,source_team.club_id,source_team.name,source_team.logo_url,source_team.captain_name,
      source_team.captain_whatsapp,source_team.payer_email,'Pending',v_fee,0,auth.uid()) returning id into v_team;
    insert into public.season_clubs (season_id,competition_id,club_id,team_id,registration_status,amount_due,amount_paid)
    values (v_sid,c.id,source_team.club_id,v_team,'Pending',v_fee,0);
  end loop;
  return jsonb_build_object('season_id',v_sid,'tournament_id',v_tid,'competition_id',c.id,'reused',false);
end;
$$;

create or replace function public.advance_competition_season_v1(
  p_season_id text, p_expected_status text, p_next_status text
) returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
  s public.seasons%rowtype;
  t public.tournaments%rowtype;
  v_next text;
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  -- Take the tournament lock first, matching the existing tournament projection.
  select * into s from public.seasons where id=p_season_id;
  if not found then raise exception 'Season not found'; end if;
  if not coalesce(private.can_manage_competition(s.competition_id),false) then raise exception 'Competition manager access required'; end if;
  select * into t from public.tournaments where id=s.tournament_id for update;
  if not found then raise exception 'Season has no linked tournament'; end if;
  select * into s from public.seasons where id=p_season_id for update;
  if not found then raise exception 'Season no longer exists'; end if;
  if t.season_id is distinct from s.id or t.id is distinct from s.tournament_id or t.competition_id is distinct from s.competition_id then
    raise exception 'Season and tournament links disagree; repair the edition before advancing';
  end if;
  if s.status is distinct from p_expected_status then raise exception 'Season status changed. Refresh and try again'; end if;
  if s.status is distinct from t.status then raise exception 'Season and tournament statuses disagree; reconcile the edition before advancing'; end if;
  v_next := case s.status when 'Draft' then 'Open' when 'Open' then 'Live' when 'Live' then 'Ended' end;
  if v_next is null or p_next_status is distinct from v_next then raise exception 'Invalid season lifecycle transition'; end if;
  update public.tournaments set status=v_next where id=t.id;
  if not found then raise exception 'Tournament status could not be saved'; end if;
  update public.seasons set status=v_next where id=s.id;
  if not found then raise exception 'Season status could not be saved'; end if;
  return jsonb_build_object('season_id',s.id,'tournament_id',t.id,'status',v_next);
end;
$$;

revoke all on function public.create_competition_season_v1(text,uuid,jsonb,jsonb,text[]) from public,anon;
revoke all on function public.advance_competition_season_v1(text,text,text) from public,anon;
grant execute on function public.create_competition_season_v1(text,uuid,jsonb,jsonb,text[]) to authenticated;
grant execute on function public.advance_competition_season_v1(text,text,text) to authenticated;
