-- SKOR Manager Phase Four: transfers, contracts, training, injuries and new seasons.

alter table public.manager_players
  add column if not exists injury_matches_remaining smallint not null default 0;

alter table public.manager_players
  drop constraint if exists manager_players_injury_matches_remaining_check;
alter table public.manager_players
  add constraint manager_players_injury_matches_remaining_check
  check (injury_matches_remaining between 0 and 10);

create table if not exists public.manager_transfer_listings (
  id uuid primary key default gen_random_uuid(),
  player_id uuid not null references public.manager_players(id) on delete cascade,
  seller_club_id uuid not null references public.manager_clubs(id),
  asking_price bigint not null check (asking_price > 0),
  status text not null default 'active' check (status in ('active', 'completed', 'withdrawn')),
  buyer_club_id uuid references public.manager_clubs(id),
  listed_at timestamptz not null default now(),
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists manager_transfer_listings_active_player_uq
  on public.manager_transfer_listings(player_id) where status = 'active';
create index if not exists manager_transfer_listings_status_price_idx
  on public.manager_transfer_listings(status, asking_price);

create table if not exists public.manager_transfer_transactions (
  id uuid primary key default gen_random_uuid(),
  player_id uuid not null references public.manager_players(id),
  selling_club_id uuid not null references public.manager_clubs(id),
  buying_club_id uuid not null references public.manager_clubs(id),
  transfer_fee bigint not null check (transfer_fee >= 0),
  completed_at timestamptz not null default now()
);

create index if not exists manager_transfer_transactions_player_idx
  on public.manager_transfer_transactions(player_id, completed_at desc);
create index if not exists manager_transfer_transactions_clubs_idx
  on public.manager_transfer_transactions(selling_club_id, buying_club_id, completed_at desc);

create table if not exists public.manager_contract_actions (
  id uuid primary key default gen_random_uuid(),
  club_id uuid not null references public.manager_clubs(id),
  player_id uuid not null references public.manager_players(id),
  previous_end date not null,
  new_end date not null,
  renewal_cost bigint not null check (renewal_cost >= 0),
  created_at timestamptz not null default now()
);

create index if not exists manager_contract_actions_club_idx
  on public.manager_contract_actions(club_id, created_at desc);

create table if not exists public.manager_training_sessions (
  id uuid primary key default gen_random_uuid(),
  club_id uuid not null references public.manager_clubs(id),
  focus text not null check (focus in ('balanced', 'fitness', 'attacking', 'defending')),
  players_trained smallint not null check (players_trained >= 0),
  created_at timestamptz not null default now()
);

create index if not exists manager_training_sessions_club_created_idx
  on public.manager_training_sessions(club_id, created_at desc);

alter table public.manager_transfer_listings enable row level security;
alter table public.manager_transfer_transactions enable row level security;
alter table public.manager_contract_actions enable row level security;
alter table public.manager_training_sessions enable row level security;

revoke all on table public.manager_transfer_listings from anon, authenticated;
revoke all on table public.manager_transfer_transactions from anon, authenticated;
revoke all on table public.manager_contract_actions from anon, authenticated;
revoke all on table public.manager_training_sessions from anon, authenticated;

insert into public.manager_transfer_listings (player_id, seller_club_id, asking_price)
select p.id, p.club_id, greatest(1000000, round(p.market_value * 1.08))::bigint
from public.manager_players p
join public.manager_clubs c on c.id = p.club_id
where c.is_ai_controlled and c.status = 'active' and p.status = 'active'
  and not exists (
    select 1 from public.manager_transfer_listings l
    where l.player_id = p.id and l.status = 'active'
  )
order by p.overall_rating desc, p.market_value desc, p.id
limit 15;

create or replace function public.buy_manager_player_internal(p_user_id uuid, p_listing_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_buyer_id uuid;
  v_seller_id uuid;
  v_player_id uuid;
  v_price bigint;
  v_balance bigint;
  v_squad_number smallint;
  v_player_name text;
begin
  select id, balance into v_buyer_id, v_balance
  from public.manager_clubs
  where owner_user_id = p_user_id and status = 'active' and not is_ai_controlled
  for update;
  if v_buyer_id is null then raise exception 'Manager club not found'; end if;

  select player_id, seller_club_id, asking_price
    into v_player_id, v_seller_id, v_price
  from public.manager_transfer_listings
  where id = p_listing_id and status = 'active'
  for update;
  if v_player_id is null then raise exception 'This transfer listing is no longer available'; end if;
  if v_seller_id = v_buyer_id then raise exception 'This player already belongs to your club'; end if;
  if v_balance < v_price then raise exception 'Your club does not have enough funds'; end if;
  if (select count(*) from public.manager_players where club_id = v_buyer_id and status <> 'released') >= 30 then
    raise exception 'Your first-team squad is full';
  end if;

  select number::smallint into v_squad_number
  from generate_series(1, 99) number
  where not exists (
    select 1 from public.manager_players where club_id = v_buyer_id and squad_number = number
  )
  order by number limit 1;

  delete from public.manager_lineup_players lp
  using public.manager_lineups l, public.manager_fixtures f
  where lp.lineup_id = l.id and l.fixture_id = f.id
    and lp.player_id = v_player_id and f.status = 'scheduled';

  update public.manager_clubs set balance = balance - v_price, updated_at = now() where id = v_buyer_id;
  update public.manager_clubs set balance = balance + v_price, updated_at = now() where id = v_seller_id;
  update public.manager_players set
    club_id = v_buyer_id, squad_number = v_squad_number, status = 'active', updated_at = now()
  where id = v_player_id
  returning first_name || ' ' || last_name into v_player_name;

  update public.manager_transfer_listings set
    status = 'completed', buyer_club_id = v_buyer_id, completed_at = now(), updated_at = now()
  where id = p_listing_id;

  insert into public.manager_transfer_transactions(player_id, selling_club_id, buying_club_id, transfer_fee)
  values (v_player_id, v_seller_id, v_buyer_id, v_price);

  return jsonb_build_object('playerId', v_player_id, 'playerName', v_player_name,
    'fee', v_price, 'squadNumber', v_squad_number, 'balance', v_balance - v_price);
end
$function$;

create or replace function public.sell_manager_player_internal(p_user_id uuid, p_player_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_seller_id uuid;
  v_buyer_id uuid;
  v_fee bigint;
  v_squad_number smallint;
  v_player_name text;
begin
  select id into v_seller_id from public.manager_clubs
  where owner_user_id = p_user_id and status = 'active' and not is_ai_controlled
  for update;
  if v_seller_id is null then raise exception 'Manager club not found'; end if;
  if (select count(*) from public.manager_players where club_id = v_seller_id and status <> 'released') <= 18 then
    raise exception 'You must keep at least 18 players';
  end if;
  if exists (
    select 1 from public.manager_lineup_players lp
    join public.manager_lineups l on l.id = lp.lineup_id
    join public.manager_fixtures f on f.id = l.fixture_id
    where lp.player_id = p_player_id and f.status = 'scheduled'
  ) then raise exception 'Remove this player from your upcoming team sheet before selling'; end if;

  select greatest(500000, round(market_value * 0.90))::bigint, first_name || ' ' || last_name
    into v_fee, v_player_name
  from public.manager_players
  where id = p_player_id and club_id = v_seller_id and status <> 'released'
  for update;
  if v_fee is null then raise exception 'Player not found in your squad'; end if;

  select id into v_buyer_id from public.manager_clubs
  where is_ai_controlled and status = 'active'
  order by random() limit 1;
  if v_buyer_id is null then raise exception 'No buying club is available'; end if;

  select number::smallint into v_squad_number from generate_series(1, 99) number
  where not exists (select 1 from public.manager_players where club_id = v_buyer_id and squad_number = number)
  order by number limit 1;

  update public.manager_clubs set balance = balance + v_fee, updated_at = now() where id = v_seller_id;
  update public.manager_clubs set balance = greatest(0, balance - least(balance, v_fee)), updated_at = now() where id = v_buyer_id;
  update public.manager_players set club_id = v_buyer_id, squad_number = v_squad_number,
    status = 'active', injury_matches_remaining = 0, injury_until = null, updated_at = now()
  where id = p_player_id;
  update public.manager_tactics set
    captain_player_id = case when captain_player_id = p_player_id then null else captain_player_id end,
    penalty_taker_player_id = case when penalty_taker_player_id = p_player_id then null else penalty_taker_player_id end,
    free_kick_taker_player_id = case when free_kick_taker_player_id = p_player_id then null else free_kick_taker_player_id end,
    updated_at = now()
  where club_id = v_seller_id;
  update public.manager_transfer_listings set status = 'withdrawn', updated_at = now()
  where player_id = p_player_id and status = 'active';
  insert into public.manager_transfer_transactions(player_id, selling_club_id, buying_club_id, transfer_fee)
  values (p_player_id, v_seller_id, v_buyer_id, v_fee);

  return jsonb_build_object('playerId', p_player_id, 'playerName', v_player_name, 'fee', v_fee);
end
$function$;

create or replace function public.renew_manager_contract_internal(p_user_id uuid, p_player_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_club_id uuid;
  v_balance bigint;
  v_cost bigint;
  v_previous date;
  v_new date;
  v_player_name text;
begin
  select id, balance into v_club_id, v_balance from public.manager_clubs
  where owner_user_id = p_user_id and status = 'active' and not is_ai_controlled
  for update;
  if v_club_id is null then raise exception 'Manager club not found'; end if;

  select weekly_wage * 26, contract_end, greatest(contract_end, current_date) + interval '2 years',
    first_name || ' ' || last_name
    into v_cost, v_previous, v_new, v_player_name
  from public.manager_players where id = p_player_id and club_id = v_club_id and status <> 'released'
  for update;
  if v_cost is null then raise exception 'Player not found in your squad'; end if;
  if v_balance < v_cost then raise exception 'Your club does not have enough funds for this renewal'; end if;

  update public.manager_clubs set balance = balance - v_cost, updated_at = now() where id = v_club_id;
  update public.manager_players set contract_end = v_new, updated_at = now() where id = p_player_id;
  insert into public.manager_contract_actions(club_id, player_id, previous_end, new_end, renewal_cost)
  values (v_club_id, p_player_id, v_previous, v_new, v_cost);
  return jsonb_build_object('playerId', p_player_id, 'playerName', v_player_name,
    'cost', v_cost, 'contractEnd', v_new, 'balance', v_balance - v_cost);
end
$function$;

create or replace function public.run_manager_training_internal(p_user_id uuid, p_focus text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_club_id uuid;
  v_count smallint;
  v_session_id uuid;
begin
  if p_focus not in ('balanced', 'fitness', 'attacking', 'defending') then
    raise exception 'Choose a valid training focus';
  end if;
  select id into v_club_id from public.manager_clubs
  where owner_user_id = p_user_id and status = 'active' and not is_ai_controlled;
  if v_club_id is null then raise exception 'Manager club not found'; end if;
  if exists (
    select 1 from public.manager_training_sessions
    where club_id = v_club_id and created_at > now() - interval '7 days'
  ) then raise exception 'Your next weekly training session is not available yet'; end if;

  update public.manager_players set
    fitness = least(100, fitness + case when p_focus = 'fitness' then 10 else 6 end),
    morale = least(100, morale + 3),
    form = least(100, form + 4),
    shooting = least(99, shooting + case when p_focus = 'attacking' and position in ('ST','RW','LW','AM') then 1 else 0 end),
    passing = least(99, passing + case when p_focus in ('attacking','balanced') and position <> 'GK' then 1 else 0 end),
    dribbling = least(99, dribbling + case when p_focus = 'attacking' and position in ('ST','RW','LW','AM') then 1 else 0 end),
    tackling = least(99, tackling + case when p_focus = 'defending' and position in ('RB','CB','LB','RWB','LWB','DM') then 1 else 0 end),
    strength = least(99, strength + case when p_focus = 'defending' then 1 else 0 end),
    updated_at = now()
  where club_id = v_club_id and status <> 'released';
  get diagnostics v_count = row_count;
  insert into public.manager_training_sessions(club_id, focus, players_trained)
  values (v_club_id, p_focus, v_count) returning id into v_session_id;
  return jsonb_build_object('sessionId', v_session_id, 'focus', p_focus, 'playersTrained', v_count,
    'nextAvailableAt', now() + interval '7 days');
end
$function$;

create or replace function public.start_manager_next_season_internal(p_user_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_club_id uuid;
  v_previous_id uuid;
  v_competition_id uuid;
  v_season_id uuid;
  v_number integer;
  v_clubs uuid[];
  v_fixture record;
  v_ai_club_id uuid;
  v_lineup_id uuid;
  v_positions jsonb;
begin
  select id into v_club_id from public.manager_clubs
  where owner_user_id = p_user_id and status = 'active' and not is_ai_controlled;
  if v_club_id is null then raise exception 'Manager club not found'; end if;

  select s.id, s.competition_id into v_previous_id, v_competition_id
  from public.manager_seasons s
  join public.manager_season_clubs sc on sc.season_id = s.id
  where sc.club_id = v_club_id
  order by s.created_at desc limit 1;
  if v_previous_id is null then raise exception 'Complete your first season before starting another'; end if;
  if not exists (select 1 from public.manager_seasons where id = v_previous_id and status = 'completed') then
    raise exception 'The current season is not complete';
  end if;
  if exists (
    select 1 from public.manager_seasons s join public.manager_season_clubs sc on sc.season_id = s.id
    where sc.club_id = v_club_id and s.status = 'active'
  ) then raise exception 'An active season already exists'; end if;

  select count(*) + 1 into v_number
  from public.manager_seasons s join public.manager_season_clubs sc on sc.season_id = s.id
  where sc.club_id = v_club_id;
  select array_agg(sc.club_id order by case when sc.club_id = v_club_id then 0 else 1 end, sc.club_id)
    into v_clubs from public.manager_season_clubs sc where sc.season_id = v_previous_id;
  if coalesce(array_length(v_clubs, 1), 0) <> 4 then raise exception 'Four clubs are required'; end if;

  insert into public.manager_seasons(competition_id, name, starts_at, ends_at, status)
  values (v_competition_id, 'Season ' || v_number, now(), now() + interval '42 days', 'active')
  returning id into v_season_id;
  insert into public.manager_season_clubs(season_id, club_id) select v_season_id, unnest(v_clubs);
  update public.manager_competitions set status = 'active' where id = v_competition_id;

  insert into public.manager_fixtures(season_id, home_club_id, away_club_id, matchweek, scheduled_at, status, seed) values
    (v_season_id,v_clubs[4],v_clubs[1],1,now()+interval '1 day','scheduled',floor(random()*9000000000)::bigint),
    (v_season_id,v_clubs[3],v_clubs[2],1,now()+interval '1 day','scheduled',floor(random()*9000000000)::bigint),
    (v_season_id,v_clubs[1],v_clubs[3],2,now()+interval '8 days','scheduled',floor(random()*9000000000)::bigint),
    (v_season_id,v_clubs[2],v_clubs[4],2,now()+interval '8 days','scheduled',floor(random()*9000000000)::bigint),
    (v_season_id,v_clubs[2],v_clubs[1],3,now()+interval '15 days','scheduled',floor(random()*9000000000)::bigint),
    (v_season_id,v_clubs[4],v_clubs[3],3,now()+interval '15 days','scheduled',floor(random()*9000000000)::bigint),
    (v_season_id,v_clubs[1],v_clubs[4],4,now()+interval '22 days','scheduled',floor(random()*9000000000)::bigint),
    (v_season_id,v_clubs[2],v_clubs[3],4,now()+interval '22 days','scheduled',floor(random()*9000000000)::bigint),
    (v_season_id,v_clubs[3],v_clubs[1],5,now()+interval '29 days','scheduled',floor(random()*9000000000)::bigint),
    (v_season_id,v_clubs[4],v_clubs[2],5,now()+interval '29 days','scheduled',floor(random()*9000000000)::bigint),
    (v_season_id,v_clubs[1],v_clubs[2],6,now()+interval '36 days','scheduled',floor(random()*9000000000)::bigint),
    (v_season_id,v_clubs[3],v_clubs[4],6,now()+interval '36 days','scheduled',floor(random()*9000000000)::bigint);

  select positions into v_positions from public.manager_formations where code = '4-4-2';
  for v_fixture in select id, home_club_id, away_club_id from public.manager_fixtures where season_id = v_season_id loop
    foreach v_ai_club_id in array array[v_fixture.home_club_id, v_fixture.away_club_id] loop
      if exists (select 1 from public.manager_clubs where id = v_ai_club_id and is_ai_controlled) then
        insert into public.manager_lineups(fixture_id, club_id, formation_code, is_submitted, submitted_at)
        values(v_fixture.id, v_ai_club_id, '4-4-2', true, now()) returning id into v_lineup_id;
        insert into public.manager_lineup_players(lineup_id, player_id, role, position_slot, slot_order)
        select v_lineup_id, ranked.id,
          case when ranked.slot_order <= 11 then 'starter' else 'substitute' end,
          case when ranked.slot_order <= 11 then v_positions ->> ((ranked.slot_order - 1)::integer) else null end,
          ranked.slot_order
        from (
          select id, row_number() over(order by case when position='GK' then 0 else 1 end, overall_rating desc, id)::smallint slot_order
          from public.manager_players where club_id = v_ai_club_id and status = 'active'
        ) ranked where ranked.slot_order <= 18;
      end if;
    end loop;
  end loop;
  return v_season_id;
end
$function$;

-- Extend matchweek advancement with recovery and a small match injury chance.
create or replace function public.advance_manager_matchweek_internal(p_user_id uuid, p_fixture_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_user_club_id uuid; v_season_id uuid; v_matchweek smallint; v_result jsonb; v_fixture record;
  v_home_name text; v_away_name text; v_home_rating numeric; v_away_rating numeric;
  v_home_score smallint; v_away_score smallint; v_season_completed boolean; v_competition_id uuid;
  v_injured_id uuid; v_injured_name text; v_injury_matches smallint; v_injury jsonb := null;
begin
  select id into v_user_club_id from public.manager_clubs
  where owner_user_id=p_user_id and status='active' and not is_ai_controlled;
  if v_user_club_id is null then raise exception 'Manager club not found'; end if;
  select season_id,matchweek into v_season_id,v_matchweek from public.manager_fixtures
  where id=p_fixture_id and status='scheduled' and (home_club_id=v_user_club_id or away_club_id=v_user_club_id) for update;
  if v_season_id is null then raise exception 'League fixture not found'; end if;

  update public.manager_players set
    injury_matches_remaining=greatest(0,injury_matches_remaining-1),
    status=case when injury_matches_remaining<=1 and status='injured' then 'active' else status end,
    injury_until=case when injury_matches_remaining<=1 then null else injury_until end,
    updated_at=now()
  where club_id=v_user_club_id and injury_matches_remaining>0;

  v_result := public.simulate_manager_match_internal(p_user_id,p_fixture_id);
  for v_fixture in select id,home_club_id,away_club_id from public.manager_fixtures
    where season_id=v_season_id and matchweek=v_matchweek and status='scheduled' and id<>p_fixture_id for update
  loop
    select name into v_home_name from public.manager_clubs where id=v_fixture.home_club_id;
    select name into v_away_name from public.manager_clubs where id=v_fixture.away_club_id;
    select avg(overall_rating) into v_home_rating from public.manager_players where club_id=v_fixture.home_club_id and status='active';
    select avg(overall_rating) into v_away_rating from public.manager_players where club_id=v_fixture.away_club_id and status='active';
    v_home_score:=least(5,greatest(0,floor(random()*3+0.3+(v_home_rating-v_away_rating)/14)::integer));
    v_away_score:=least(5,greatest(0,floor(random()*3+(v_away_rating-v_home_rating)/14)::integer));
    insert into public.manager_match_events(fixture_id,sequence_no,minute,event_type,commentary) values
      (v_fixture.id,1,0,'kickoff',v_home_name||' and '||v_away_name||' begin their league match.'),
      (v_fixture.id,2,90,'full_time','Full-time: '||v_home_name||' '||v_home_score||'-'||v_away_score||' '||v_away_name||'.');
    update public.manager_fixtures set status='completed',current_minute=90,home_score=v_home_score,
      away_score=v_away_score,started_at=now(),completed_at=now(),updated_at=now() where id=v_fixture.id;
  end loop;

  if random()<0.18 then
    select p.id,p.first_name||' '||p.last_name into v_injured_id,v_injured_name
    from public.manager_players p join public.manager_lineup_players lp on lp.player_id=p.id
    join public.manager_lineups l on l.id=lp.lineup_id
    where l.fixture_id=p_fixture_id and l.club_id=v_user_club_id and lp.role='starter' and p.status='active'
    order by random() limit 1;
    if v_injured_id is not null then
      v_injury_matches:=1+floor(random()*2)::smallint;
      update public.manager_players set status='injured',injury_matches_remaining=v_injury_matches,
        injury_until=current_date+(v_injury_matches*7),updated_at=now() where id=v_injured_id;
      v_injury:=jsonb_build_object('playerId',v_injured_id,'playerName',v_injured_name,'matches',v_injury_matches);
    end if;
  end if;

  perform public.recalculate_manager_standings_internal(v_season_id);
  v_season_completed:=not exists(select 1 from public.manager_fixtures where season_id=v_season_id and status='scheduled');
  if v_season_completed then
    update public.manager_seasons set status='completed',ends_at=now() where id=v_season_id returning competition_id into v_competition_id;
    update public.manager_competitions set status='completed' where id=v_competition_id;
  end if;
  return v_result||jsonb_build_object('seasonId',v_season_id,'matchweek',v_matchweek,
    'seasonCompleted',v_season_completed,'injury',v_injury);
end
$function$;

revoke all on function public.buy_manager_player_internal(uuid,uuid) from public;
revoke execute on function public.buy_manager_player_internal(uuid,uuid) from anon,authenticated;
grant execute on function public.buy_manager_player_internal(uuid,uuid) to service_role;
revoke all on function public.sell_manager_player_internal(uuid,uuid) from public;
revoke execute on function public.sell_manager_player_internal(uuid,uuid) from anon,authenticated;
grant execute on function public.sell_manager_player_internal(uuid,uuid) to service_role;
revoke all on function public.renew_manager_contract_internal(uuid,uuid) from public;
revoke execute on function public.renew_manager_contract_internal(uuid,uuid) from anon,authenticated;
grant execute on function public.renew_manager_contract_internal(uuid,uuid) to service_role;
revoke all on function public.run_manager_training_internal(uuid,text) from public;
revoke execute on function public.run_manager_training_internal(uuid,text) from anon,authenticated;
grant execute on function public.run_manager_training_internal(uuid,text) to service_role;
revoke all on function public.start_manager_next_season_internal(uuid) from public;
revoke execute on function public.start_manager_next_season_internal(uuid) from anon,authenticated;
grant execute on function public.start_manager_next_season_internal(uuid) to service_role;
revoke all on function public.advance_manager_matchweek_internal(uuid,uuid) from public;
revoke execute on function public.advance_manager_matchweek_internal(uuid,uuid) from anon,authenticated;
grant execute on function public.advance_manager_matchweek_internal(uuid,uuid) to service_role;
