-- SKOR Player Intelligence and Match Data V2
-- One event ledger, one player-match record and one review gate per match.

alter table public.match_events
  add column if not exists event_second integer,
  add column if not exists period text,
  add column if not exists source_event_id text,
  add column if not exists source_system text,
  add column if not exists event_outcome text,
  add column if not exists event_value numeric,
  add column if not exists position_x numeric,
  add column if not exists position_y numeric,
  add column if not exists metadata jsonb not null default '{}'::jsonb,
  add column if not exists updated_at timestamptz not null default now();

create unique index if not exists match_events_source_identity_uq
on public.match_events(source_system, source_event_id)
where source_system is not null and source_event_id is not null;

alter table public.player_match_records
  add column if not exists position_played text,
  add column if not exists starts integer not null default 0,
  add column if not exists substitute_appearances integer not null default 0,
  add column if not exists shots integer not null default 0,
  add column if not exists shots_on_target integer not null default 0,
  add column if not exists big_chances_created integer not null default 0,
  add column if not exists big_chances_missed integer not null default 0,
  add column if not exists passes_attempted integer not null default 0,
  add column if not exists passes_completed integer not null default 0,
  add column if not exists passes_failed integer not null default 0,
  add column if not exists key_passes integer not null default 0,
  add column if not exists progressive_passes integer not null default 0,
  add column if not exists long_passes_completed integer not null default 0,
  add column if not exists crosses_completed integer not null default 0,
  add column if not exists dribbles_attempted integer not null default 0,
  add column if not exists dribbles_completed integer not null default 0,
  add column if not exists tackles_attempted integer not null default 0,
  add column if not exists tackles_won integer not null default 0,
  add column if not exists interceptions integer not null default 0,
  add column if not exists clearances integer not null default 0,
  add column if not exists blocks integer not null default 0,
  add column if not exists fouls_committed integer not null default 0,
  add column if not exists fouls_won integer not null default 0,
  add column if not exists offsides integer not null default 0,
  add column if not exists penalties_scored integer not null default 0,
  add column if not exists penalties_missed integer not null default 0,
  add column if not exists penalties_saved integer not null default 0,
  add column if not exists goals_conceded integer not null default 0,
  add column if not exists clean_sheet boolean not null default false,
  add column if not exists player_of_match boolean not null default false,
  add column if not exists pass_accuracy numeric(5,2),
  add column if not exists tackle_success numeric(5,2),
  add column if not exists rating numeric(4,2),
  add column if not exists rating_confidence text not null default 'no_rating',
  add column if not exists data_completeness smallint not null default 0,
  add column if not exists stat_version integer not null default 2;

create table if not exists public.match_team_statistics_v2 (
  id uuid primary key default gen_random_uuid(),
  match_id text not null references public.matches(id) on delete cascade,
  tournament_id text,
  competition_id text,
  team_id text not null,
  goals integer not null default 0,
  shots integer not null default 0,
  shots_on_target integer not null default 0,
  passes_attempted integer not null default 0,
  passes_completed integer not null default 0,
  pass_accuracy numeric(5,2),
  key_passes integer not null default 0,
  tackles_won integer not null default 0,
  interceptions integer not null default 0,
  clearances integer not null default 0,
  blocks integer not null default 0,
  fouls integer not null default 0,
  yellow_cards integer not null default 0,
  red_cards integer not null default 0,
  saves integer not null default 0,
  corners integer not null default 0,
  offsides integer not null default 0,
  data_completeness smallint not null default 0,
  updated_at timestamptz not null default now(),
  unique(match_id, team_id)
);

create table if not exists public.match_integrity_issues (
  id uuid primary key default gen_random_uuid(),
  issue_key text not null unique,
  match_id text not null references public.matches(id) on delete cascade,
  tournament_id text,
  competition_id text,
  issue_type text not null,
  severity text not null default 'warning' check (severity in ('info','warning','blocking')),
  title text not null,
  details jsonb not null default '{}'::jsonb,
  status text not null default 'open' check (status in ('open','resolved','dismissed')),
  detected_at timestamptz not null default now(),
  resolved_at timestamptz,
  resolved_by uuid references auth.users(id) on delete set null
);

create table if not exists public.match_completion_reviews (
  id uuid primary key default gen_random_uuid(),
  match_id text not null unique references public.matches(id) on delete cascade,
  tournament_id text,
  competition_id text,
  score_verified boolean not null default false,
  lineups_verified boolean not null default false,
  events_verified boolean not null default false,
  substitutions_verified boolean not null default false,
  player_stats_verified boolean not null default false,
  report_generated boolean not null default false,
  review_status text not null default 'pending' check (review_status in ('pending','blocked','verified','published')),
  blocking_issue_count integer not null default 0,
  reviewed_by uuid references auth.users(id) on delete set null,
  reviewed_at timestamptz,
  published_at timestamptz,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists private.match_intelligence_refresh_queue (
  match_id text primary key references public.matches(id) on delete cascade,
  queued_at timestamptz not null default now(),
  attempts integer not null default 0,
  last_error text
);

alter table public.match_team_statistics_v2 enable row level security;
alter table public.match_integrity_issues enable row level security;
alter table public.match_completion_reviews enable row level security;

drop policy if exists match_team_stats_public_read on public.match_team_statistics_v2;
create policy match_team_stats_public_read on public.match_team_statistics_v2
for select to anon, authenticated using (true);

drop policy if exists match_integrity_manager_read on public.match_integrity_issues;
create policy match_integrity_manager_read on public.match_integrity_issues
for select to authenticated using (private.can_manage_tournament(tournament_id));

drop policy if exists match_completion_manager_read on public.match_completion_reviews;
create policy match_completion_manager_read on public.match_completion_reviews
for select to authenticated using (private.can_manage_tournament(tournament_id));

grant select on public.match_team_statistics_v2 to anon, authenticated;
grant select on public.match_integrity_issues, public.match_completion_reviews to authenticated;

create or replace function private.event_is_verified(p_status text)
returns boolean language sql immutable as $$
  select p_status is null or lower(p_status) in ('approved','confirmed','verified','published');
$$;

create or replace function private.calculate_player_rating_v2(
  p_position text, p_minutes integer, p_goals integer, p_assists integer,
  p_shots_on_target integer, p_key_passes integer, p_passes_completed integer,
  p_passes_failed integer, p_tackles_won integer, p_interceptions integer,
  p_clearances integer, p_blocks integer, p_saves integer, p_goals_conceded integer,
  p_yellow integer, p_red integer, p_penalty_miss integer, p_own_goals integer,
  p_clean_sheet boolean, p_completeness integer
) returns numeric language plpgsql immutable as $$
declare
  v numeric := 6.0;
  pos text := lower(coalesce(p_position,''));
begin
  if coalesce(p_minutes,0) <= 0 or coalesce(p_completeness,0) < 25 then return null; end if;
  v := v + least(coalesce(p_minutes,0),90) / 900.0;
  v := v + coalesce(p_assists,0) * 0.65 + coalesce(p_key_passes,0) * 0.10;
  v := v + coalesce(p_shots_on_target,0) * 0.08 + coalesce(p_tackles_won,0) * 0.08;
  v := v + coalesce(p_interceptions,0) * 0.08 + coalesce(p_blocks,0) * 0.08;
  if pos like '%goal%' or pos in ('gk','keeper') then
    v := v + coalesce(p_goals,0) * 1.20 + coalesce(p_saves,0) * 0.16 - coalesce(p_goals_conceded,0) * 0.18;
    if p_clean_sheet then v := v + 0.55; end if;
  elsif pos like '%def%' or pos in ('cb','lb','rb','lwb','rwb') then
    v := v + coalesce(p_goals,0) * 1.15 + coalesce(p_clearances,0) * 0.05;
    if p_clean_sheet then v := v + 0.35; end if;
  elsif pos like '%mid%' or pos in ('dm','cm','am','lm','rm') then
    v := v + coalesce(p_goals,0) * 0.95 + coalesce(p_passes_completed,0) * 0.006 - coalesce(p_passes_failed,0) * 0.008;
  else
    v := v + coalesce(p_goals,0) * 0.85;
  end if;
  v := v - coalesce(p_yellow,0) * 0.18 - coalesce(p_red,0) * 1.15;
  v := v - coalesce(p_penalty_miss,0) * 0.65 - coalesce(p_own_goals,0) * 0.85;
  return round(greatest(1.0,least(10.0,v)),2);
end;
$$;

create or replace function private.refresh_match_intelligence_v2(p_match_id text)
returns void language plpgsql security definer set search_path='' as $$
declare
  m public.matches%rowtype;
  v_goal_events integer;
  v_blocking integer;
begin
  select * into m from public.matches where id=p_match_id;
  if not found then return; end if;

  -- Ensure the canonical player rows exist before applying detailed statistics.
  perform private.rebuild_player_match_records(p_match_id);

  update public.player_match_records r set
    position_played=coalesce((select lp.position from public.match_lineup_players lp where lp.match_id=r.match_id and (lp.tournament_player_id=r.tournament_player_id or lp.player_id=r.tournament_player_id) limit 1),r.position_played),
    starts=case when r.is_starter then 1 else 0 end,
    substitute_appearances=case when r.appearance_confirmed and not r.is_starter then 1 else 0 end,
    shots=(select count(*) from public.match_events e where e.match_id=r.match_id and private.event_is_verified(e.status) and e.player_id in (r.tournament_player_id,r.profile_id) and e.event_type in ('shot_on_target','shot_off_target','goal','penalty_goal')),
    shots_on_target=(select count(*) from public.match_events e where e.match_id=r.match_id and private.event_is_verified(e.status) and e.player_id in (r.tournament_player_id,r.profile_id) and e.event_type in ('shot_on_target','goal','penalty_goal')),
    big_chances_created=(select count(*) from public.match_events e where e.match_id=r.match_id and private.event_is_verified(e.status) and e.player_id in (r.tournament_player_id,r.profile_id) and e.event_type='big_chance_created'),
    big_chances_missed=(select count(*) from public.match_events e where e.match_id=r.match_id and private.event_is_verified(e.status) and e.player_id in (r.tournament_player_id,r.profile_id) and e.event_type='big_chance_missed'),
    passes_completed=(select count(*) from public.match_events e where e.match_id=r.match_id and private.event_is_verified(e.status) and e.player_id in (r.tournament_player_id,r.profile_id) and e.event_type='pass_completed'),
    passes_failed=(select count(*) from public.match_events e where e.match_id=r.match_id and private.event_is_verified(e.status) and e.player_id in (r.tournament_player_id,r.profile_id) and e.event_type='pass_failed'),
    key_passes=(select count(*) from public.match_events e where e.match_id=r.match_id and private.event_is_verified(e.status) and e.player_id in (r.tournament_player_id,r.profile_id) and e.event_type='key_pass'),
    progressive_passes=(select count(*) from public.match_events e where e.match_id=r.match_id and private.event_is_verified(e.status) and e.player_id in (r.tournament_player_id,r.profile_id) and e.event_type='progressive_pass'),
    long_passes_completed=(select count(*) from public.match_events e where e.match_id=r.match_id and private.event_is_verified(e.status) and e.player_id in (r.tournament_player_id,r.profile_id) and e.event_type='long_pass_completed'),
    crosses_completed=(select count(*) from public.match_events e where e.match_id=r.match_id and private.event_is_verified(e.status) and e.player_id in (r.tournament_player_id,r.profile_id) and e.event_type='cross_completed'),
    dribbles_attempted=(select count(*) from public.match_events e where e.match_id=r.match_id and private.event_is_verified(e.status) and e.player_id in (r.tournament_player_id,r.profile_id) and e.event_type in ('dribble_completed','dribble_failed')),
    dribbles_completed=(select count(*) from public.match_events e where e.match_id=r.match_id and private.event_is_verified(e.status) and e.player_id in (r.tournament_player_id,r.profile_id) and e.event_type='dribble_completed'),
    tackles_attempted=(select count(*) from public.match_events e where e.match_id=r.match_id and private.event_is_verified(e.status) and e.player_id in (r.tournament_player_id,r.profile_id) and e.event_type in ('tackle_won','tackle_lost')),
    tackles_won=(select count(*) from public.match_events e where e.match_id=r.match_id and private.event_is_verified(e.status) and e.player_id in (r.tournament_player_id,r.profile_id) and e.event_type='tackle_won'),
    interceptions=(select count(*) from public.match_events e where e.match_id=r.match_id and private.event_is_verified(e.status) and e.player_id in (r.tournament_player_id,r.profile_id) and e.event_type='interception'),
    clearances=(select count(*) from public.match_events e where e.match_id=r.match_id and private.event_is_verified(e.status) and e.player_id in (r.tournament_player_id,r.profile_id) and e.event_type='clearance'),
    blocks=(select count(*) from public.match_events e where e.match_id=r.match_id and private.event_is_verified(e.status) and e.player_id in (r.tournament_player_id,r.profile_id) and e.event_type='block'),
    fouls_committed=(select count(*) from public.match_events e where e.match_id=r.match_id and private.event_is_verified(e.status) and e.player_id in (r.tournament_player_id,r.profile_id) and e.event_type in ('foul','foul_committed')),
    fouls_won=(select count(*) from public.match_events e where e.match_id=r.match_id and private.event_is_verified(e.status) and e.player_id in (r.tournament_player_id,r.profile_id) and e.event_type='foul_won'),
    offsides=(select count(*) from public.match_events e where e.match_id=r.match_id and private.event_is_verified(e.status) and e.player_id in (r.tournament_player_id,r.profile_id) and e.event_type='offside'),
    penalties_scored=(select count(*) from public.match_events e where e.match_id=r.match_id and private.event_is_verified(e.status) and e.player_id in (r.tournament_player_id,r.profile_id) and e.event_type='penalty_goal'),
    penalties_missed=(select count(*) from public.match_events e where e.match_id=r.match_id and private.event_is_verified(e.status) and e.player_id in (r.tournament_player_id,r.profile_id) and e.event_type='penalty_miss'),
    penalties_saved=(select count(*) from public.match_events e where e.match_id=r.match_id and private.event_is_verified(e.status) and e.player_id in (r.tournament_player_id,r.profile_id) and e.event_type='penalty_saved'),
    passes_attempted=(select count(*) from public.match_events e where e.match_id=r.match_id and private.event_is_verified(e.status) and e.player_id in (r.tournament_player_id,r.profile_id) and e.event_type in ('pass_completed','pass_failed')),
    pass_accuracy=case when (select count(*) from public.match_events e where e.match_id=r.match_id and private.event_is_verified(e.status) and e.player_id in (r.tournament_player_id,r.profile_id) and e.event_type in ('pass_completed','pass_failed'))>0 then round(100.0*(select count(*) from public.match_events e where e.match_id=r.match_id and private.event_is_verified(e.status) and e.player_id in (r.tournament_player_id,r.profile_id) and e.event_type='pass_completed')/(select count(*) from public.match_events e where e.match_id=r.match_id and private.event_is_verified(e.status) and e.player_id in (r.tournament_player_id,r.profile_id) and e.event_type in ('pass_completed','pass_failed')),2) end,
    data_completeness=least(100,25 + case when r.minutes_played is not null then 20 else 0 end + case when exists(select 1 from public.match_events e where e.match_id=r.match_id and private.event_is_verified(e.status) and e.player_id in (r.tournament_player_id,r.profile_id)) then 25 else 0 end + case when exists(select 1 from public.match_events e where e.match_id=r.match_id and private.event_is_verified(e.status) and e.player_id in (r.tournament_player_id,r.profile_id) and e.event_type in ('pass_completed','pass_failed','tackle_won','shot_on_target')) then 30 else 0 end),
    updated_at=now()
  where r.match_id=p_match_id;

  update public.player_match_records r set
    rating=private.calculate_player_rating_v2(r.position_played,r.minutes_played,r.goals,r.assists,r.shots_on_target,r.key_passes,r.passes_completed,r.passes_failed,r.tackles_won,r.interceptions,r.clearances,r.blocks,r.goalkeeper_saves,r.goals_conceded,r.yellow_cards,r.red_cards,r.penalties_missed,r.own_goals,r.clean_sheet,r.data_completeness),
    rating_confidence=case when r.data_completeness>=85 then 'verified' when r.data_completeness>=55 then 'partial' when r.verification_status='organizer_confirmed' then 'organizer_confirmed' else 'limited' end
  where r.match_id=p_match_id and r.appearance_confirmed;

  insert into public.match_team_statistics_v2(match_id,tournament_id,competition_id,team_id,goals,shots,shots_on_target,passes_attempted,passes_completed,pass_accuracy,key_passes,tackles_won,interceptions,clearances,blocks,fouls,yellow_cards,red_cards,saves,corners,offsides,data_completeness)
  select p_match_id,m.tournament_id,m.competition_id,t.team_id,
    count(*) filter(where e.event_type in ('goal','penalty_goal')),
    count(*) filter(where e.event_type in ('shot_on_target','shot_off_target','goal','penalty_goal')),
    count(*) filter(where e.event_type in ('shot_on_target','goal','penalty_goal')),
    count(*) filter(where e.event_type in ('pass_completed','pass_failed')),
    count(*) filter(where e.event_type='pass_completed'),
    case when count(*) filter(where e.event_type in ('pass_completed','pass_failed'))>0 then round(100.0*count(*) filter(where e.event_type='pass_completed')/count(*) filter(where e.event_type in ('pass_completed','pass_failed')),2) end,
    count(*) filter(where e.event_type='key_pass'),count(*) filter(where e.event_type='tackle_won'),count(*) filter(where e.event_type='interception'),count(*) filter(where e.event_type='clearance'),count(*) filter(where e.event_type='block'),count(*) filter(where e.event_type in ('foul','foul_committed')),count(*) filter(where e.event_type='yellow_card'),count(*) filter(where e.event_type='red_card'),count(*) filter(where e.event_type='goalkeeper_save'),count(*) filter(where e.event_type='corner'),count(*) filter(where e.event_type='offside'),
    least(100,25+case when count(e.id)>0 then 25 else 0 end+case when count(*) filter(where e.event_type in ('pass_completed','pass_failed','tackle_won','shot_on_target'))>0 then 50 else 0 end)
  from (values(m.home_team_id),(m.away_team_id)) t(team_id)
  left join public.match_events e on e.match_id=p_match_id and e.team_id=t.team_id and private.event_is_verified(e.status)
  where t.team_id is not null group by t.team_id
  on conflict(match_id,team_id) do update set goals=excluded.goals,shots=excluded.shots,shots_on_target=excluded.shots_on_target,passes_attempted=excluded.passes_attempted,passes_completed=excluded.passes_completed,pass_accuracy=excluded.pass_accuracy,key_passes=excluded.key_passes,tackles_won=excluded.tackles_won,interceptions=excluded.interceptions,clearances=excluded.clearances,blocks=excluded.blocks,fouls=excluded.fouls,yellow_cards=excluded.yellow_cards,red_cards=excluded.red_cards,saves=excluded.saves,corners=excluded.corners,offsides=excluded.offsides,data_completeness=excluded.data_completeness,updated_at=now();

  update public.match_integrity_issues set status='resolved',resolved_at=now() where match_id=p_match_id and status='open';
  select count(*) into v_goal_events from public.match_events e where e.match_id=p_match_id and private.event_is_verified(e.status) and e.event_type in ('goal','penalty_goal','own_goal');
  if coalesce(m.home_score,0)+coalesce(m.away_score,0)<>v_goal_events then
    insert into public.match_integrity_issues(issue_key,match_id,tournament_id,competition_id,issue_type,severity,title,details)
    values(p_match_id||':score_goal_mismatch',p_match_id,m.tournament_id,m.competition_id,'score_goal_mismatch','blocking','Score does not match verified goal events',jsonb_build_object('score_total',coalesce(m.home_score,0)+coalesce(m.away_score,0),'goal_events',v_goal_events))
    on conflict(issue_key) do update set status='open',severity='blocking',details=excluded.details,detected_at=now(),resolved_at=null;
  end if;
  if exists(select 1 from public.match_events e where e.match_id=p_match_id and private.event_is_verified(e.status) and e.event_type in ('goal','penalty_goal','yellow_card','red_card') and e.player_id is null) then
    insert into public.match_integrity_issues(issue_key,match_id,tournament_id,competition_id,issue_type,severity,title)
    values(p_match_id||':unlinked_major_event',p_match_id,m.tournament_id,m.competition_id,'unlinked_major_event','blocking','A goal or card is not linked to a player')
    on conflict(issue_key) do update set status='open',detected_at=now(),resolved_at=null;
  end if;
  if exists(select 1 from public.player_match_records r where r.match_id=p_match_id and r.minutes_played<0) then
    insert into public.match_integrity_issues(issue_key,match_id,tournament_id,competition_id,issue_type,severity,title)
    values(p_match_id||':invalid_minutes',p_match_id,m.tournament_id,m.competition_id,'invalid_minutes','blocking','One or more players have invalid minutes')
    on conflict(issue_key) do update set status='open',detected_at=now(),resolved_at=null;
  end if;
  select count(*) into v_blocking from public.match_integrity_issues where match_id=p_match_id and status='open' and severity='blocking';
  insert into public.match_completion_reviews(match_id,tournament_id,competition_id,score_verified,lineups_verified,events_verified,substitutions_verified,player_stats_verified,review_status,blocking_issue_count)
  values(p_match_id,m.tournament_id,m.competition_id,v_blocking=0,exists(select 1 from public.match_lineup_players where match_id=p_match_id),v_blocking=0,true,v_blocking=0,case when v_blocking=0 then 'verified' else 'blocked' end,v_blocking)
  on conflict(match_id) do update set score_verified=excluded.score_verified,lineups_verified=excluded.lineups_verified,events_verified=excluded.events_verified,player_stats_verified=excluded.player_stats_verified,review_status=excluded.review_status,blocking_issue_count=excluded.blocking_issue_count,updated_at=now();
end;
$$;

create or replace function private.sync_match_intelligence_v2_trigger()
returns trigger language plpgsql security definer set search_path='' as $$
begin
  insert into private.match_intelligence_refresh_queue(match_id,queued_at)
  values(coalesce(new.match_id,old.match_id),now())
  on conflict(match_id) do update set queued_at=excluded.queued_at;
  return coalesce(new,old);
end; $$;

drop trigger if exists sync_player_records_from_events on public.match_events;
drop trigger if exists z_sync_match_intelligence_v2 on public.match_events;
create trigger z_sync_match_intelligence_v2 after insert or update or delete on public.match_events
for each row execute function private.sync_match_intelligence_v2_trigger();

create or replace function private.process_match_intelligence_queue(p_limit integer default 50)
returns integer language plpgsql security definer set search_path='' as $$
declare r record; processed integer:=0;
begin
  for r in select match_id from private.match_intelligence_refresh_queue order by queued_at limit greatest(1,least(p_limit,200)) for update skip locked
  loop
    begin
      perform private.refresh_match_intelligence_v2(r.match_id);
      delete from private.match_intelligence_refresh_queue where match_id=r.match_id;
      processed:=processed+1;
    exception when others then
      update private.match_intelligence_refresh_queue set attempts=attempts+1,last_error=sqlerrm,queued_at=now() where match_id=r.match_id;
    end;
  end loop;
  return processed;
end; $$;

do $$ begin
  if exists(select 1 from pg_extension where extname='pg_cron') then
    if not exists(select 1 from cron.job where jobname='match-intelligence-v2-every-minute') then
      perform cron.schedule('match-intelligence-v2-every-minute','* * * * *','select private.process_match_intelligence_queue(100)');
    end if;
  end if;
end $$;

create or replace function public.finalize_match_intelligence_v2(p_match_id text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare m public.matches%rowtype; review public.match_completion_reviews%rowtype;
begin
  select * into m from public.matches where id=p_match_id;
  if not found then raise exception 'Match not found'; end if;
  if not private.can_manage_tournament(m.tournament_id) then raise exception 'Not authorized'; end if;
  perform private.refresh_match_intelligence_v2(p_match_id);
  select * into review from public.match_completion_reviews where match_id=p_match_id;
  if review.blocking_issue_count>0 then return jsonb_build_object('ok',false,'status','blocked','blocking_issues',review.blocking_issue_count); end if;
  update public.match_completion_reviews set review_status='published',reviewed_by=(select auth.uid()),reviewed_at=now(),published_at=now(),updated_at=now() where match_id=p_match_id;
  return jsonb_build_object('ok',true,'status','published','blocking_issues',0);
end; $$;

revoke all on function public.finalize_match_intelligence_v2(text) from public,anon;
grant execute on function public.finalize_match_intelligence_v2(text) to authenticated;

create or replace view public.player_verified_intelligence
with (security_invoker=true) as
select p.id profile_id,p.public_slug,p.full_name,p.photo_url,p.current_team,p.primary_position,p.secondary_position,p.age,p.nationality,p.preferred_foot,p.verification_status,p.open_to_trials,p.open_to_transfer,
 count(distinct r.match_id)::integer appearances,count(*) filter(where r.is_starter)::integer starts,coalesce(sum(r.minutes_played),0)::integer minutes,
 coalesce(sum(r.goals),0)::integer goals,coalesce(sum(r.assists),0)::integer assists,coalesce(sum(r.yellow_cards),0)::integer yellow_cards,coalesce(sum(r.red_cards),0)::integer red_cards,coalesce(sum(r.goalkeeper_saves),0)::integer goalkeeper_saves,
 round(avg(r.rating),1) performance_rating,count(distinct r.tournament_id)::integer tournaments_played,round(avg(r.confidence),0)::integer evidence_confidence,
 coalesce(sum(r.passes_completed),0)::integer passes_completed,coalesce(sum(r.passes_attempted),0)::integer passes_attempted,
 case when sum(r.passes_attempted)>0 then round(100.0*sum(r.passes_completed)/sum(r.passes_attempted),1) end pass_accuracy,
 coalesce(sum(r.key_passes),0)::integer key_passes,coalesce(sum(r.shots_on_target),0)::integer shots_on_target,
 coalesce(sum(r.tackles_won),0)::integer tackles_won,coalesce(sum(r.interceptions),0)::integer interceptions,
 round(avg(r.data_completeness),0)::integer data_confidence
from public.player_profiles p join public.player_match_records r on r.profile_id=p.id
where p.is_public=true and r.appearance_confirmed=true and r.verification_status<>'disputed'
group by p.id,p.public_slug,p.full_name,p.photo_url,p.current_team,p.primary_position,p.secondary_position,p.age,p.nationality,p.preferred_foot,p.verification_status,p.open_to_trials,p.open_to_transfer;

grant select on public.player_verified_intelligence to anon,authenticated;

do $$ declare r record; begin
  for r in select id from public.matches where lower(status) in ('live','completed','finished','full time','ended') loop
    perform private.refresh_match_intelligence_v2(r.id);
  end loop;
end $$;
