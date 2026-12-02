-- MOTM Public Records V12
-- Match rows are the source of truth. This ledger exposes verified Man of the Match awards publicly
-- and keeps tournament/profile counters synchronized without frontend increments.

create table if not exists public.match_player_awards (
  id uuid primary key default gen_random_uuid(),
  match_id text not null references public.matches(id) on delete cascade,
  tournament_id text,
  competition_id text,
  season_id text,
  award_type text not null default 'motm',
  tournament_player_id text,
  profile_id text,
  person_id uuid references public.sport_people(id) on delete set null,
  player_name text not null,
  team_id text,
  team_name text,
  source text not null default 'match',
  is_verified boolean not null default true,
  awarded_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(match_id, award_type)
);
create index if not exists idx_match_player_awards_tournament on public.match_player_awards(tournament_id, award_type);
create index if not exists idx_match_player_awards_player on public.match_player_awards(tournament_player_id, award_type);
create index if not exists idx_match_player_awards_profile on public.match_player_awards(profile_id, award_type);
create index if not exists idx_match_player_awards_person on public.match_player_awards(person_id, award_type);
alter table public.match_player_awards enable row level security;
drop policy if exists match_player_awards_public_read on public.match_player_awards;
create policy match_player_awards_public_read on public.match_player_awards for select to public using (true);
grant select on public.match_player_awards to anon, authenticated;

create or replace function private.resolve_motm_person(p_tournament_player_id text, p_profile_id text)
returns uuid language sql stable security definer set search_path=public,private as $$
  select coalesce(
    (select sil.person_id from public.sport_identity_links sil where sil.source_table='tournament_players' and sil.source_id=p_tournament_player_id and sil.person_id is not null and sil.link_status='active' order by sil.confidence desc nulls last limit 1),
    (select sil.person_id from public.sport_identity_links sil where sil.source_table='player_profiles' and sil.source_id=p_profile_id and sil.person_id is not null and sil.link_status='active' order by sil.confidence desc nulls last limit 1)
  );
$$;

create or replace function private.recount_motm_for_player(p_tournament_player_id text, p_profile_id text)
returns void language plpgsql security definer set search_path=public,private as $$
declare v_tp_count integer := 0; v_profile_count integer := 0;
begin
  if nullif(p_tournament_player_id,'') is not null then
    select count(*)::int into v_tp_count from public.match_player_awards where award_type='motm' and tournament_player_id=p_tournament_player_id and is_verified;
    update public.tournament_players set motm_awards=v_tp_count where id=p_tournament_player_id;
  end if;
  if nullif(p_profile_id,'') is not null then
    select count(*)::int into v_profile_count from public.match_player_awards where award_type='motm' and profile_id=p_profile_id and is_verified;
    update public.player_profiles set motm_awards=v_profile_count where id=p_profile_id;
  end if;
end; $$;

create or replace function private.sync_match_motm_award()
returns trigger language plpgsql security definer set search_path=public,private as $$
declare
  v_tp public.tournament_players%rowtype; v_team_name text; v_profile_id text; v_person_id uuid; v_old_tp text; v_old_profile text;
begin
  if tg_op='UPDATE' then select tournament_player_id, profile_id into v_old_tp, v_old_profile from public.match_player_awards where match_id=old.id and award_type='motm'; end if;
  if nullif(coalesce(new.man_of_match_name,''),'') is null then
    delete from public.match_player_awards where match_id=new.id and award_type='motm';
    perform private.recount_motm_for_player(v_old_tp,v_old_profile); return new;
  end if;
  if nullif(new.man_of_match_player_id,'') is not null then select * into v_tp from public.tournament_players where id=new.man_of_match_player_id; end if;
  v_profile_id := nullif(v_tp.profile_id,'');
  v_person_id := private.resolve_motm_person(nullif(new.man_of_match_player_id,''),v_profile_id);
  select name into v_team_name from public.teams where id=v_tp.team_id;
  insert into public.match_player_awards(match_id,tournament_id,competition_id,season_id,award_type,tournament_player_id,profile_id,person_id,player_name,team_id,team_name,source,is_verified,awarded_at,updated_at)
  values(new.id,new.tournament_id,new.competition_id,new.season_id,'motm',nullif(new.man_of_match_player_id,''),v_profile_id,v_person_id,new.man_of_match_name,nullif(v_tp.team_id,''),v_team_name,'match',lower(coalesce(new.status,'')) in ('completed','ended','finished','ft','full time'),coalesce(new.updated_at,new.created_at,now()),now())
  on conflict(match_id,award_type) do update set tournament_id=excluded.tournament_id,competition_id=excluded.competition_id,season_id=excluded.season_id,tournament_player_id=excluded.tournament_player_id,profile_id=excluded.profile_id,person_id=excluded.person_id,player_name=excluded.player_name,team_id=excluded.team_id,team_name=excluded.team_name,is_verified=excluded.is_verified,awarded_at=excluded.awarded_at,updated_at=now();
  perform private.recount_motm_for_player(nullif(new.man_of_match_player_id,''),v_profile_id);
  if v_old_tp is distinct from nullif(new.man_of_match_player_id,'') or v_old_profile is distinct from v_profile_id then perform private.recount_motm_for_player(v_old_tp,v_old_profile); end if;
  return new;
end; $$;

drop trigger if exists trg_sync_match_motm_award on public.matches;
create trigger trg_sync_match_motm_award after insert or update of man_of_match_name,man_of_match_player_id,status on public.matches for each row execute function private.sync_match_motm_award();

insert into public.match_player_awards(match_id,tournament_id,competition_id,season_id,award_type,tournament_player_id,profile_id,person_id,player_name,team_id,team_name,source,is_verified,awarded_at)
select m.id,m.tournament_id,m.competition_id,m.season_id,'motm',nullif(m.man_of_match_player_id,''),nullif(tp.profile_id,''),private.resolve_motm_person(nullif(m.man_of_match_player_id,''),nullif(tp.profile_id,'')),m.man_of_match_name,tp.team_id,t.name,'match',lower(coalesce(m.status,'')) in ('completed','ended','finished','ft','full time'),coalesce(m.updated_at,m.created_at,now())
from public.matches m left join public.tournament_players tp on tp.id=m.man_of_match_player_id left join public.teams t on t.id=tp.team_id
where nullif(m.man_of_match_name,'') is not null
on conflict(match_id,award_type) do update set tournament_player_id=excluded.tournament_player_id,profile_id=excluded.profile_id,person_id=excluded.person_id,player_name=excluded.player_name,team_id=excluded.team_id,team_name=excluded.team_name,is_verified=excluded.is_verified,updated_at=now();

update public.tournament_players tp set motm_awards=(select count(*)::int from public.match_player_awards a where a.award_type='motm' and a.is_verified and a.tournament_player_id=tp.id) where exists(select 1 from public.match_player_awards a where a.tournament_player_id=tp.id);
update public.player_profiles pp set motm_awards=(select count(*)::int from public.match_player_awards a where a.award_type='motm' and a.is_verified and a.profile_id=pp.id) where exists(select 1 from public.match_player_awards a where a.profile_id=pp.id);

create or replace view public.motm_leaderboard with (security_invoker=true) as
select a.tournament_id,a.competition_id,a.tournament_player_id,a.profile_id,a.person_id,a.player_name,max(a.team_id) team_id,max(a.team_name) team_name,count(*)::int motm_awards,max(a.awarded_at) last_awarded_at
from public.match_player_awards a where a.award_type='motm' and a.is_verified
group by a.tournament_id,a.competition_id,a.tournament_player_id,a.profile_id,a.person_id,a.player_name;
grant select on public.motm_leaderboard to anon, authenticated;

create or replace function public.get_motm_leaderboard(p_tournament_id text default null, p_competition_id text default null, p_limit integer default 100)
returns table(tournament_id text,competition_id text,tournament_player_id text,profile_id text,person_id uuid,player_name text,team_id text,team_name text,motm_awards integer,last_awarded_at timestamptz)
language sql stable security invoker set search_path=public as $$
 select m.tournament_id,m.competition_id,m.tournament_player_id,m.profile_id,m.person_id,m.player_name,m.team_id,m.team_name,m.motm_awards,m.last_awarded_at
 from public.motm_leaderboard m where (p_tournament_id is null or m.tournament_id=p_tournament_id) and (p_competition_id is null or m.competition_id=p_competition_id)
 order by m.motm_awards desc,m.last_awarded_at desc,m.player_name limit greatest(1,least(coalesce(p_limit,100),500));
$$;
grant execute on function public.get_motm_leaderboard(text,text,integer) to anon,authenticated;
