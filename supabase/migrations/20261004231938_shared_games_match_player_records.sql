CREATE OR REPLACE FUNCTION private.rebuild_player_match_records(p_match_id text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_match public.matches%rowtype;
begin
  -- WAUG lineup boundary: Games performances own confirmed statistics.
  if exists(select 1 from public.matches where id=p_match_id and waug_event_id is not null) and coalesce(current_setting('skor.shared_match_operation',true),'')<>p_match_id then return; end if;
  select * into v_match from public.matches where id = p_match_id;
  if not found then return; end if;

  -- Modern lineups. Upsert only when the stored row actually differs.
  insert into public.player_match_records (
    record_key,match_id,tournament_id,competition_id,season_id,team_id,
    tournament_player_id,profile_id,player_name,is_starter,entered_minute,exited_minute,
    minutes_played,evidence_source,verification_status,confidence,source_ids
  )
  select private.player_record_identity(lp.match_id,tp.id,tp.profile_id,lp.player_id,lp.display_name),
    lp.match_id,v_match.tournament_id,v_match.competition_id,v_match.season_id,lp.team_id,
    tp.id,tp.profile_id,coalesce(nullif(lp.display_name,''),tp.display_name,'Unknown player'),
    coalesce(lp.is_starting,false),
    case when lp.is_starting then 0 else lp.subbed_in_minute::int end,
    lp.subbed_out_minute::int,
    greatest(0,coalesce(lp.subbed_out_minute::int,v_match.period_duration_minutes * coalesce(v_match.regulation_periods,2),90) - coalesce(case when lp.is_starting then 0 else lp.subbed_in_minute::int end,0)),
    case when lp.is_starting then 'lineup' else 'substitution' end,
    'verified',case when lp.is_starting then 95 else 100 end,jsonb_build_array(lp.id)
  from public.match_lineup_players lp
  left join public.tournament_players tp on tp.id = lp.tournament_player_id or tp.id = lp.player_id
  where lp.match_id = p_match_id and (lp.is_starting = true or lp.subbed_in_minute is not null)
  on conflict (record_key) do update set
    is_starter = excluded.is_starter,
    entered_minute = excluded.entered_minute,
    exited_minute = excluded.exited_minute,
    minutes_played = excluded.minutes_played,
    evidence_source = excluded.evidence_source,
    verification_status = excluded.verification_status,
    confidence = excluded.confidence,
    source_ids = excluded.source_ids,
    team_id = excluded.team_id,
    tournament_player_id = excluded.tournament_player_id,
    profile_id = excluded.profile_id,
    player_name = excluded.player_name,
    updated_at = now()
  where (public.player_match_records.is_starter,
         public.player_match_records.entered_minute,
         public.player_match_records.exited_minute,
         public.player_match_records.minutes_played,
         public.player_match_records.evidence_source,
         public.player_match_records.verification_status,
         public.player_match_records.confidence,
         public.player_match_records.source_ids,
         public.player_match_records.team_id,
         public.player_match_records.tournament_player_id,
         public.player_match_records.profile_id,
         public.player_match_records.player_name)
    is distinct from
        (excluded.is_starter,excluded.entered_minute,excluded.exited_minute,
         excluded.minutes_played,excluded.evidence_source,excluded.verification_status,
         excluded.confidence,excluded.source_ids,excluded.team_id,
         excluded.tournament_player_id,excluded.profile_id,excluded.player_name);

  -- Legacy starting lineups.
  insert into public.player_match_records (
    record_key,match_id,tournament_id,competition_id,season_id,team_id,
    tournament_player_id,profile_id,player_name,is_starter,entered_minute,
    minutes_played,evidence_source,verification_status,confidence,source_ids
  )
  select private.player_record_identity(l.match_id,tp.id,tp.profile_id,l.player_id,l.player_name),
    l.match_id,v_match.tournament_id,v_match.competition_id,v_match.season_id,l.team_id,
    tp.id,tp.profile_id,coalesce(nullif(l.player_name,''),tp.display_name,'Unknown player'),true,0,
    v_match.period_duration_minutes * coalesce(v_match.regulation_periods,2),
    'team_sheet','reconstructed',85,jsonb_build_array(l.id)
  from public.match_lineups l
  left join public.tournament_players tp on tp.id = l.player_id
  where l.match_id = p_match_id and l.is_starter = true
  on conflict (record_key) do nothing;

  insert into public.player_match_records (
    record_key,match_id,tournament_id,competition_id,season_id,team_id,
    tournament_player_id,profile_id,player_name,is_starter,entered_minute,
    minutes_played,evidence_source,verification_status,confidence,source_ids
  )
  select private.player_record_identity(s.match_id,tp.id,tp.profile_id,s.player_id,s.player_name),
    s.match_id,v_match.tournament_id,v_match.competition_id,v_match.season_id,s.team_id,
    tp.id,tp.profile_id,coalesce(nullif(s.player_name,''),tp.display_name,'Unknown player'),true,0,
    v_match.period_duration_minutes * coalesce(v_match.regulation_periods,2),
    'team_sheet','reconstructed',80,jsonb_build_array(s.id)
  from public.match_squads s
  left join public.tournament_players tp on tp.id = s.player_id
  where s.match_id = p_match_id and s.is_starter = true
  on conflict (record_key) do nothing;

  -- Approved events prove participation and update event totals only when changed.
  insert into public.player_match_records (
    record_key,match_id,tournament_id,competition_id,season_id,team_id,
    tournament_player_id,profile_id,player_name,is_starter,appearance_confirmed,evidence_source,
    verification_status,confidence,source_ids,goals,assists,yellow_cards,red_cards,own_goals,goalkeeper_saves
  )
  select private.player_record_identity(e.match_id,tp.id,coalesce(e.profile_id,tp.profile_id),e.player_id,e.player_name),
    e.match_id,coalesce(e.tournament_id,v_match.tournament_id),coalesce(e.competition_id,v_match.competition_id),
    coalesce(e.season_id,v_match.season_id),e.team_id,tp.id,coalesce(e.profile_id,tp.profile_id),
    coalesce(nullif(e.player_name,''),tp.display_name,'Unknown player'),false,true,'match_event','reconstructed',70,
    jsonb_agg(e.id order by e.created_at),
    count(*) filter (where e.event_type in ('goal','penalty_goal')),
    count(*) filter (where e.event_type = 'assist'),
    count(*) filter (where e.event_type = 'yellow_card'),
    count(*) filter (where e.event_type = 'red_card'),
    count(*) filter (where e.event_type = 'own_goal'),
    count(*) filter (where e.event_type = 'goalkeeper_save')
  from public.match_events e
  left join public.tournament_players tp on tp.id = e.player_id
  where e.match_id = p_match_id and (e.status is null or e.status in ('approved','confirmed','verified','published'))
    and e.player_id is not null
  group by e.match_id,e.tournament_id,e.competition_id,e.season_id,e.team_id,tp.id,
    coalesce(e.profile_id,tp.profile_id),e.player_id,e.player_name,tp.display_name
  on conflict (record_key) do update set
    goals = excluded.goals,
    assists = excluded.assists,
    yellow_cards = excluded.yellow_cards,
    red_cards = excluded.red_cards,
    own_goals = excluded.own_goals,
    goalkeeper_saves = excluded.goalkeeper_saves,
    appearance_confirmed = true,
    confidence = greatest(public.player_match_records.confidence, excluded.confidence),
    updated_at = now()
  where (public.player_match_records.goals,
         public.player_match_records.assists,
         public.player_match_records.yellow_cards,
         public.player_match_records.red_cards,
         public.player_match_records.own_goals,
         public.player_match_records.goalkeeper_saves,
         public.player_match_records.appearance_confirmed)
    is distinct from
        (excluded.goals,excluded.assists,excluded.yellow_cards,excluded.red_cards,
         excluded.own_goals,excluded.goalkeeper_saves,true);

  -- Organizer confirmations remain authoritative.
  insert into public.player_match_records (
    record_key,match_id,tournament_id,competition_id,season_id,team_id,
    tournament_player_id,profile_id,player_name,is_starter,entered_minute,exited_minute,
    minutes_played,appearance_confirmed,evidence_source,verification_status,confidence,
    evidence_url,notes,confirmed_by,confirmed_at,source_ids
  )
  select private.player_record_identity(c.match_id,c.tournament_player_id,c.profile_id,c.tournament_player_id,c.player_name),
    c.match_id,c.tournament_id,v_match.competition_id,v_match.season_id,c.team_id,
    c.tournament_player_id,coalesce(c.profile_id,tp.profile_id),c.player_name,c.is_starter,
    c.entered_minute,c.exited_minute,c.minutes_played,c.appearance_confirmed,
    'organizer_confirmation','organizer_confirmed',100,c.evidence_url,c.notes,c.confirmed_by,c.confirmed_at,
    jsonb_build_array(c.id)
  from public.player_appearance_confirmations c
  left join public.tournament_players tp on tp.id = c.tournament_player_id
  where c.match_id = p_match_id
  on conflict (record_key) do update set
    is_starter=excluded.is_starter,
    entered_minute=excluded.entered_minute,
    exited_minute=excluded.exited_minute,
    minutes_played=excluded.minutes_played,
    appearance_confirmed=excluded.appearance_confirmed,
    evidence_source=excluded.evidence_source,
    verification_status=excluded.verification_status,
    confidence=100,
    evidence_url=excluded.evidence_url,
    notes=excluded.notes,
    confirmed_by=excluded.confirmed_by,
    confirmed_at=excluded.confirmed_at,
    profile_id=excluded.profile_id,
    player_name=excluded.player_name,
    updated_at=now()
  where (public.player_match_records.is_starter,
         public.player_match_records.entered_minute,
         public.player_match_records.exited_minute,
         public.player_match_records.minutes_played,
         public.player_match_records.appearance_confirmed,
         public.player_match_records.evidence_source,
         public.player_match_records.verification_status,
         public.player_match_records.confidence,
         public.player_match_records.evidence_url,
         public.player_match_records.notes,
         public.player_match_records.confirmed_by,
         public.player_match_records.confirmed_at,
         public.player_match_records.profile_id,
         public.player_match_records.player_name)
    is distinct from
        (excluded.is_starter,excluded.entered_minute,excluded.exited_minute,
         excluded.minutes_played,excluded.appearance_confirmed,excluded.evidence_source,
         excluded.verification_status,100,excluded.evidence_url,excluded.notes,
         excluded.confirmed_by,excluded.confirmed_at,excluded.profile_id,excluded.player_name);

  -- Delete only derived rows whose underlying evidence no longer exists.
  delete from public.player_match_records r
  where r.match_id = p_match_id
    and r.evidence_source <> 'organizer_confirmation'
    and not exists (
      select 1
      from (
        select private.player_record_identity(lp.match_id,tp.id,tp.profile_id,lp.player_id,lp.display_name) as record_key
        from public.match_lineup_players lp
        left join public.tournament_players tp on tp.id = lp.tournament_player_id or tp.id = lp.player_id
        where lp.match_id = p_match_id and (lp.is_starting = true or lp.subbed_in_minute is not null)
        union
        select private.player_record_identity(l.match_id,tp.id,tp.profile_id,l.player_id,l.player_name)
        from public.match_lineups l
        left join public.tournament_players tp on tp.id=l.player_id
        where l.match_id=p_match_id and l.is_starter=true
        union
        select private.player_record_identity(s.match_id,tp.id,tp.profile_id,s.player_id,s.player_name)
        from public.match_squads s
        left join public.tournament_players tp on tp.id=s.player_id
        where s.match_id=p_match_id and s.is_starter=true
        union
        select private.player_record_identity(e.match_id,tp.id,coalesce(e.profile_id,tp.profile_id),e.player_id,e.player_name)
        from public.match_events e
        left join public.tournament_players tp on tp.id=e.player_id
        where e.match_id=p_match_id
          and (e.status is null or e.status in ('approved','confirmed','verified','published'))
          and e.player_id is not null
      ) live_keys
      where live_keys.record_key = r.record_key
    );

  -- Aggregate totals, but write only when values differ.
  with s as (
    select tournament_player_id,
      count(distinct match_id) filter(where appearance_confirmed)::int appearances,
      coalesce(sum(goals),0)::int goals,
      coalesce(sum(assists),0)::int assists,
      coalesce(sum(yellow_cards),0)::int yellow_cards,
      coalesce(sum(red_cards),0)::int red_cards,
      round(avg(rating) filter(where appearance_confirmed),2) avg_rating
    from public.player_match_records
    where tournament_player_id is not null and verification_status <> 'disputed'
    group by tournament_player_id
  )
  update public.tournament_players tp
  set goals=s.goals,assists=s.assists,yellow_cards=s.yellow_cards,red_cards=s.red_cards,
      appearances=s.appearances,avg_rating=coalesce(s.avg_rating,0)
  from s
  where tp.id=s.tournament_player_id
    and (tp.goals,tp.assists,tp.yellow_cards,tp.red_cards,tp.appearances,tp.avg_rating)
        is distinct from
        (s.goals,s.assists,s.yellow_cards,s.red_cards,s.appearances,coalesce(s.avg_rating,0));

  with s as (
    select profile_id,
      count(distinct match_id) filter(where appearance_confirmed)::int appearances,
      coalesce(sum(goals),0)::int goals,
      coalesce(sum(assists),0)::int assists,
      coalesce(sum(yellow_cards),0)::int yellow_cards,
      coalesce(sum(red_cards),0)::int red_cards,
      round(avg(rating) filter(where appearance_confirmed),2) avg_rating
    from public.player_match_records
    where profile_id is not null and verification_status <> 'disputed'
    group by profile_id
  )
  update public.player_profiles pp
  set career_appearances=s.appearances,career_goals=s.goals,career_assists=s.assists,
      career_yellow_cards=s.yellow_cards,career_red_cards=s.red_cards,
      average_rating=s.avg_rating,updated_at=now()
  from s
  where pp.id=s.profile_id
    and (pp.career_appearances,pp.career_goals,pp.career_assists,
         pp.career_yellow_cards,pp.career_red_cards,pp.average_rating)
        is distinct from
        (s.appearances,s.goals,s.assists,s.yellow_cards,s.red_cards,s.avg_rating);
end;
$function$;
