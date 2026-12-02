-- No-show football awards. Actual play and abandonment decisions are deliberately excluded.
create table if not exists private.football_match_awards (
 id uuid primary key default gen_random_uuid(), match_id text not null references public.matches(id),
 absent_team_id text not null, winner_team_id text not null, home_score int not null, away_score int not null,
 reason text not null check (length(trim(reason)) between 8 and 2000),
 actor_id uuid not null, created_at timestamptz not null default now(),
 before_match jsonb not null, request_id uuid not null unique,
 revoked_at timestamptz, revoked_by uuid, revoke_reason text,
 check ((home_score=3 and away_score=0) or (home_score=0 and away_score=3))
);
create unique index if not exists football_match_awards_active on private.football_match_awards(match_id) where revoked_at is null;
alter table private.football_match_awards enable row level security;
revoke all on private.football_match_awards from public, anon, authenticated;

create or replace function private.guard_football_awarded_match_v161() returns trigger
language plpgsql security definer set search_path='' as $$
declare a private.football_match_awards%rowtype;
begin
 if tg_op='DELETE' then
  if lower(coalesce(old.result_type,''))='walkover' then raise exception 'An awarded match must retain its decision history'; end if;
  return old;
 end if;
 if lower(coalesce(new.result_type,''))='walkover' then
  select * into a from private.football_match_awards where match_id=new.id and revoked_at is null;
  if not found or (new.home_score,new.away_score,new.home_team_id,new.away_team_id,new.tournament_id) is distinct from
   (a.home_score,a.away_score,a.before_match->>'home_team_id',a.before_match->>'away_team_id',a.before_match->>'tournament_id')
   or lower(new.status)<>'completed' or upper(new.publication_status)<>'PUBLISHED'
   or new.actual_kickoff_at is not null or coalesce(new.match_minute,0)<>0 or coalesce(new.match_clock_second,0)<>0
   or new.match_clock_running or new.man_of_match_player_id is not null or nullif(new.man_of_match_name,'') is not null
   or coalesce(new.went_to_pens,false) or new.home_score_pens is not null or new.away_score_pens is not null
   or new.home_penalty_score is not null or new.away_penalty_score is not null then
   raise exception 'Use the authorized walkover decision workflow; this fixture was not played';
  end if;
 elsif tg_op='UPDATE' and lower(coalesce(old.result_type,''))='walkover' then
  if exists(select 1 from private.football_match_awards where match_id=old.id and revoked_at is null) then
   raise exception 'Withdraw the walkover decision before changing this result';
  end if;
 end if;
 return new;
end $$;
revoke all on function private.guard_football_awarded_match_v161() from public,anon,authenticated;
drop trigger if exists zzzz_guard_football_awarded_match_v161 on public.matches;
create trigger zzzz_guard_football_awarded_match_v161 before insert or update or delete on public.matches
 for each row execute function private.guard_football_awarded_match_v161();

create or replace function private.guard_walkover_performance_v161() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 -- Lock the parent so a concurrent event/stat write cannot race an award.
 perform 1 from public.matches where id=new.match_id::text for update;
 if exists(select 1 from public.matches where id=new.match_id::text and lower(coalesce(result_type,''))='walkover') then
  raise exception 'Walkovers have no played events, appearances, statistics or ratings';
 end if;
 return new;
end $$;
revoke all on function private.guard_walkover_performance_v161() from public,anon,authenticated;
do $$ declare t text; begin
 foreach t in array array['match_events','player_match_records','player_match_ratings','match_team_statistics_v2'] loop
  execute format('drop trigger if exists a_guard_walkover_performance_v161 on public.%I',t);
  execute format('create trigger a_guard_walkover_performance_v161 before insert or update on public.%I for each row execute function private.guard_walkover_performance_v161()',t);
 end loop;
end $$;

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

  if lower(coalesce(v_match.result_type,''))='walkover' then
    delete from public.player_match_records where match_id=p_match_id;
    return;
  end if;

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
$function$

;

CREATE OR REPLACE FUNCTION private.award_tournament_match_credits_v1(p_match_id text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare m public.matches%rowtype; s public.tournament_transfer_settings%rowtype; hc text; ac text; rec record;
begin
  select * into m from public.matches where id=p_match_id; if not found or m.tournament_id is null or lower(coalesce(m.status,'')) not in ('completed','finished','ended','closed') then return; end if;
  if lower(coalesce(m.result_type,''))='walkover' then return; end if;
  select * into s from public.tournament_transfer_settings where tournament_id=m.tournament_id and enabled=true; if not found then return; end if;
  select club_id into hc from public.teams where id=m.home_team_id limit 1; select club_id into ac from public.teams where id=m.away_team_id limit 1;
  if hc is null then select club_id into hc from public.team_registrations where tournament_id=m.tournament_id and team_id=m.home_team_id limit 1; end if; if ac is null then select club_id into ac from public.team_registrations where tournament_id=m.tournament_id and team_id=m.away_team_id limit 1; end if; if hc is null or ac is null then return; end if;
  for rec in select hc club_id,m.home_team_id team_id union all select ac,m.away_team_id loop
    if not exists(select 1 from public.tournament_club_wallets where tournament_id=m.tournament_id and club_id=rec.club_id) then
      insert into public.tournament_club_wallets(tournament_id,club_id,team_id,balance,lifetime_earned) values(m.tournament_id,rec.club_id,rec.team_id,s.starting_balance,s.starting_balance) on conflict do nothing;
      insert into public.tournament_credit_ledger(tournament_id,club_id,wallet_id,entry_type,amount,balance_after,source_type,source_id,reward_code,description)
      select m.tournament_id,rec.club_id,w.id,'starting_allocation',s.starting_balance,w.balance,'tournament',m.tournament_id,'starting_allocation','Tournament starting Club Credits' from public.tournament_club_wallets w where w.tournament_id=m.tournament_id and w.club_id=rec.club_id on conflict do nothing;
    end if;
  end loop;
  if coalesce(m.home_score,0)>coalesce(m.away_score,0) then perform private.transfer_wallet_apply(m.tournament_id,hc,s.win_reward,'match_reward','match',m.id,'win','Win reward',null);
  elsif coalesce(m.away_score,0)>coalesce(m.home_score,0) then perform private.transfer_wallet_apply(m.tournament_id,ac,s.win_reward,'match_reward','match',m.id,'win','Win reward',null);
  else perform private.transfer_wallet_apply(m.tournament_id,hc,s.draw_reward,'match_reward','match',m.id,'draw','Draw reward',null); perform private.transfer_wallet_apply(m.tournament_id,ac,s.draw_reward,'match_reward','match',m.id,'draw','Draw reward',null); end if;
  if coalesce(m.home_score,0)>0 and s.goal_reward>0 then perform private.transfer_wallet_apply(m.tournament_id,hc,s.goal_reward*coalesce(m.home_score,0),'match_reward','match',m.id,'goals','Goal rewards x'||coalesce(m.home_score,0),null); end if;
  if coalesce(m.away_score,0)>0 and s.goal_reward>0 then perform private.transfer_wallet_apply(m.tournament_id,ac,s.goal_reward*coalesce(m.away_score,0),'match_reward','match',m.id,'goals','Goal rewards x'||coalesce(m.away_score,0),null); end if;
  if coalesce(m.away_score,0)=0 and s.clean_sheet_reward>0 then perform private.transfer_wallet_apply(m.tournament_id,hc,s.clean_sheet_reward,'match_reward','match',m.id,'clean_sheet','Clean sheet reward',null); end if;
  if coalesce(m.home_score,0)=0 and s.clean_sheet_reward>0 then perform private.transfer_wallet_apply(m.tournament_id,ac,s.clean_sheet_reward,'match_reward','match',m.id,'clean_sheet','Clean sheet reward',null); end if;
end; $function$

;

CREATE OR REPLACE FUNCTION public.serve_player_suspensions_on_match_completion()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare d record;
BEGIN
  if tg_table_schema='public' and tg_table_name='matches' and (case when tg_op='DELETE' then to_jsonb(old) else to_jsonb(new) end)->>'waug_event_id' is not null then
    if tg_op='DELETE' then return old; else return new; end if;
  end if;
 if lower(coalesce(new.result_type,''))='walkover' then return new; end if;
 if new.season_id is null then return new; end if;
 if lower(coalesce(new.status,'')) not in ('completed','finished','full_time','ft') then return new; end if;
 if tg_op='UPDATE' and lower(coalesce(old.status,'')) in ('completed','finished','full_time','ft') then return new; end if;
 for d in select spd.* from public.season_player_discipline spd where spd.season_id=new.season_id::text and spd.status='active' and spd.matches_served<spd.matches_suspended and spd.team_id in (new.home_team_id,new.away_team_id) and coalesce(spd.source_match_id,'')<>new.id::text loop
   if not exists(select 1 from public.match_squads ms where ms.match_id::text=new.id::text and ms.team_id::text=d.team_id and exists(select 1 from public.tournament_players tp where tp.id::text=ms.player_id::text and tp.profile_id::text=d.player_profile_id)) then
     insert into public.season_suspension_service(discipline_id,match_id) values(d.id,new.id) on conflict do nothing;
     if found then
       update public.season_player_discipline set matches_served=least(matches_served+1,matches_suspended),status=case when matches_served+1>=matches_suspended then 'served' else status end,updated_at=now() where id=d.id;
     end if;
   end if;
 end loop;
 return new;
end $function$
;

CREATE OR REPLACE FUNCTION public.recalculate_tournament_player_advanced_stats(p_player_id text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare p public.tournament_players; vavg numeric; vcount int; vsaves int; vps int; vpm int; vclean int;
begin
 select * into p from public.tournament_players where id=p_player_id; if p.id is null then return; end if;
 select coalesce(avg(rating),0),count(*) into vavg,vcount from public.player_match_ratings where tournament_player_id=p_player_id;
 select count(*)::int into vsaves from public.match_events where (player_id=p_player_id or profile_id=p.profile_id) and lower(event_type) in ('goalkeeper_save','save');
 select count(*) filter(where lower(event_type)='penalty_goal')::int,count(*) filter(where lower(event_type)='penalty_miss')::int into vps,vpm from public.match_events where (player_id=p_player_id or profile_id=p.profile_id);
 select count(*)::int into vclean from public.matches m where lower(coalesce(m.result_type,''))<>'walkover' and m.tournament_id=p.tournament_id and lower(coalesce(m.status,'')) in ('completed','ended','finished','full time','full-time','ft','closed') and ((m.home_team_id=p.team_id and coalesce(m.away_score,0)=0) or (m.away_team_id=p.team_id and coalesce(m.home_score,0)=0)) and lower(coalesce(p.position,'')) in ('gk','goalkeeper','keeper');
 update public.tournament_players
 set avg_rating=round(vavg,2),rating_count=vcount,goalkeeper_saves=vsaves,penalties_scored=vps,penalties_missed=vpm,clean_sheets=vclean
 where id=p_player_id
   and (avg_rating,rating_count,goalkeeper_saves,penalties_scored,penalties_missed,clean_sheets)
       is distinct from (round(vavg,2),vcount,vsaves,vps,vpm,vclean);
end $function$
;

CREATE OR REPLACE FUNCTION public.recalculate_competition_totals(p_competition_id text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if p_competition_id is null then return; end if;
  update public.competitions c
     set total_seasons = (select count(*)::int from public.seasons s where s.competition_id=p_competition_id),
         total_teams = (select count(distinct tm.id)::int from public.teams tm where tm.competition_id=p_competition_id),
         total_matches = (select count(*)::int from public.matches m where m.competition_id=p_competition_id),
         total_goals = (select coalesce(sum(coalesce(m.home_score,0)+coalesce(m.away_score,0)),0)::int from public.matches m where m.competition_id=p_competition_id and lower(coalesce(m.result_type,''))<>'walkover'),
         last_history_sync_at = now(),
         updated_at = now()
   where c.id=p_competition_id;
end;
$function$

;

CREATE OR REPLACE FUNCTION public.recount_club_match_stats(p_club_id text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if p_club_id is null then return; end if;

  with club_teams as (
    select id,tournament_id from public.teams where club_id=p_club_id
  ), club_matches as (
    select m.*,
      (ht.id is not null) as is_home,
      coalesce(t.victory_points,3) as win_pts,
      coalesce(t.draw_points,1) as draw_pts,
      coalesce(t.defeat_points,0) as loss_pts
    from public.matches m
    left join club_teams ht on ht.id=m.home_team_id
    left join club_teams at on at.id=m.away_team_id
    left join public.tournaments t on t.id=m.tournament_id
    where (ht.id is not null or at.id is not null)
      and lower(trim(coalesce(m.status,''))) in ('completed','finished','ended','closed','full time','full-time','full_time','ft')
  ), calc as (
    select
      count(*)::int as matches,
      coalesce(sum(case
        when (case when is_home then home_score else away_score end) > (case when is_home then away_score else home_score end) then 1
        when (case when is_home then home_score else away_score end) = (case when is_home then away_score else home_score end)
             and coalesce(went_to_pens,false)=true
             and coalesce(home_score_pens,-1) <> coalesce(away_score_pens,-1)
             and (case when is_home then coalesce(home_score_pens,0) else coalesce(away_score_pens,0) end) > (case when is_home then coalesce(away_score_pens,0) else coalesce(home_score_pens,0) end) then 1
        else 0 end),0)::int as wins,
      coalesce(sum(case
        when (case when is_home then home_score else away_score end) < (case when is_home then away_score else home_score end) then 1
        when (case when is_home then home_score else away_score end) = (case when is_home then away_score else home_score end)
             and coalesce(went_to_pens,false)=true
             and coalesce(home_score_pens,-1) <> coalesce(away_score_pens,-1)
             and (case when is_home then coalesce(home_score_pens,0) else coalesce(away_score_pens,0) end) < (case when is_home then coalesce(away_score_pens,0) else coalesce(home_score_pens,0) end) then 1
        else 0 end),0)::int as losses,
      coalesce(sum(case
        when (case when is_home then home_score else away_score end) = (case when is_home then away_score else home_score end)
             and not (coalesce(went_to_pens,false)=true and coalesce(home_score_pens,-1) <> coalesce(away_score_pens,-1)) then 1
        else 0 end),0)::int as draws,
      coalesce(sum(case when lower(coalesce(result_type,''))='walkover' then 0 when is_home then coalesce(home_score,0) else coalesce(away_score,0) end),0)::int as gf,
      coalesce(sum(case when lower(coalesce(result_type,''))='walkover' then 0 when is_home then coalesce(away_score,0) else coalesce(home_score,0) end),0)::int as ga,
      coalesce(sum(case
        when (case when is_home then home_score else away_score end) > (case when is_home then away_score else home_score end) then win_pts
        when (case when is_home then home_score else away_score end) < (case when is_home then away_score else home_score end) then loss_pts
        when coalesce(went_to_pens,false)=true and coalesce(home_score_pens,-1) <> coalesce(away_score_pens,-1) then
          case when (case when is_home then coalesce(home_score_pens,0) else coalesce(away_score_pens,0) end) > (case when is_home then coalesce(away_score_pens,0) else coalesce(home_score_pens,0) end) then win_pts else loss_pts end
        else draw_pts end),0)::int as pts
    from club_matches
  ), seasons_calc as (
    select count(distinct tournament_id)::int as seasons from public.teams where club_id=p_club_id and tournament_id is not null
  )
  update public.clubs c
  set total_matches=calc.matches,
      total_wins=calc.wins,
      total_draws=calc.draws,
      total_losses=calc.losses,
      total_goals_scored=calc.gf,
      total_goals_conceded=calc.ga,
      all_time_points=calc.pts,
      total_seasons=seasons_calc.seasons,
      last_history_sync_at=now()
  from calc,seasons_calc
  where c.id=p_club_id;
end;
$function$

;

CREATE OR REPLACE FUNCTION private.sport_prediction_target(k text, ident text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE m public.matches%rowtype; e public.game_events%rowtype; n public.sport_engine_events%rowtype;
 b public.sport_engine_bindings%rowtype; g public.multi_sport_games%rowtype; s public.game_sports%rowtype;
 t public.tournaments%rowtype; cfg public.sport_prediction_settings%rowtype;
 sport text; title text; date_value date; time_value text; status_value text; tz text;
 hs numeric; aws numeric; hi text; ai text; hn text; an text; winner text; published boolean:=false;
 participants jsonb:='[]'; performance jsonb:='[]'; detail jsonb:='{}'; rules jsonb:='{}'; sets integer; quota integer;
 game_slug text; mid text; gid uuid; nid uuid; is_medal boolean:=false; source_k text:=k; source_ident text:=ident; sid text; managing boolean:=false;
BEGIN
 IF k='campaign' THEN RETURN private.prediction_question_target(ident); END IF;
 IF length(coalesce(ident,''))>150 OR k NOT IN ('match','game_event','native_event') THEN RETURN NULL; END IF;
 IF k='match' THEN
  SELECT * INTO m FROM public.matches WHERE id=ident;
  IF NOT FOUND THEN RETURN NULL; END IF;
  IF m.waug_event_id IS NOT NULL THEN RETURN private.sport_prediction_target('game_event',m.waug_event_id::text); END IF;
  SELECT * INTO n FROM public.sport_engine_events WHERE match_id=m.id AND mirror_game_event_id IS NULL LIMIT 1;
  IF FOUND THEN RETURN private.sport_prediction_target('native_event',n.id::text); END IF;
  SELECT * INTO t FROM public.tournaments WHERE id=m.tournament_id;
  IF NOT coalesce(m.is_public,false) OR (t.id IS NOT NULL AND NOT coalesce(t.is_public,false)) THEN RETURN NULL; END IF;
  sport:=lower(replace(coalesce(nullif(m.sport,''),nullif(t.sport,''),'football'),' ','-'));
  title:=concat_ws(' vs ',m.home_team_name,m.away_team_name); date_value:=m.match_date;time_value:=m.match_time;status_value:=case when lower(coalesce(m.result_type,''))='walkover' then 'cancelled' else lower(m.status) end;tz:=coalesce(nullif(to_jsonb(t)->>'timezone',''),'Africa/Lagos');
  hs:=m.home_score;aws:=m.away_score;hi:='team:'||m.home_team_id;ai:='team:'||m.away_team_id;hn:=m.home_team_name;an:=m.away_team_name;mid:=m.id;
  published:=lower(coalesce(m.final_score_confirmation_status,'')) IN ('verified','confirmed','official') OR coalesce(m.official_verified_lock,false);
  detail:=coalesce(to_jsonb(m)->'score_detail','{}');
  managing:=auth.uid() IS NOT NULL AND (t.created_by=auth.uid() OR EXISTS(SELECT 1 FROM public.app_users WHERE id=auth.uid()::text AND lower(role) IN ('admin','super_admin','master_admin')));
 ELSIF k='game_event' THEN
  IF ident !~ '^[a-fA-F0-9]{8}-[a-fA-F0-9]{4}-[a-fA-F0-9]{4}-[a-fA-F0-9]{4}-[a-fA-F0-9]{12}$' THEN RETURN NULL; END IF;
  SELECT * INTO e FROM public.game_events WHERE id=ident::uuid;
  IF NOT FOUND THEN RETURN NULL; END IF;
  SELECT * INTO g FROM public.multi_sport_games WHERE id=e.game_id;
  SELECT * INTO s FROM public.game_sports WHERE id=e.sport_id;
  IF NOT coalesce(g.is_public,false) OR s.status IN ('draft','cancelled') THEN RETURN NULL; END IF;
  sport:=lower(replace(coalesce(nullif(s.slug,''),s.name),' ','-')); title:=e.title;date_value:=e.event_date;time_value:=e.start_time;status_value:=lower(e.status);tz:=coalesce(nullif(g.timezone,''),'Africa/Lagos');game_slug:=g.slug;mid:=e.source_match_id;gid:=e.id;
  hs:=e.home_score;aws:=e.away_score;hn:=e.home_name;an:=e.away_name;detail:=coalesce(e.score_detail,'{}');rules:=coalesce(s.rules,'{}');sets:=e.best_of;quota:=e.qualification_places;is_medal:=e.is_medal_event;
  hi:=CASE WHEN e.home_athlete_id IS NOT NULL THEN 'athlete:'||e.home_athlete_id ELSE 'institution:'||e.home_institution_id END;
  ai:=CASE WHEN e.away_athlete_id IS NOT NULL THEN 'athlete:'||e.away_athlete_id ELSE 'institution:'||e.away_institution_id END;
  winner:=CASE WHEN e.winner_athlete_id IS NOT NULL THEN 'athlete:'||e.winner_athlete_id WHEN e.winner_institution_id IS NOT NULL THEN 'institution:'||e.winner_institution_id END;
  SELECT coalesce(jsonb_agg(to_jsonb(p) ORDER BY p.name,p.id),'[]') INTO participants FROM(
   SELECT DISTINCT CASE WHEN ep.athlete_id IS NOT NULL THEN 'athlete:'||a.id ELSE 'institution:'||i.id END id,CASE WHEN ep.athlete_id IS NOT NULL THEN a.full_name ELSE i.name END name
   FROM public.game_event_participants ep JOIN public.game_institutions i ON i.id=ep.institution_id
   LEFT JOIN public.game_athletes a ON a.id=ep.athlete_id
   WHERE ep.event_id=e.id AND i.status NOT IN ('draft','rejected') AND (ep.athlete_id IS NULL OR a.registration_status='approved')
  )p;
  SELECT coalesce(jsonb_agg(jsonb_build_object('id',CASE WHEN p->>'athlete_id' IS NOT NULL THEN 'athlete:'||(p->>'athlete_id') ELSE 'institution:'||(p->>'institution_id') END,'position',CASE WHEN p->>'position' ~ '^[0-9]{1,6}$' THEN (p->>'position')::int END,'qualified',p->'qualified','status',coalesce(p->>'status_code','OK'))),'[]') INTO performance FROM jsonb_array_elements(CASE WHEN jsonb_typeof(detail->'performances')='array' THEN detail->'performances' ELSE '[]'::jsonb END) p;
  published:=CASE WHEN g.slug='waug-2026' THEN e.verification_status='official' AND e.published_at IS NOT NULL ELSE e.verification_status IN ('verified','official','confirmed') AND (e.verified_at IS NOT NULL OR e.published_at IS NOT NULL) END;
  IF sport='football' AND mid IS NOT NULL THEN source_k:='match';source_ident:=mid; END IF;
  managing:=auth.uid() IS NOT NULL AND (private.can_manage_game(g.id) OR (g.slug='waug-2026' AND private.waug_can(g.id,'operate',s.id)));
 ELSIF k='native_event' THEN
  IF ident !~ '^[a-fA-F0-9]{8}-[a-fA-F0-9]{4}-[a-fA-F0-9]{4}-[a-fA-F0-9]{4}-[a-fA-F0-9]{12}$' THEN RETURN NULL; END IF;
  SELECT * INTO n FROM public.sport_engine_events WHERE id=ident::uuid;
  IF NOT FOUND THEN RETURN NULL; END IF;
  IF n.mirror_game_event_id IS NOT NULL THEN RETURN private.sport_prediction_target('game_event',n.mirror_game_event_id::text); END IF;
  SELECT * INTO b FROM public.sport_engine_bindings WHERE id=n.binding_id AND status='active';
  IF NOT FOUND THEN RETURN NULL; END IF;
  IF b.game_id IS NOT NULL THEN
   SELECT * INTO g FROM public.multi_sport_games WHERE id=b.game_id;
   IF NOT coalesce(g.is_public,false) THEN RETURN NULL; END IF;
   game_slug:=g.slug;tz:=coalesce(nullif(g.timezone,''),'Africa/Lagos');
  ELSIF b.tournament_id IS NOT NULL THEN
   SELECT * INTO t FROM public.tournaments WHERE id=b.tournament_id;
   IF NOT coalesce(t.is_public,false) THEN RETURN NULL; END IF;
   tz:=coalesce(nullif(to_jsonb(t)->>'timezone',''),'Africa/Lagos');
  ELSIF b.competition_id IS NOT NULL THEN
   IF NOT EXISTS(SELECT 1 FROM public.competitions c WHERE id=b.competition_id AND is_public) THEN RETURN NULL; END IF;
   tz:='Africa/Lagos';
  ELSE RETURN NULL; END IF;
  SELECT slug INTO sport FROM public.platform_sports WHERE id=n.platform_sport_id;
  title:=n.title;date_value:=n.event_date;time_value:=n.start_time;status_value:=lower(n.status);hs:=n.home_score;aws:=n.away_score;hi:='participant:'||n.home_participant_id;ai:='participant:'||n.away_participant_id;hn:=n.home_name;an:=n.away_name;winner:='participant:'||n.winner_participant_id;detail:=coalesce(n.score_detail,'{}');sets:=n.best_of;nid:=n.id;mid:=n.match_id;is_medal:=n.medal_mode<>'none';
  SELECT coalesce(r.rules,'{}') INTO rules FROM public.sport_rule_profiles r WHERE r.id=coalesce(n.rule_profile_id,b.rule_profile_id);
  quota:=CASE WHEN rules->>'qualification_slots' ~ '^[0-9]{1,3}$' THEN (rules->>'qualification_slots')::int END;
  SELECT coalesce(jsonb_agg(to_jsonb(p) ORDER BY p.name,p.id),'[]') INTO participants FROM(SELECT DISTINCT 'participant:'||participant_id id,participant_name name FROM public.sport_engine_performances WHERE event_id=n.id AND participant_id IS NOT NULL AND participant_name IS NOT NULL)p;
  SELECT coalesce(jsonb_agg(jsonb_build_object('id','participant:'||p.participant_id,'position',p.rank,'qualified',p.qualified,'status',coalesce(p.status_code,'OK'))),'[]') INTO performance FROM public.sport_engine_performances p WHERE event_id=n.id AND p.verified_at IS NOT NULL;
  published:=n.verification_status IN ('verified','official','confirmed') AND n.verified_at IS NOT NULL;
  managing:=auth.uid() IS NOT NULL AND private.can_manage_sport_binding(b.id);
 END IF;
 IF k='game_event' THEN
  IF e.home_athlete_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.game_athletes WHERE id=e.home_athlete_id AND registration_status='approved') THEN hi:=NULL;hn:=NULL; END IF;
  IF e.away_athlete_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.game_athletes WHERE id=e.away_athlete_id AND registration_status='approved') THEN ai:=NULL;an:=NULL; END IF;
  IF e.home_athlete_id IS NULL AND NOT EXISTS(SELECT 1 FROM public.game_institutions WHERE id=e.home_institution_id AND status NOT IN ('draft','rejected')) THEN hi:=NULL;hn:=NULL; END IF;
  IF e.away_athlete_id IS NULL AND NOT EXISTS(SELECT 1 FROM public.game_institutions WHERE id=e.away_institution_id AND status NOT IN ('draft','rejected')) THEN ai:=NULL;an:=NULL; END IF;
 END IF;
 IF hi IS NOT NULL AND ai IS NOT NULL THEN participants:='[]'; END IF;
 IF hi IS NOT NULL AND hn IS NOT NULL AND NOT EXISTS(SELECT 1 FROM jsonb_array_elements(participants) p WHERE p->>'id'=hi) THEN participants:=participants||jsonb_build_array(jsonb_build_object('id',hi,'name',hn)); END IF;
 IF ai IS NOT NULL AND an IS NOT NULL AND NOT EXISTS(SELECT 1 FROM jsonb_array_elements(participants) p WHERE p->>'id'=ai) THEN participants:=participants||jsonb_build_array(jsonb_build_object('id',ai,'name',an)); END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_catalog.pg_timezone_names WHERE name=tz) THEN RETURN NULL; END IF;
 SELECT * INTO cfg FROM public.sport_prediction_settings WHERE source_kind=source_k AND source_id=source_ident;
 IF cfg.timezone IS NOT NULL THEN tz:=cfg.timezone; END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_catalog.pg_timezone_names WHERE name=tz) THEN RETURN NULL; END IF;
 IF winner IS NULL AND hi IS NOT NULL AND ai IS NOT NULL AND hs IS NOT NULL AND aws IS NOT NULL AND sport IN ('football','futsal','basketball','basketball-3x3','handball','hockey','scrabble','tennis','volleyball','beach-volleyball','badminton','table-tennis','squash','chess') THEN winner:=CASE WHEN hs>aws THEN hi WHEN aws>hs THEN ai ELSE 'draw' END; END IF;
 IF winner IS NULL AND jsonb_array_length(performance)>0 AND (SELECT count(DISTINCT p->>'id') FROM jsonb_array_elements(performance)p WHERE p->>'position'='1' AND p->>'status'='OK')=1 THEN SELECT p->>'id' INTO winner FROM jsonb_array_elements(performance)p WHERE p->>'position'='1' AND p->>'status'='OK' LIMIT 1; END IF;
 RETURN jsonb_build_object('source_kind',source_k,'source_id',source_ident,'match_id',mid,'game_event_id',gid,'native_event_id',nid,'title',title,'sport',sport,'date',date_value,'time',time_value,'timezone',tz,'status',status_value,'home_id',hi,'away_id',ai,'home_name',hn,'away_name',an,'home_score',hs,'away_score',aws,'winner',winner,'participants',participants,'performances',performance,'detail',detail,'best_of',coalesce(cfg.best_of,sets),'qualifier_count',coalesce(cfg.qualifier_count,quota),'medal_event',coalesce(is_medal,false),'game_title',coalesce(cfg.game_title,rules->>'game_title'),'innings_number',cfg.innings_number,'enabled',coalesce(cfg.enabled,true),'selected_formats',to_jsonb(cfg.formats),'published_result',published,'game',game_slug,'can_manage',managing,'tournament_id',coalesce(m.tournament_id,e.source_tournament_id,b.tournament_id));
END $function$
;

CREATE OR REPLACE FUNCTION private.capture_telegram_channel_v154()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare cfg public.telegram_channel_config%rowtype; kind text; v_event_key text; old_status text; new_status text; title text; message text;
begin
 select * into cfg from public.telegram_channel_config where id='main' and enabled and verified_at is not null and chat_id is not null;
 if not found then return new; end if;
 if new.waug_event_id is not null then return new; end if;
 if not exists(select 1 from public.tournaments t where t.id=new.tournament_id and t.is_public is true and lower(t.status) not in('draft','cancelled','canceled')) then return new; end if;
 old_status:=lower(coalesce(old.status,''));new_status:=lower(coalesce(new.status,''));
 if new_status in('completed','ended','finished','ft','full time') and old_status not in('completed','ended','finished','ft','full time') then
  kind:='full_time';title:='Full time';v_event_key:='full_time:'||new.id;
 elsif new_status in('live','half time','in progress') and old_status not in('live','half time','in progress') then
  kind:='kickoff';title:='Kickoff';v_event_key:='kickoff:'||new.id;
 elsif new_status in('live','half time','in progress') and
  (coalesce(new.home_score,0)+coalesce(new.away_score,0))>(coalesce(old.home_score,0)+coalesce(old.away_score,0)) then
  kind:='goal';title:='Goal';v_event_key:='goal:'||new.id||':'||coalesce(new.home_score,0)||':'||coalesce(new.away_score,0);
 else return new; end if;
 message:=coalesce(new.home_team_name,'Home')||' '||coalesce(new.home_score,0)||' - '||coalesce(new.away_score,0)||' '||coalesce(new.away_team_name,'Away');
 if lower(coalesce(new.result_type,''))='walkover' then title:='Walkover awarded';message:='Awarded result, match not played. '||message; end if;
 insert into public.telegram_channel_outbox(event_key,match_id,chat_id,kind,title,message,target_url)
 values(v_event_key,new.id,cfg.chat_id,kind,title,message,'https://skor.africa/match-centre?match='||new.id)
 on conflict(event_key) do nothing;
 return new;
end $function$
;

CREATE OR REPLACE FUNCTION private.follower_match_notice_v156(p_match text, p_kind text, p_key text, p_detail text DEFAULT ''::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare m public.matches%rowtype; r record; k text; title text; body text; url text;
begin
 select * into m from public.matches where id=p_match;
 if not found or upper(coalesce(m.publication_status,''))='DRAFT' or not exists(select 1 from public.tournaments t where t.id=m.tournament_id and t.is_public is true and lower(coalesce(t.status,'')) not in ('draft','cancelled','canceled')) then return; end if;
 perform pg_advisory_xact_lock(hashtext('follower-notice:'||p_key));
 title:=case p_kind when 'live' then 'Kickoff' when 'goals' then 'Goal' when 'halftime' then 'Half time' when 'fulltime' then 'Full time' else null end;
 if title is null then return; end if;
 body:=coalesce(m.home_team_name,'Home')||' '||coalesce(m.home_score,0)||' - '||coalesce(m.away_score,0)||' '||coalesce(m.away_team_name,'Away')||case when p_detail<>'' then '. '||p_detail else '' end;
 if p_kind='goals' then body:=coalesce(m.home_team_name,'Home')||' vs '||coalesce(m.away_team_name,'Away')||'. '||p_detail; end if;
 if lower(coalesce(m.result_type,''))='walkover' then title:='Walkover awarded';body:='Awarded result, match not played. '||body; end if;
 url:='/matches/'||m.id;
 for r in
  select u.id uid,u.email,u.email_confirmed_at,
   bool_or(f.notify_in_app) and coalesce(np.in_app,true) app,
   bool_or(f.notify_email) and coalesce(np.email,true) mail,
   bool_or(f.notify_telegram) and coalesce(np.telegram,true) telegram,
   (select a.chat_id from public.telegram_admins a where a.user_id=u.id limit 1) chat
  from public.tournament_followers f join auth.users u on u.id::text=f.user_id and u.deleted_at is null
  left join public.notification_preferences np on np.user_id=u.id
  where ((f.competition_id is not null and f.competition_id=coalesce(m.competition_id,(select t.competition_id from public.tournaments t where t.id=m.tournament_id))) or f.tournament_id=m.tournament_id)
   and case p_kind when 'live' then coalesce(f.notify_live,true) when 'goals' then coalesce(f.notify_goals,true) when 'halftime' then coalesce(f.notify_halftime,true) when 'fulltime' then coalesce(f.notify_fulltime,true) else false end
   and coalesce(np.competition_updates,true) and (p_kind<>'fulltime' or coalesce(np.results,true))
  group by u.id,u.email,u.email_confirmed_at,np.in_app,np.email,np.telegram
 loop
  k:='follower:'||p_key||':'||r.uid;
  if r.app then
   insert into public.app_notifications(user_id,type,title,body,action_url,entity_type,entity_id,metadata)
   select r.uid,'match_'||p_kind,title,body,url,'match',m.id,jsonb_build_object('delivery_key',k)
   where not exists(select 1 from public.app_notifications n where n.user_id=r.uid and n.metadata->>'delivery_key'=k);
  end if;
  if r.mail and r.email_confirmed_at is not null then
   insert into private.communication_jobs(event_key,kind,recipient_user_id,recipient_email,subject,body,action_url)
   values(k||':email','follower_email',r.uid,r.email,title||': '||m.home_team_name||' vs '||m.away_team_name,body||E'\nhttps://skor.africa'||url,url) on conflict(event_key) do nothing;
  end if;
  if r.telegram and r.chat is not null then
   insert into private.communication_jobs(event_key,kind,recipient_user_id,recipient_email,recipient_chat_id,subject,body,action_url)
   values(k||':telegram','follower_telegram',r.uid,'',r.chat,title,body||E'\nhttps://skor.africa'||url,url) on conflict(event_key) do nothing;
  end if;
 end loop;
end $function$
;

CREATE OR REPLACE FUNCTION public.get_match_close_integrity(p_match_id text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  m public.matches%rowtype;
  home_goals int:=0; away_goals int:=0;
  cards int:=0; subs int:=0;
  score_ok boolean;
  warnings jsonb:='[]'::jsonb;
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  if not private.can_manage_match(p_match_id) and not private.current_user_is_admin() then
    raise exception 'Organizer permission required';
  end if;
  select * into m from public.matches where id=p_match_id;
  if not found then raise exception 'Match not found'; end if;

  if lower(coalesce(m.result_type,''))='walkover' then
    return jsonb_build_object('match_id',m.id,'result_type','walkover','played',false,'home_score',m.home_score,'away_score',m.away_score,'ledger_home_goals',0,'ledger_away_goals',0,'score_events_equal',false,'warnings','[]'::jsonb,'can_close',false,'already_published',true,'message','Audited walkover award; no played goal events are expected.');
  end if;

  select
    count(*) filter(where lower(coalesce(me.event_type,''))='goal' and me.team_id=m.home_team_id and lower(coalesce(me.status,'approved')) not in ('deleted','void','rejected')),
    count(*) filter(where lower(coalesce(me.event_type,''))='goal' and me.team_id=m.away_team_id and lower(coalesce(me.status,'approved')) not in ('deleted','void','rejected')),
    count(*) filter(where lower(coalesce(me.event_type,'')) in ('yellow_card','red_card','card') and lower(coalesce(me.status,'approved')) not in ('deleted','void','rejected')),
    count(*) filter(where lower(coalesce(me.event_type,'')) in ('substitution','sub') and lower(coalesce(me.status,'approved')) not in ('deleted','void','rejected'))
  into home_goals,away_goals,cards,subs
  from public.match_events me where me.match_id=p_match_id;

  score_ok := coalesce(m.home_score,0)=coalesce(home_goals,0) and coalesce(m.away_score,0)=coalesce(away_goals,0);
  if not score_ok then warnings:=warnings||jsonb_build_array(jsonb_build_object('code','SCORE_EVENT_MISMATCH','message',format('Score is %s-%s but accepted goal ledger is %s-%s',coalesce(m.home_score,0),coalesce(m.away_score,0),home_goals,away_goals),'blocking',true)); end if;
  if upper(coalesce(m.match_period,''))<>'FULL_TIME' and lower(coalesce(m.status,'')) not in ('completed','finished','full time','full-time','ft','ended','closed') then
    warnings:=warnings||jsonb_build_array(jsonb_build_object('code','NOT_FULL_TIME','message','Match has not been marked Full Time.','blocking',true));
  end if;

  return jsonb_build_object(
    'match_id',m.id,
    'home_team',m.home_team_name,'away_team',m.away_team_name,
    'home_score',coalesce(m.home_score,0),'away_score',coalesce(m.away_score,0),
    'ledger_home_goals',home_goals,'ledger_away_goals',away_goals,
    'cards',cards,'substitutions',subs,
    'score_events_equal',score_ok,
    'warnings',warnings,
    'can_close',not exists(select 1 from jsonb_array_elements(warnings) w where coalesce((w->>'blocking')::boolean,false))
  );
end;
$function$
;

CREATE OR REPLACE FUNCTION private.refresh_match_data_integrity(p_match_id text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  m public.matches%rowtype;
  v_goals integer := 0;
  v_events integer := 0;
  v_linked_major integer := 0;
  v_lineups integer := 0;
  v_legacy integer := 0;
  v_reports integer := 0;
  v_records integer := 0;
  v_confirmed integer := 0;
  v_score_total integer := 0;
  v_status text := 'pending';
  v_reasons text[] := '{}';
begin
  select * into m from public.matches where id = p_match_id;
  if not found then
    delete from public.match_data_integrity where match_id = p_match_id;
    return;
  end if;

  if lower(coalesce(m.result_type,''))='walkover' then
    delete from public.match_data_integrity where match_id=p_match_id;
    return;
  end if;
  v_score_total := coalesce(m.home_score,0) + coalesce(m.away_score,0);

  select
    count(*)::integer,
    count(*) filter (where e.event_type in ('goal','penalty_goal','own_goal'))::integer,
    count(*) filter (
      where e.event_type in ('goal','penalty_goal','own_goal','yellow_card','red_card')
        and e.player_id is not null
    )::integer
  into v_events,v_goals,v_linked_major
  from public.match_events e
  where e.match_id = p_match_id
    and (e.status is null or lower(e.status) in ('approved','confirmed','verified','published'));

  select count(*)::integer into v_lineups
  from public.match_lineup_players where match_id = p_match_id;

  select
    (select count(*) from public.match_lineups where match_id = p_match_id)
    + (select count(*) from public.match_squads where match_id = p_match_id)
  into v_legacy;

  select
    (select count(*) from public.match_report_documents where match_id = p_match_id)
    + (select count(*) from public.referee_match_reports where match_id = p_match_id)
  into v_reports;

  select count(*)::integer,
         count(*) filter (where appearance_confirmed and verification_status <> 'disputed')::integer
  into v_records,v_confirmed
  from public.player_match_records where match_id = p_match_id;

  if lower(trim(coalesce(m.status,''))) in ('completed','complete','finished','full time','full_time','ended') then
    if v_goals > v_score_total then
      v_status := 'mismatch';
      v_reasons := array_append(v_reasons,'goal_events_exceed_final_score');
    elsif v_events = 0 and v_records = 0 and v_lineups = 0 and v_legacy = 0 and v_reports = 0 then
      v_status := 'score_only';
      v_reasons := array_append(v_reasons,'no_player_evidence');
    elsif v_confirmed > 0 and (v_lineups + v_legacy) > 0 and v_score_total = v_goals then
      v_status := 'full_verified';
    else
      v_status := 'partial_verified';
      if v_confirmed = 0 then v_reasons := array_append(v_reasons,'appearances_unconfirmed'); end if;
      if v_score_total > v_goals then v_reasons := array_append(v_reasons,'score_not_fully_attributed'); end if;
    end if;
  elsif v_records > 0 or v_events > 0 or v_lineups > 0 or v_legacy > 0 or v_reports > 0 then
    v_status := 'partial_verified';
    v_reasons := array_append(v_reasons,'match_not_completed');
    if v_confirmed = 0 then v_reasons := array_append(v_reasons,'appearances_unconfirmed'); end if;
  else
    v_status := 'pending';
    v_reasons := array_append(v_reasons,'match_not_completed');
  end if;

  insert into public.match_data_integrity (
    match_id,tournament_id,competition_id,match_status,home_score,away_score,
    score_goal_total,verified_goal_events,goal_gap,lineup_player_count,
    legacy_lineup_count,report_count,event_count,linked_major_event_count,
    player_record_count,confirmed_appearance_count,data_status,
    requires_review,enrichment_required,review_reasons,calculated_at,updated_at
  ) values (
    m.id,m.tournament_id,m.competition_id,m.status,coalesce(m.home_score,0),coalesce(m.away_score,0),
    v_score_total,v_goals,v_score_total-v_goals,v_lineups,v_legacy,v_reports,v_events,
    v_linked_major,v_records,v_confirmed,v_status,
    v_status = 'mismatch',v_status <> 'full_verified',v_reasons,now(),now()
  )
  on conflict (match_id) do update set
    tournament_id=excluded.tournament_id,competition_id=excluded.competition_id,
    match_status=excluded.match_status,home_score=excluded.home_score,away_score=excluded.away_score,
    score_goal_total=excluded.score_goal_total,verified_goal_events=excluded.verified_goal_events,
    goal_gap=excluded.goal_gap,lineup_player_count=excluded.lineup_player_count,
    legacy_lineup_count=excluded.legacy_lineup_count,report_count=excluded.report_count,
    event_count=excluded.event_count,linked_major_event_count=excluded.linked_major_event_count,
    player_record_count=excluded.player_record_count,
    confirmed_appearance_count=excluded.confirmed_appearance_count,
    data_status=excluded.data_status,requires_review=excluded.requires_review,
    enrichment_required=excluded.enrichment_required,review_reasons=excluded.review_reasons,
    calculated_at=now(),updated_at=now();
end;
$function$
;

CREATE OR REPLACE FUNCTION private.phase8_recalculate_match_stats(p_match_id text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE existing_official int;
BEGIN
  if exists(select 1 from public.matches where id=p_match_id and lower(coalesce(result_type,''))='walkover') then
    return jsonb_build_object('status','NOT_PLAYED','result_type','walkover','player_rows',0,'team_rows',0);
  end if;
  SELECT count(*) INTO existing_official
  FROM public.match_team_statistics_v2
  WHERE match_id=p_match_id
    AND coverage_level='OFFICIAL_SOURCE'
    AND coalesce(coverage->>'source','') IN ('1xcup_public','1xcup_public_match_page');
  IF existing_official >= 2 THEN
    UPDATE public.match_statistics_state
       SET coverage_level='OFFICIAL_SOURCE', coverage=jsonb_build_object('official',true,'source','1xcup_public_match_page','protected',true), calculation_status='CURRENT', team_rows=existing_official, last_calculated_at=now(), updated_at=now()
     WHERE match_id=p_match_id;
    RETURN jsonb_build_object('status','CURRENT','coverage_level','OFFICIAL_SOURCE','team_rows',existing_official,'protected',true);
  END IF;
  RAISE EXCEPTION 'DERIVED_STATS_RECALC_DISABLED_FOR_NON_OFFICIAL_MATCH_PENDING_ENGINE_V9';
END $function$
;

CREATE OR REPLACE FUNCTION private.refresh_match_intelligence_v2(p_match_id text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$ begin
 if exists(select 1 from public.matches where id=p_match_id and lower(coalesce(result_type,''))='walkover') then return; end if; perform private.phase8_recalculate_match_stats(p_match_id); end $function$

;

CREATE OR REPLACE FUNCTION public.recalculate_match_ratings(p_match_id text, p_configuration_id uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$ declare cfg uuid; p record; countn int:=0; m public.matches%rowtype; candidates jsonb; topid text; toprating numeric; begin if auth.uid() is not null and not (private.current_user_is_admin() or private.can_manage_match(p_match_id) or private.phase6_can_read_analysis(p_match_id)) then raise exception 'Permission denied'; end if; select * into m from public.matches where id=p_match_id; if not found then raise exception 'Match not found'; end if; if lower(coalesce(m.result_type,''))='walkover' then return jsonb_build_object('match_id',p_match_id,'ratings_calculated',0,'status','NOT_PLAYED'); end if; cfg:=p_configuration_id; if cfg is null then select id into cfg from public.rating_configurations where sport='football' and active order by version desc limit 1; end if; if cfg is null then raise exception 'No active rating configuration'; end if; for p in select distinct tournament_player_id from public.player_match_records where match_id=p_match_id and tournament_player_id is not null loop perform private.phase9_calculate_one(p_match_id,p.tournament_player_id,cfg); countn:=countn+1; end loop; select coalesce(jsonb_agg(to_jsonb(x) order by x.final_rating desc,x.minutes_played desc,x.tournament_player_id),'[]'::jsonb) into candidates from (select tournament_player_id,final_rating,minutes_played,position_group from public.player_match_ratings where match_id=p_match_id and eligible order by final_rating desc,minutes_played desc,tournament_player_id limit 3) x; select tournament_player_id,final_rating into topid,toprating from public.player_match_ratings where match_id=p_match_id and eligible order by final_rating desc,minutes_played desc,tournament_player_id limit 1; insert into public.match_rating_recommendations(match_id,tournament_id,competition_id,rating_configuration_id,rating_version,recommended_player_id,recommended_rating,candidates,status,updated_at) select m.id,m.tournament_id,m.competition_id,cfg,c.version,topid,toprating,candidates,case when topid is null then 'NO_AWARD' else 'RECOMMENDED' end,now() from public.rating_configurations c where c.id=cfg on conflict(match_id) do update set tournament_id=excluded.tournament_id,competition_id=excluded.competition_id,rating_configuration_id=excluded.rating_configuration_id,rating_version=excluded.rating_version,recommended_player_id=excluded.recommended_player_id,recommended_rating=excluded.recommended_rating,candidates=excluded.candidates,status=case when public.match_rating_recommendations.status in ('CONFIRMED','OVERRIDDEN') then public.match_rating_recommendations.status else excluded.status end,updated_at=now(); return jsonb_build_object('match_id',p_match_id,'ratings_calculated',countn,'recommendation',topid,'recommended_rating',toprating,'configuration_id',cfg); end $function$
;

CREATE OR REPLACE FUNCTION public.recalculate_player_match_rating(p_match_id text, p_tournament_player_id text, p_configuration_id uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$ declare cfg uuid; r public.player_match_ratings%rowtype; begin if auth.uid() is not null and not (private.current_user_is_admin() or private.can_manage_match(p_match_id) or private.phase6_can_read_analysis(p_match_id)) then raise exception 'Permission denied'; end if; if exists(select 1 from public.matches where id=p_match_id and lower(coalesce(result_type,''))='walkover') then return jsonb_build_object('match_id',p_match_id,'status','NOT_PLAYED'); end if; cfg:=p_configuration_id; if cfg is null then select id into cfg from public.rating_configurations where sport='football' and active order by version desc limit 1; end if; if cfg is null then raise exception 'No active rating configuration'; end if; r:=private.phase9_calculate_one(p_match_id,p_tournament_player_id,cfg); return to_jsonb(r); end $function$
;

create or replace function private.football_walkover_v161(p_match_id text,p_absent_team_id text,p_reason text,p_request_id uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare m public.matches%rowtype; a private.football_match_awards%rowtype; h int; aw int; winner text;
begin
 if auth.uid() is null then raise exception 'Authentication required'; end if;
 select * into m from public.matches where id=p_match_id for update;
 if not found then raise exception 'Match not found'; end if;
 if not private.can_manage_tournament(m.tournament_id) then raise exception 'Tournament organizer permission required'; end if;
 if p_request_id is null then raise exception 'Request identifier required'; end if;
 select * into a from private.football_match_awards where request_id=p_request_id;
 if found then
  if a.match_id<>m.id or a.absent_team_id is distinct from p_absent_team_id or a.reason is distinct from trim(p_reason) or a.revoked_at is not null then raise exception 'Request identifier already used'; end if;
  return jsonb_build_object('match_id',m.id,'award_id',a.id,'result_type','walkover','home_score',a.home_score,'away_score',a.away_score,'repeated',true);
 end if;
 if m.waug_event_id is not null or coalesce(nullif(lower(m.sport),''),(select nullif(lower(sport),'') from public.tournaments where id=m.tournament_id),'football')<>'football'
  or exists(select 1 from public.sport_engine_events where match_id=m.id) then raise exception 'Use the approved sport result workflow for this event'; end if;
 if length(coalesce(trim(p_reason),'')) not between 8 and 2000 then raise exception 'Enter the no-show decision and reason (8 to 2000 characters)'; end if;
 if m.home_team_id is null or m.away_team_id is null or m.home_team_id=m.away_team_id or p_absent_team_id is null or p_absent_team_id not in (m.home_team_id,m.away_team_id) then raise exception 'Select one of the two registered teams as absent'; end if;
 if lower(coalesce(m.status,'')) not in ('scheduled','pending','upcoming') or m.actual_kickoff_at is not null
  or coalesce(m.match_minute,0)<>0 or coalesce(m.match_clock_second,0)<>0 or coalesce(m.home_score,0)<>0 or coalesce(m.away_score,0)<>0
  or coalesce(m.match_clock_running,false) or m.official_verified_lock then raise exception 'Only an unplayed fixture can receive a no-show walkover'; end if;
 if exists(select 1 from public.match_events where match_id=m.id)
  or exists(select 1 from public.player_match_ratings where match_id=m.id)
  or exists(select 1 from public.match_team_statistics_v2 where match_id=m.id)
  or exists(select 1 from public.player_match_records where match_id=m.id and coalesce(evidence_source,'')<>'lineup')
  then raise exception 'This fixture has recorded play or analysis. Resolve it through a reviewed result decision'; end if;
 h:=case when p_absent_team_id=m.away_team_id then 3 else 0 end;
 aw:=3-h; winner:=case when h=3 then m.home_team_id else m.away_team_id end;
 insert into private.football_match_awards(match_id,absent_team_id,winner_team_id,home_score,away_score,reason,actor_id,before_match,request_id)
 values(m.id,p_absent_team_id,winner,h,aw,trim(p_reason),auth.uid(),to_jsonb(m),p_request_id) returning * into a;
 -- Submitted lineups remain as evidence; their derived appearances do not represent play.
 delete from public.player_match_records where match_id=m.id;
 update public.matches set home_score=h,away_score=aw,status='Completed',result_type='walkover',publication_status='PUBLISHED',
  final_score_confirmation_status='CONFIRMED',final_score_confirmed_at=now(),final_score_confirmed_by=auth.uid(),
  official_verified_lock=true,locked=true,result_under_review=false,
  match_period='FULL_TIME',match_minute=0,match_clock_second=0,match_clock_running=false,match_clock_anchor_at=null,
  home_score_pens=null,away_score_pens=null,home_penalty_score=null,away_penalty_score=null,went_to_pens=false,
  home_score_90=null,away_score_90=null,home_score_et=null,away_score_et=null,
  man_of_match_player_id=null,man_of_match_name=null,updated_at=now() where id=m.id;
 return jsonb_build_object('match_id',m.id,'award_id',a.id,'result_type','walkover','home_score',h,'away_score',aw,'played',false);
end $$;
revoke all on function private.football_walkover_v161(text,text,text,uuid) from public,anon;
grant execute on function private.football_walkover_v161(text,text,text,uuid) to authenticated;
create or replace function public.record_match_walkover(p_match_id text,p_absent_team_id text,p_reason text,p_request_id uuid)
returns jsonb language sql security invoker set search_path='' as $$
 select private.football_walkover_v161(p_match_id,p_absent_team_id,p_reason,p_request_id);
$$;
revoke all on function public.record_match_walkover(text,text,text,uuid) from public,anon;
grant execute on function public.record_match_walkover(text,text,text,uuid) to authenticated;

create or replace function private.withdraw_walkover_v161(p_match_id text,p_reason text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare m public.matches%rowtype; b public.matches%rowtype; a private.football_match_awards%rowtype;
begin
 if auth.uid() is null then raise exception 'Authentication required'; end if;
 select * into m from public.matches where id=p_match_id for update;
 if not found or not private.can_manage_tournament(m.tournament_id) then raise exception 'Tournament organizer permission required'; end if;
 if length(coalesce(trim(p_reason),'')) not between 8 and 2000 then raise exception 'Enter the withdrawal reason (8 to 2000 characters)'; end if;
 select * into a from private.football_match_awards where match_id=m.id and revoked_at is null for update;
 if not found then raise exception 'No active walkover decision'; end if;
 -- Do not silently undo a winner already used in a knockout fixture.
 if exists(select 1 from public.matches n where n.tournament_id=m.tournament_id and n.id<>m.id
   and lower(coalesce(n.stage_type,n.stage,'')||' '||coalesce(n.round_name,'')) ~ 'knock|round of|quarter|semi|final'
   and a.winner_team_id in(n.home_team_id,n.away_team_id)) then
  raise exception 'Knockout fixtures already use this team. Review progression before withdrawing the award';
 end if;
 b:=jsonb_populate_record(null::public.matches,a.before_match);
 update private.football_match_awards set revoked_at=now(),revoked_by=auth.uid(),revoke_reason=trim(p_reason) where id=a.id;
 update public.matches set status=b.status,result_type=b.result_type,home_score=b.home_score,away_score=b.away_score,
  publication_status=b.publication_status,final_score_confirmation_status=b.final_score_confirmation_status,
  final_score_confirmed_at=b.final_score_confirmed_at,final_score_confirmed_by=b.final_score_confirmed_by,
  official_verified_lock=b.official_verified_lock,locked=b.locked,result_under_review=b.result_under_review,
  match_period=b.match_period,match_minute=b.match_minute,match_clock_second=b.match_clock_second,
  match_clock_running=false,match_clock_anchor_at=null,updated_at=now() where id=m.id;
 return jsonb_build_object('match_id',m.id,'status',b.status,'withdrawn',true);
end $$;
revoke all on function private.withdraw_walkover_v161(text,text) from public,anon;
grant execute on function private.withdraw_walkover_v161(text,text) to authenticated;
create or replace function public.withdraw_match_walkover(p_match_id text,p_reason text)
returns jsonb language sql security invoker set search_path='' as $$ select private.withdraw_walkover_v161(p_match_id,p_reason); $$;
revoke all on function public.withdraw_match_walkover(text,text) from public,anon;
grant execute on function public.withdraw_match_walkover(text,text) to authenticated;
notify pgrst,'reload schema';
