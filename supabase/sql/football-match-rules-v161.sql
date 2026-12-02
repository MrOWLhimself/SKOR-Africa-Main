set lock_timeout='5s';set statement_timeout='30s';
alter table public.matches add column if not exists actual_full_time_at timestamptz;
alter table public.matches add column if not exists football_rule_snapshot jsonb;
create table private.football_match_rules_v161(tournament_id text primary key references public.tournaments(id),max_substitutions int not null check(max_substitutions between 0 and 11),max_windows int not null check(max_windows between 0 and 10),max_named_substitutes int not null check(max_named_substitutes between 0 and 15),extra_time_substitutes int not null check(extra_time_substitutes between 0 and 1),strict_lineup boolean not null default true,updated_by uuid not null,updated_at timestamptz not null default now(),check(max_substitutions<=max_named_substitutes));
alter table private.football_match_rules_v161 enable row level security;
revoke all on private.football_match_rules_v161 from public,anon,authenticated;
create function private.football_rules_v161(p_tournament_id text,p_rules jsonb default null) returns jsonb language plpgsql security definer set search_path='' as $$
declare r private.football_match_rules_v161%rowtype;
begin
 if auth.uid() is null or not private.can_manage_tournament(p_tournament_id) then raise exception 'Tournament organizer permission required';end if;
 if p_rules is not null then
  insert into private.football_match_rules_v161(tournament_id,max_substitutions,max_windows,max_named_substitutes,extra_time_substitutes,strict_lineup,updated_by)
  values(p_tournament_id,(p_rules->>'max_substitutions')::int,(p_rules->>'max_windows')::int,(p_rules->>'max_named_substitutes')::int,(p_rules->>'extra_time_substitutes')::int,coalesce((p_rules->>'strict_lineup')::boolean,true),auth.uid())
  on conflict(tournament_id) do update set max_substitutions=excluded.max_substitutions,max_windows=excluded.max_windows,max_named_substitutes=excluded.max_named_substitutes,extra_time_substitutes=excluded.extra_time_substitutes,strict_lineup=excluded.strict_lineup,updated_by=auth.uid(),updated_at=now();
 end if;
 select * into r from private.football_match_rules_v161 where tournament_id=p_tournament_id;
 return case when found then to_jsonb(r)||jsonb_build_object('configured',true) else jsonb_build_object('configured',false) end;
end $$;
revoke all on function private.football_rules_v161(text,jsonb) from public,anon;grant execute on function private.football_rules_v161(text,jsonb) to authenticated;
create function public.football_match_rules(p_tournament_id text,p_rules jsonb default null) returns jsonb language sql security invoker set search_path='' as $$select private.football_rules_v161(p_tournament_id,p_rules);$$;
revoke all on function public.football_match_rules(text,jsonb) from public,anon;grant execute on function public.football_match_rules(text,jsonb) to authenticated;
create function private.football_kickoff_rules_v161() returns trigger language plpgsql security definer set search_path='' as $$
declare r jsonb; tid text; starters int; bench int; result jsonb; pl record;
begin
 if new.waug_event_id is not null or lower(coalesce(nullif(new.sport,''),'football'))<>'football' then return new;end if;
 if old.actual_kickoff_at is not null then new.football_rule_snapshot:=old.football_rule_snapshot;return new;end if;
 if new.actual_kickoff_at is not null then
  select to_jsonb(x) into r from private.football_match_rules_v161 x where tournament_id=new.tournament_id;
  new.football_rule_snapshot:=r;
  if coalesce((r->>'strict_lineup')::boolean,false) then
   foreach tid in array array[new.home_team_id,new.away_team_id] loop
    select count(*) filter(where is_starting),count(*) filter(where not coalesce(is_starting,false)) into starters,bench from public.match_lineup_players where match_id=new.id and team_id=tid;
    if starters not between 7 and 11 then raise exception 'Each team needs 7 to 11 starters under the approved 11-a-side rules';end if;
    if bench>(r->>'max_named_substitutes')::int then raise exception 'Named substitute limit exceeded';end if;
    if not exists(select 1 from public.match_lineup_players where match_id=new.id and team_id=tid and is_starting and (is_goalkeeper or lower(position) in('gk','goalkeeper'))) then raise exception 'Identify one starting goalkeeper for each team';end if;
    if (select count(*) from public.match_lineup_players where match_id=new.id and team_id=tid and is_starting and (is_goalkeeper or lower(position) in('gk','goalkeeper')))<>1 then raise exception 'Each team must identify exactly one starting goalkeeper';end if;
    if exists(select 1 from public.match_lineup_players where match_id=new.id and team_id=tid and nullif(jersey_number::text,'') is not null group by jersey_number having count(*)>1) then raise exception 'Duplicate shirt numbers in match lineup';end if;
    if exists(select 1 from public.match_lineup_players where match_id=new.id and team_id=tid and coalesce(tournament_player_id,player_id) is not null group by coalesce(tournament_player_id,player_id) having count(*)>1) then raise exception 'Duplicate player in match lineup';end if;
    for pl in select tp.profile_id from public.match_lineup_players lp join public.tournament_players tp on tp.id=lp.tournament_player_id where lp.match_id=new.id and lp.team_id=tid loop
     if pl.profile_id is not null and new.season_id is not null then result:=public.season_player_eligibility_check(new.season_id,tid,pl.profile_id,new.id);if not coalesce((result->>'eligible')::boolean,false) then raise exception 'Ineligible lineup player: %',result->>'reason';end if;end if;
    end loop;
   end loop;
  end if;
 elsif new.football_rule_snapshot is distinct from old.football_rule_snapshot then new.football_rule_snapshot:=old.football_rule_snapshot;
 end if;
 return new;
end $$;
revoke all on function private.football_kickoff_rules_v161() from public,anon,authenticated;
create trigger football_kickoff_rules_v161 before update on public.matches for each row execute function private.football_kickoff_rules_v161();
create function private.football_event_rules_v161() returns trigger language plpgsql security definer set search_path='' as $$
declare m public.matches%rowtype; onid text; offid text; onp public.match_lineup_players%rowtype; offp public.match_lineup_players%rowtype; total int; windows int; allowed int; wid text; prior int; shootout boolean;
begin
 select * into m from public.matches where id=new.match_id for update;
 if not found or m.waug_event_id is not null or lower(coalesce(nullif(m.sport,''),'football'))<>'football' then return new;end if;
 if not private.event_is_verified(new.status) then return new;end if;
 if new.player_id is not null and exists(select 1 from public.tournament_players where id=new.player_id and (tournament_id is distinct from m.tournament_id or team_id is distinct from new.team_id)) then raise exception 'Player does not belong to this team and tournament';end if;
 shootout:=upper(coalesce(new.period,'')) in ('PENALTY_SHOOTOUT','PENALTIES');
 if lower(new.event_type)='yellow_card' and new.player_id is not null then
  select count(*) into prior from public.match_events where match_id=new.match_id and player_id=new.player_id and private.event_is_verified(status) and lower(event_type)='yellow_card' and (upper(coalesce(period,'')) in ('PENALTY_SHOOTOUT','PENALTIES'))=shootout;
  if prior>=1 then new.event_type:='second_yellow_red';end if;
 end if;
 if new.player_id is not null and lower(new.event_type) in ('goal','penalty_goal','assist','sub_on','goalkeeper_save') and exists(select 1 from public.match_events where match_id=new.match_id and player_id=new.player_id and private.event_is_verified(status) and event_type in('red_card','second_yellow_red','second_yellow')) then raise exception 'Sent-off player cannot take part in play';end if;
 if lower(new.event_type)='substitution' then
  onid:=coalesce(nullif(new.metadata->>'player_on_id',''),new.player_id);offid:=coalesce(nullif(new.metadata->>'player_off_id',''),new.related_player_id);
  if onid is null or offid is null or onid=offid then raise exception 'Select different incoming and outgoing players';end if;
  select * into onp from public.match_lineup_players where match_id=m.id and team_id=new.team_id and onid in(tournament_player_id,player_id,id) limit 1;
  select * into offp from public.match_lineup_players where match_id=m.id and team_id=new.team_id and offid in(tournament_player_id,player_id,id) limit 1;
  if onp.id is null or offp.id is null then raise exception 'Both substitution players must be in the match lineup';end if;
  if (onp.is_starting or onp.subbed_in_minute is not null) and onp.subbed_out_minute is null then raise exception 'Incoming player is already on the field';end if;
  if onp.subbed_out_minute is not null then raise exception 'Return substitutions require a separate approved protocol';end if;
  if not (offp.is_starting or offp.subbed_in_minute is not null) or offp.subbed_out_minute is not null then raise exception 'Outgoing player is not on the field';end if;
  if exists(select 1 from public.match_events where match_id=m.id and player_id in(onid,offid) and private.event_is_verified(status) and event_type in('red_card','second_yellow_red','second_yellow')) then raise exception 'Sent-off player cannot be substituted';end if;
  new.metadata:=coalesce(new.metadata,'{}')||jsonb_build_object('player_on_id',onid,'player_off_id',offid);
  new.player_id:=onid;new.related_player_id:=offid;new.player_name:=onp.display_name;new.related_player_name:=offp.display_name;
  if m.football_rule_snapshot is not null then
   allowed:=(m.football_rule_snapshot->>'max_substitutions')::int+case when upper(coalesce(m.match_period,'')) like 'EXTRA_TIME%' then coalesce((m.football_rule_snapshot->>'extra_time_substitutes')::int,0) else 0 end;
   select count(*) into total from public.match_events where match_id=m.id and team_id=new.team_id and event_type in('substitution','sub_on') and private.event_is_verified(status);
   if total>=allowed then raise exception 'Approved substitution limit reached';end if;
   if (m.football_rule_snapshot->>'max_windows')::int>0 and upper(coalesce(new.period,'')) not in('HALF_TIME','EXTRA_TIME_BREAK') then
    wid:=nullif(new.metadata->>'substitution_window_id','');if wid is null then raise exception 'Choose a substitution opportunity, or record the changes together';end if;
    select count(distinct metadata->>'substitution_window_id') into windows from public.match_events where match_id=m.id and team_id=new.team_id and event_type='substitution' and private.event_is_verified(status) and upper(coalesce(period,'')) not in('HALF_TIME','EXTRA_TIME_BREAK');
    if not exists(select 1 from public.match_events where match_id=m.id and team_id=new.team_id and metadata->>'substitution_window_id'=wid) and windows>=((m.football_rule_snapshot->>'max_windows')::int+case when upper(coalesce(m.match_period,'')) like 'EXTRA_TIME%' and coalesce((m.football_rule_snapshot->>'extra_time_substitutes')::int,0)>0 then 1 else 0 end) then raise exception 'Approved substitution opportunities exhausted';end if;
   end if;
  end if;
 elsif lower(new.event_type) in('sub_on','sub_off') and m.football_rule_snapshot is not null then raise exception 'Record the incoming and outgoing player together as one substitution';
 end if;
 return new;
end $$;
revoke all on function private.football_event_rules_v161() from public,anon,authenticated;
create trigger b_football_event_rules_v161 before insert on public.match_events for each row execute function private.football_event_rules_v161();
create function private.football_substitution_apply_v161() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.event_type in('red_card','second_yellow_red','second_yellow') and private.event_is_verified(new.status) then
 update public.match_player_participation set state='SENT_OFF',sent_off_minute=new.minute,exited_minute=new.minute,exited_second=new.event_second,updated_at=now() where match_id=new.match_id and player_id=new.player_id;
 end if;
 if new.event_type<>'substitution' or not private.event_is_verified(new.status) or new.metadata->>'player_on_id' is null then return new;end if;
 update public.match_lineup_players set subbed_out_minute=new.minute where match_id=new.match_id and team_id=new.team_id and new.metadata->>'player_off_id' in(tournament_player_id,player_id,id);
 update public.match_lineup_players set subbed_in_minute=new.minute where match_id=new.match_id and team_id=new.team_id and new.metadata->>'player_on_id' in(tournament_player_id,player_id,id);
 update public.match_player_participation set state='SUBSTITUTED_OFF',exited_minute=new.minute,exited_second=new.event_second,updated_at=now() where match_id=new.match_id and team_id=new.team_id and new.metadata->>'player_off_id' in(tournament_player_id,player_id,lineup_player_id);
 update public.match_player_participation set state='ACTIVE',appearance_confirmed=true,entered_minute=new.minute,entered_second=new.event_second,updated_at=now() where match_id=new.match_id and team_id=new.team_id and new.metadata->>'player_on_id' in(tournament_player_id,player_id,lineup_player_id);
 return new;
end $$;
revoke all on function private.football_substitution_apply_v161() from public,anon,authenticated;
create trigger a_football_substitution_apply_v161 after insert on public.match_events for each row execute function private.football_substitution_apply_v161();
notify pgrst,'reload schema';
