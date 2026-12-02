-- SKOR Africa V71.10
-- GATIG athlete, individual awards, records, snapshots and entity intelligence

create table if not exists public.game_individual_awards (
  id uuid primary key default gen_random_uuid(),
  game_id uuid not null references public.multi_sport_games(id) on delete cascade,
  sport_id uuid references public.game_sports(id) on delete set null,
  event_id uuid references public.game_events(id) on delete set null,
  athlete_id uuid references public.game_athletes(id) on delete set null,
  institution_id uuid references public.game_institutions(id) on delete set null,
  award_type text not null,
  award_label text not null,
  award_scope text not null default 'event' check (award_scope in ('match','event','round','sport','tournament','games')),
  value_numeric numeric,
  value_text text,
  source_type text not null default 'gatig_command',
  source_id text,
  athlete_name text,
  institution_name text,
  sport_name text,
  notes text,
  status text not null default 'active' check (status in ('active','revoked')),
  is_verified boolean not null default true,
  awarded_by uuid,
  verified_by uuid,
  awarded_at timestamptz not null default now(),
  verified_at timestamptz,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists uq_game_individual_awards_source
on public.game_individual_awards(source_type, source_id, award_type)
where source_id is not null;
create index if not exists idx_game_individual_awards_game on public.game_individual_awards(game_id, awarded_at desc);
create index if not exists idx_game_individual_awards_athlete on public.game_individual_awards(game_id, athlete_id, status, is_verified);
create index if not exists idx_game_individual_awards_institution on public.game_individual_awards(game_id, institution_id, status, is_verified);
create index if not exists idx_game_individual_awards_sport on public.game_individual_awards(game_id, sport_id, award_type);

alter table public.game_individual_awards enable row level security;
drop policy if exists game_individual_awards_public_read on public.game_individual_awards;
create policy game_individual_awards_public_read on public.game_individual_awards
for select to anon, authenticated using (is_verified and status='active');
grant select on public.game_individual_awards to anon, authenticated;

-- Canonical athlete link on medals. Old medals were name snapshots only.
alter table public.game_medals add column if not exists athlete_id uuid references public.game_athletes(id) on delete set null;
create index if not exists idx_game_medals_athlete on public.game_medals(game_id, athlete_id);

create or replace function private.resolve_game_medal_athlete_v71_10()
returns trigger language plpgsql security definer set search_path='' as $$
begin
  if new.athlete_id is null and nullif(trim(new.athlete_name),'') is not null then
    select a.id into new.athlete_id
    from public.game_athletes a
    where a.game_id=new.game_id
      and a.institution_id=new.institution_id
      and lower(trim(a.full_name))=lower(trim(new.athlete_name))
    order by a.created_at asc limit 1;
  end if;
  return new;
end $$;
drop trigger if exists trg_resolve_game_medal_athlete_v71_10 on public.game_medals;
create trigger trg_resolve_game_medal_athlete_v71_10
before insert or update of athlete_name,institution_id,game_id on public.game_medals
for each row execute function private.resolve_game_medal_athlete_v71_10();

update public.game_medals m
set athlete_id=a.id
from public.game_athletes a
where m.athlete_id is null
  and nullif(trim(m.athlete_name),'') is not null
  and a.game_id=m.game_id
  and a.institution_id=m.institution_id
  and lower(trim(a.full_name))=lower(trim(m.athlete_name));

create or replace function public.award_gatig_individual_honour_v1(
  p_game_id uuid,
  p_athlete_id uuid,
  p_award_type text,
  p_event_id uuid default null,
  p_sport_id uuid default null,
  p_award_label text default null,
  p_award_scope text default 'event',
  p_value_numeric numeric default null,
  p_value_text text default null,
  p_notes text default null
) returns uuid
language plpgsql security definer set search_path='' as $$
declare
  v_user uuid := auth.uid();
  v_athlete public.game_athletes%rowtype;
  v_sport_id uuid := p_sport_id;
  v_event public.game_events%rowtype;
  v_sport_name text;
  v_inst_name text;
  v_id uuid;
begin
  if v_user is null then raise exception 'Authentication required'; end if;
  if not public.is_organizer_or_admin() and not exists(
    select 1 from public.multi_sport_games g where g.id=p_game_id and g.owner_user_id=v_user
  ) then raise exception 'GATIG organizer or admin access required'; end if;

  select * into v_athlete from public.game_athletes where id=p_athlete_id and game_id=p_game_id;
  if not found then raise exception 'Athlete is not registered for this Games edition'; end if;

  if p_event_id is not null then
    select * into v_event from public.game_events where id=p_event_id and game_id=p_game_id;
    if not found then raise exception 'Event does not belong to this Games edition'; end if;
    v_sport_id := coalesce(v_sport_id,v_event.sport_id);
    if v_sport_id is distinct from v_event.sport_id then raise exception 'Award sport does not match event sport'; end if;
  end if;

  if v_sport_id is null then
    select e.sport_id into v_sport_id from public.game_athlete_sport_entries e
    where e.game_id=p_game_id and e.athlete_id=p_athlete_id and coalesce(e.status,'active') not in ('rejected','withdrawn')
    order by e.created_at limit 1;
  end if;
  if v_sport_id is not null and not exists(
    select 1 from public.game_athlete_sport_entries e where e.game_id=p_game_id and e.athlete_id=p_athlete_id and e.sport_id=v_sport_id and coalesce(e.status,'active') not in ('rejected','withdrawn')
  ) then raise exception 'Athlete is not registered for this sport'; end if;

  select s.name into v_sport_name from public.game_sports s where s.id=v_sport_id and s.game_id=p_game_id;
  select i.name into v_inst_name from public.game_institutions i where i.id=v_athlete.institution_id and i.game_id=p_game_id;

  insert into public.game_individual_awards(
    game_id,sport_id,event_id,athlete_id,institution_id,award_type,award_label,award_scope,
    value_numeric,value_text,source_type,athlete_name,institution_name,sport_name,notes,
    status,is_verified,awarded_by,verified_by,verified_at,metadata
  ) values (
    p_game_id,v_sport_id,p_event_id,p_athlete_id,v_athlete.institution_id,lower(trim(p_award_type)),
    coalesce(nullif(trim(p_award_label),''),initcap(replace(lower(trim(p_award_type)),'_',' '))),
    case when p_award_scope in ('match','event','round','sport','tournament','games') then p_award_scope else 'event' end,
    p_value_numeric,p_value_text,'gatig_command',v_athlete.full_name,v_inst_name,v_sport_name,p_notes,
    'active',true,v_user,v_user,now(),jsonb_build_object('identity_source','game_athletes','institution_source','registered_institution')
  ) returning id into v_id;
  return v_id;
end $$;
grant execute on function public.award_gatig_individual_honour_v1(uuid,uuid,text,uuid,uuid,text,text,numeric,text,text) to authenticated;

create or replace function public.revoke_gatig_individual_honour_v1(p_award_id uuid,p_note text default null)
returns boolean language plpgsql security definer set search_path='' as $$
declare v_user uuid:=auth.uid(); v_game uuid;
begin
  select game_id into v_game from public.game_individual_awards where id=p_award_id;
  if v_game is null then raise exception 'Award not found'; end if;
  if not public.is_organizer_or_admin() and not exists(select 1 from public.multi_sport_games g where g.id=v_game and g.owner_user_id=v_user) then
    raise exception 'GATIG organizer or admin access required';
  end if;
  update public.game_individual_awards set status='revoked',is_verified=false,updated_at=now(),metadata=metadata||jsonb_build_object('revoked_by',v_user,'revoked_at',now(),'revoke_note',p_note) where id=p_award_id;
  return found;
end $$;
grant execute on function public.revoke_gatig_individual_honour_v1(uuid,text) to authenticated;

create or replace view public.gatig_individual_awards_public with (security_invoker=true) as
select a.id,a.game_id,a.sport_id,a.event_id,a.athlete_id,a.institution_id,a.award_type,a.award_label,a.award_scope,
       a.value_numeric,a.value_text,a.athlete_name,a.institution_name,a.sport_name,a.notes,a.awarded_at,a.source_type,
       ga.profile_id,ga.sport_person_id,ga.photo_url,ga.gender,
       gi.short_name as institution_short_name,gi.logo_url as institution_logo_url,
       gs.slug as sport_slug,
       ge.title as event_title,ge.stage as event_stage,ge.event_date,
       mg.edition as game_edition,mg.slug as game_slug
from public.game_individual_awards a
left join public.game_athletes ga on ga.id=a.athlete_id
left join public.game_institutions gi on gi.id=a.institution_id
left join public.game_sports gs on gs.id=a.sport_id
left join public.game_events ge on ge.id=a.event_id
join public.multi_sport_games mg on mg.id=a.game_id
where a.status='active' and a.is_verified;
grant select on public.gatig_individual_awards_public to anon,authenticated;

create or replace view public.gatig_individual_award_athlete_leaderboard with (security_invoker=true) as
select game_id,athlete_id,max(athlete_name) as athlete_name,max(institution_id::text)::uuid as institution_id,max(institution_name) as institution_name,
       count(*)::int as total_awards,
       count(*) filter(where award_type in ('motm','potm','player_of_the_match'))::int as player_of_match_awards,
       count(*) filter(where award_scope in ('sport','tournament','games'))::int as major_awards,
       max(awarded_at) as last_awarded_at
from public.gatig_individual_awards_public
group by game_id,athlete_id;
grant select on public.gatig_individual_award_athlete_leaderboard to anon,authenticated;

create or replace view public.gatig_institution_award_totals with (security_invoker=true) as
select game_id,institution_id,max(institution_name) as institution_name,max(institution_short_name) as institution_short_name,
       count(*)::int as total_awards,
       count(distinct athlete_id)::int as awarded_athletes,
       count(*) filter(where award_type in ('motm','potm','player_of_the_match'))::int as player_of_match_awards,
       count(*) filter(where award_scope in ('sport','tournament','games'))::int as major_awards
from public.gatig_individual_awards_public
group by game_id,institution_id;
grant select on public.gatig_institution_award_totals to anon,authenticated;

create or replace view public.gatig_sport_award_totals with (security_invoker=true) as
select game_id,sport_id,max(sport_name) as sport_name,max(sport_slug) as sport_slug,count(*)::int as total_awards,count(distinct athlete_id)::int as awarded_athletes
from public.gatig_individual_awards_public group by game_id,sport_id;
grant select on public.gatig_sport_award_totals to anon,authenticated;

-- Keep existing match POTM ledger as source of truth and project GATIG awards into the Games layer.
create or replace function private.sync_match_player_award_to_gatig_v71_10()
returns trigger language plpgsql security definer set search_path='' as $$
declare
  v public.match_player_awards%rowtype;
  ev public.game_events%rowtype;
  ath public.game_athletes%rowtype;
  inst uuid;
  inst_name text;
  sport_name text;
begin
  if tg_op='DELETE' then
    delete from public.game_individual_awards where source_type='match_player_awards' and source_id=old.id::text;
    return old;
  end if;
  v:=new;
  select e.* into ev from public.game_events e where e.source_match_id=v.match_id order by e.created_at desc limit 1;
  if not found then return new; end if;

  select a.* into ath from public.game_athletes a
  where a.game_id=ev.game_id and lower(trim(a.full_name))=lower(trim(v.player_name))
    and (a.institution_id in (ev.home_institution_id,ev.away_institution_id) or ev.home_institution_id is null)
  order by case when a.institution_id=ev.home_institution_id then 0 when a.institution_id=ev.away_institution_id then 1 else 2 end,a.created_at limit 1;

  inst:=ath.institution_id;
  if inst is null then
    select i.id into inst from public.game_institutions i
    where i.game_id=ev.game_id and (
      lower(trim(i.name))=lower(trim(coalesce(v.team_name,''))) or lower(trim(i.short_name))=lower(trim(coalesce(v.team_name,'')))
    ) limit 1;
  end if;
  if inst is null and lower(trim(coalesce(v.team_name,'')))=lower(trim(coalesce(ev.home_name,''))) then inst:=ev.home_institution_id; end if;
  if inst is null and lower(trim(coalesce(v.team_name,'')))=lower(trim(coalesce(ev.away_name,''))) then inst:=ev.away_institution_id; end if;
  select i.name into inst_name from public.game_institutions i where i.id=inst;
  select s.name into sport_name from public.game_sports s where s.id=ev.sport_id;

  insert into public.game_individual_awards(
    game_id,sport_id,event_id,athlete_id,institution_id,award_type,award_label,award_scope,source_type,source_id,
    athlete_name,institution_name,sport_name,status,is_verified,awarded_at,verified_at,metadata,updated_at
  ) values (
    ev.game_id,ev.sport_id,ev.id,ath.id,inst,lower(v.award_type),
    case when lower(v.award_type)='motm' then 'Player of the Match' else initcap(replace(lower(v.award_type),'_',' ')) end,
    'match','match_player_awards',v.id::text,v.player_name,inst_name,sport_name,
    case when v.is_verified then 'active' else 'revoked' end,v.is_verified,coalesce(v.awarded_at,now()),case when v.is_verified then coalesce(v.updated_at,now()) end,
    jsonb_build_object('match_id',v.match_id,'tournament_player_id',v.tournament_player_id,'team_id',v.team_id,'legacy_profile_id',v.profile_id),now()
  ) on conflict (source_type,source_id,award_type) where source_id is not null do update set
    game_id=excluded.game_id,sport_id=excluded.sport_id,event_id=excluded.event_id,athlete_id=excluded.athlete_id,institution_id=excluded.institution_id,
    athlete_name=excluded.athlete_name,institution_name=excluded.institution_name,sport_name=excluded.sport_name,status=excluded.status,is_verified=excluded.is_verified,
    awarded_at=excluded.awarded_at,metadata=excluded.metadata,updated_at=now();
  return new;
end $$;
drop trigger if exists trg_sync_match_player_award_to_gatig_v71_10 on public.match_player_awards;
create trigger trg_sync_match_player_award_to_gatig_v71_10
after insert or update or delete on public.match_player_awards
for each row execute function private.sync_match_player_award_to_gatig_v71_10();

-- Backfill all existing GATIG match awards through the same canonical projection logic.
insert into public.game_individual_awards(
  game_id,sport_id,event_id,athlete_id,institution_id,award_type,award_label,award_scope,source_type,source_id,
  athlete_name,institution_name,sport_name,status,is_verified,awarded_at,verified_at,metadata
)
select ev.game_id,ev.sport_id,ev.id,ga.id,
       coalesce(ga.institution_id,ti.id,
         case when lower(trim(coalesce(a.team_name,'')))=lower(trim(coalesce(ev.home_name,''))) then ev.home_institution_id
              when lower(trim(coalesce(a.team_name,'')))=lower(trim(coalesce(ev.away_name,''))) then ev.away_institution_id end),
       lower(a.award_type),case when lower(a.award_type)='motm' then 'Player of the Match' else initcap(replace(lower(a.award_type),'_',' ')) end,
       'match','match_player_awards',a.id::text,a.player_name,
       coalesce(ga_inst.name,ti.name),gs.name,case when a.is_verified then 'active' else 'revoked' end,a.is_verified,
       coalesce(a.awarded_at,a.created_at),case when a.is_verified then coalesce(a.updated_at,a.created_at) end,
       jsonb_build_object('match_id',a.match_id,'tournament_player_id',a.tournament_player_id,'team_id',a.team_id,'legacy_profile_id',a.profile_id)
from public.match_player_awards a
join public.game_events ev on ev.source_match_id=a.match_id
join public.game_sports gs on gs.id=ev.sport_id
left join lateral (
  select x.* from public.game_athletes x where x.game_id=ev.game_id and lower(trim(x.full_name))=lower(trim(a.player_name))
    and x.institution_id in (ev.home_institution_id,ev.away_institution_id) order by x.created_at limit 1
) ga on true
left join public.game_institutions ga_inst on ga_inst.id=ga.institution_id
left join lateral (
  select i.* from public.game_institutions i where i.game_id=ev.game_id and (lower(trim(i.name))=lower(trim(coalesce(a.team_name,''))) or lower(trim(i.short_name))=lower(trim(coalesce(a.team_name,'')))) limit 1
) ti on true
on conflict (source_type,source_id,award_type) where source_id is not null do nothing;

-- Athlete career summary, one row per athlete per Games edition.
create or replace view public.gatig_athlete_career_summary_v1 with (security_invoker=true) as
select ga.id as athlete_id,ga.game_id,mg.edition,mg.slug as game_slug,ga.full_name,ga.photo_url,ga.gender,ga.profile_id,ga.sport_person_id,
       ga.institution_id,gi.name as institution_name,gi.short_name as institution_short_name,gi.logo_url as institution_logo_url,
       (select count(distinct e.sport_id)::int from public.game_athlete_sport_entries e where e.game_id=ga.game_id and e.athlete_id=ga.id and coalesce(e.status,'active') not in ('rejected','withdrawn')) as sports_entered,
       (select count(*)::int from public.game_medals m where m.game_id=ga.game_id and m.athlete_id=ga.id and m.verification_status='verified') as medals,
       (select count(*)::int from public.game_medals m where m.game_id=ga.game_id and m.athlete_id=ga.id and m.verification_status='verified' and lower(m.medal)='gold') as gold,
       (select count(*)::int from public.game_individual_awards a where a.game_id=ga.game_id and a.athlete_id=ga.id and a.status='active' and a.is_verified) as individual_awards,
       (select count(*)::int from public.sport_records r where r.record_scope='game' and r.scope_id=ga.game_id::text and r.status='active' and ((r.metadata->>'athlete_id')=ga.id::text or (ga.sport_person_id is not null and r.holder_person_id=ga.sport_person_id))) as games_records
from public.game_athletes ga
join public.multi_sport_games mg on mg.id=ga.game_id
left join public.game_institutions gi on gi.id=ga.institution_id;
grant select on public.gatig_athlete_career_summary_v1 to anon,authenticated;

-- Medal-table daily snapshots. Trigger updates today's snapshot whenever medals change.
create table if not exists public.game_medal_table_snapshots (
  id uuid primary key default gen_random_uuid(),
  game_id uuid not null references public.multi_sport_games(id) on delete cascade,
  snapshot_date date not null,
  institution_id uuid not null references public.game_institutions(id) on delete cascade,
  rank integer not null,
  gold integer not null default 0,
  silver integer not null default 0,
  bronze integer not null default 0,
  total integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(game_id,snapshot_date,institution_id)
);
alter table public.game_medal_table_snapshots enable row level security;
drop policy if exists game_medal_table_snapshots_public_read on public.game_medal_table_snapshots;
create policy game_medal_table_snapshots_public_read on public.game_medal_table_snapshots for select to anon,authenticated using(true);
grant select on public.game_medal_table_snapshots to anon,authenticated;

create or replace function public.snapshot_gatig_medal_table_v1(p_game_id uuid,p_snapshot_date date default current_date)
returns integer language plpgsql security definer set search_path='' as $$
declare v_count int:=0;
begin
  with totals as (
    select i.id institution_id,
      count(m.id) filter(where lower(m.medal)='gold' and m.verification_status='verified')::int gold,
      count(m.id) filter(where lower(m.medal)='silver' and m.verification_status='verified')::int silver,
      count(m.id) filter(where lower(m.medal)='bronze' and m.verification_status='verified')::int bronze,
      count(m.id) filter(where m.verification_status='verified')::int total
    from public.game_institutions i left join public.game_medals m on m.game_id=i.game_id and m.institution_id=i.id
    where i.game_id=p_game_id and coalesce(i.status,'active')<>'rejected' group by i.id
  ), ranked as (
    select *,row_number() over(order by gold desc,silver desc,bronze desc,total desc,institution_id)::int rank from totals
  )
  insert into public.game_medal_table_snapshots(game_id,snapshot_date,institution_id,rank,gold,silver,bronze,total)
  select p_game_id,p_snapshot_date,institution_id,rank,gold,silver,bronze,total from ranked
  on conflict(game_id,snapshot_date,institution_id) do update set rank=excluded.rank,gold=excluded.gold,silver=excluded.silver,bronze=excluded.bronze,total=excluded.total,updated_at=now();
  get diagnostics v_count=row_count;
  return v_count;
end $$;
grant execute on function public.snapshot_gatig_medal_table_v1(uuid,date) to authenticated;

create or replace function private.refresh_game_medal_snapshot_v71_10()
returns trigger language plpgsql security definer set search_path='' as $$
declare v_game uuid;
begin
  v_game:=coalesce(new.game_id,old.game_id);
  perform public.snapshot_gatig_medal_table_v1(v_game,current_date);
  return coalesce(new,old);
end $$;
drop trigger if exists trg_refresh_game_medal_snapshot_v71_10 on public.game_medals;
create trigger trg_refresh_game_medal_snapshot_v71_10 after insert or update or delete on public.game_medals
for each row execute function private.refresh_game_medal_snapshot_v71_10();

-- Athletics Games-record automation.
create or replace function private.sync_athletics_games_record_v71_10()
returns trigger language plpgsql security definer set search_path='' as $$
declare d public.game_athletics_disciplines%rowtype; e public.game_athletics_entries%rowtype; gs public.game_sports%rowtype; ga public.game_athletes%rowtype; best numeric; is_record boolean:=false;
begin
  if new.performance is null or new.status_code in ('DNS','DNF','DQ','NM') or new.verified_at is null then return new; end if;
  select * into d from public.game_athletics_disciplines where id=new.discipline_id;
  select * into e from public.game_athletics_entries where id=new.entry_id;
  select * into gs from public.game_sports where id=new.sport_id;
  if d.lower_is_better then
    select min(p.performance) into best from public.game_athletics_performances p where p.game_id=new.game_id and p.discipline_id=new.discipline_id and p.id<>new.id and p.verified_at is not null and p.performance is not null and coalesce(p.status_code,'OK') not in ('DNS','DNF','DQ','NM');
    is_record:=best is null or new.performance<best;
  else
    select max(p.performance) into best from public.game_athletics_performances p where p.game_id=new.game_id and p.discipline_id=new.discipline_id and p.id<>new.id and p.verified_at is not null and p.performance is not null and coalesce(p.status_code,'OK') not in ('DNS','DNF','DQ','NM');
    is_record:=best is null or new.performance>best;
  end if;
  new.is_games_record:=is_record;
  if is_record then
    if e.athlete_id is not null then select * into ga from public.game_athletes where id=e.athlete_id; end if;
    insert into public.sport_records(platform_sport_id,record_scope,scope_id,record_key,title,category,holder_person_id,value_numeric,value_text,unit,better_direction,set_at,source_achievement_id,status,metadata,updated_at)
    values(gs.platform_sport_id,'game',new.game_id::text,'athletics:'||new.discipline_id::text,d.name,d.gender,ga.sport_person_id,new.performance,new.performance::text,d.measurement_unit,case when d.lower_is_better then 'lower' else 'higher' end,current_date,new.id,'active',jsonb_build_object('athlete_id',e.athlete_id,'institution_id',e.institution_id,'entry_id',e.id,'discipline_id',d.id,'game_id',new.game_id,'source','game_athletics_performances'),now())
    on conflict(platform_sport_id,record_scope,scope_id,record_key,category) do update set holder_person_id=excluded.holder_person_id,value_numeric=excluded.value_numeric,value_text=excluded.value_text,unit=excluded.unit,better_direction=excluded.better_direction,set_at=excluded.set_at,source_achievement_id=excluded.source_achievement_id,status='active',metadata=excluded.metadata,updated_at=now();
  end if;
  return new;
end $$;
drop trigger if exists trg_sync_athletics_games_record_v71_10 on public.game_athletics_performances;
create trigger trg_sync_athletics_games_record_v71_10
before insert or update of performance,status_code,verified_at on public.game_athletics_performances
for each row execute function private.sync_athletics_games_record_v71_10();

-- Newsroom and Media Centre entity links.
alter table public.blog_posts add column if not exists gatig_athlete_id uuid references public.game_athletes(id) on delete set null;
alter table public.blog_posts add column if not exists gatig_institution_id uuid references public.game_institutions(id) on delete set null;
alter table public.blog_posts add column if not exists gatig_sport_id uuid references public.game_sports(id) on delete set null;
alter table public.blog_posts add column if not exists gatig_event_id uuid references public.game_events(id) on delete set null;
create index if not exists idx_blog_posts_gatig_athlete on public.blog_posts(gatig_athlete_id);
create index if not exists idx_blog_posts_gatig_institution on public.blog_posts(gatig_institution_id);
create index if not exists idx_blog_posts_gatig_sport on public.blog_posts(gatig_sport_id);
create index if not exists idx_blog_posts_gatig_event on public.blog_posts(gatig_event_id);

alter table public.media_assets add column if not exists game_id uuid references public.multi_sport_games(id) on delete set null;
alter table public.media_assets add column if not exists gatig_athlete_id uuid references public.game_athletes(id) on delete set null;
alter table public.media_assets add column if not exists gatig_institution_id uuid references public.game_institutions(id) on delete set null;
alter table public.media_assets add column if not exists gatig_sport_id uuid references public.game_sports(id) on delete set null;
alter table public.media_assets add column if not exists gatig_event_id uuid references public.game_events(id) on delete set null;
create index if not exists idx_media_assets_game on public.media_assets(game_id,captured_at desc);
create index if not exists idx_media_assets_gatig_athlete on public.media_assets(gatig_athlete_id);
create index if not exists idx_media_assets_gatig_institution on public.media_assets(gatig_institution_id);
create index if not exists idx_media_assets_gatig_sport on public.media_assets(gatig_sport_id);
create index if not exists idx_media_assets_gatig_event on public.media_assets(gatig_event_id);

-- Current snapshot backfill for every public GATIG edition.
do $$ declare r record; begin
  for r in select id from public.multi_sport_games where lower(coalesce(short_name,name,'')) like '%gatig%' or slug like 'gatig-%' loop
    perform public.snapshot_gatig_medal_table_v1(r.id,current_date);
  end loop;
end $$;
