-- Sport engine readiness truth and result validation v13.
-- Keeps profile availability separate from operational and production verification.

update public.sport_engines e
set lifecycle_status = case
  when p.slug = 'football' then 'production_verified'
  when p.slug in ('athletics','taekwondo') then 'operator_partial'
  when p.slug in ('basketball','volleyball','badminton','tennis','table-tennis','chess','ayo') then 'operator_partial'
  when p.slug = 'other' then 'adapter_ready'
  else 'profile_ready'
end,
updated_at = now()
from public.platform_sports p
where p.id = e.platform_sport_id;

-- Repair legacy contexts created after the original registry hydration.
update public.competitions c set platform_sport_id=p.id
from public.platform_sports p
where c.platform_sport_id is null and lower(trim(c.sport)) in (lower(p.name),lower(p.legacy_name),lower(p.slug));

update public.tournaments t set platform_sport_id=p.id
from public.platform_sports p
where t.platform_sport_id is null and lower(trim(t.sport)) in (lower(p.name),lower(p.legacy_name),lower(p.slug));

insert into public.sport_engine_bindings(platform_sport_id,engine_id,rule_profile_id,context_type,context_id,competition_id,status)
select c.platform_sport_id,e.id,r.id,'competition',c.id,c.id,'active'
from public.competitions c join public.sport_engines e on e.platform_sport_id=c.platform_sport_id
join lateral (select id from public.sport_rule_profiles where platform_sport_id=c.platform_sport_id and status='active' order by (slug='platform-default') desc,created_at desc limit 1) r on true
where c.platform_sport_id is not null
on conflict(context_type,context_id) do update set platform_sport_id=excluded.platform_sport_id,engine_id=excluded.engine_id,rule_profile_id=excluded.rule_profile_id,competition_id=excluded.competition_id,status='active',updated_at=now();

insert into public.sport_engine_bindings(platform_sport_id,engine_id,rule_profile_id,context_type,context_id,competition_id,tournament_id,status)
select t.platform_sport_id,e.id,r.id,'tournament',t.id,t.competition_id,t.id,'active'
from public.tournaments t join public.sport_engines e on e.platform_sport_id=t.platform_sport_id
join lateral (select id from public.sport_rule_profiles where platform_sport_id=t.platform_sport_id and status='active' order by (slug='platform-default') desc,created_at desc limit 1) r on true
where t.platform_sport_id is not null
on conflict(context_type,context_id) do update set platform_sport_id=excluded.platform_sport_id,engine_id=excluded.engine_id,rule_profile_id=excluded.rule_profile_id,competition_id=excluded.competition_id,tournament_id=excluded.tournament_id,status='active',updated_at=now();

update public.competitions c set sport_engine_binding_id=b.id
from public.sport_engine_bindings b where b.context_type='competition' and b.context_id=c.id;
update public.tournaments t set sport_engine_binding_id=b.id
from public.sport_engine_bindings b where b.context_type='tournament' and b.context_id=t.id;

create or replace function private.validate_sport_engine_unit(
  p_sport_slug text,
  p_unit_number integer,
  p_best_of integer,
  p_home_score numeric,
  p_away_score numeric
) returns void
language plpgsql
set search_path=public,private as $$
declare hi numeric:=greatest(p_home_score,p_away_score); lo numeric:=least(p_home_score,p_away_score); target integer;
begin
  if p_home_score is null or p_away_score is null or p_home_score < 0 or p_away_score < 0 then
    raise exception 'Scores must be zero or greater';
  end if;
  if p_home_score = p_away_score then raise exception 'A completed unit requires a winner'; end if;

  if p_sport_slug in ('volleyball','beach-volleyball') then
    target:=case when p_unit_number=coalesce(p_best_of,5) then 15 when p_sport_slug='beach-volleyball' then 21 else 25 end;
    if hi < target or hi-lo < 2 then raise exception 'Invalid % set score: target is %, win by 2',p_sport_slug,target; end if;
  elsif p_sport_slug='badminton' then
    if hi > 30 or hi < 21 or (hi < 30 and hi-lo < 2) or (hi=30 and lo>29) then
      raise exception 'Invalid badminton game score: play to 21, win by 2, capped at 30';
    end if;
  elsif p_sport_slug='table-tennis' then
    if hi < 11 or hi-lo < 2 then raise exception 'Invalid table tennis game score: play to 11 and win by 2'; end if;
  elsif p_sport_slug='tennis' then
    if not ((hi=6 and lo between 0 and 4) or (hi=7 and lo in (5,6))) then
      raise exception 'Invalid standard tennis set score. Use 6-x, 7-5 or 7-6; record retirement separately';
    end if;
  end if;
end $$;

create or replace function public.record_sport_engine_unit(p_event_id uuid,p_unit_number integer,p_home_score numeric,p_away_score numeric,p_unit_type text default 'set',p_detail jsonb default '{}'::jsonb)
returns jsonb
language plpgsql security definer set search_path=public,private as $$
declare e public.sport_engine_events%rowtype; b public.sport_engine_bindings%rowtype; r public.sport_rule_profiles%rowtype; hw integer; aw integer; need integer; w text; adapter jsonb; sport_slug text;
begin
 select * into e from public.sport_engine_events where id=p_event_id for update; if not found then raise exception 'Sport event not found'; end if;
 if not private.can_manage_sport_binding(e.binding_id) then raise exception 'Sport engine management access required'; end if;
 if p_unit_number<1 then raise exception 'Unit number must be positive'; end if;
 select * into b from public.sport_engine_bindings where id=e.binding_id;
 select * into r from public.sport_rule_profiles where id=e.rule_profile_id;
 select slug into sport_slug from public.platform_sports where id=e.platform_sport_id;
 perform private.validate_sport_engine_unit(sport_slug,p_unit_number,coalesce(e.best_of,r.best_of_default,1),p_home_score,p_away_score);
 w:=case when p_home_score>p_away_score then e.home_participant_id else e.away_participant_id end;
 insert into public.sport_engine_event_units(binding_id,event_id,unit_number,unit_type,home_score,away_score,winner_participant_id,detail)
 values(e.binding_id,e.id,p_unit_number,coalesce(nullif(p_unit_type,''),'set'),p_home_score,p_away_score,w,coalesce(p_detail,'{}'::jsonb))
 on conflict(event_id,unit_number,unit_type) do update set home_score=excluded.home_score,away_score=excluded.away_score,winner_participant_id=excluded.winner_participant_id,detail=excluded.detail,updated_at=now();
 select count(*) filter(where home_score>away_score),count(*) filter(where away_score>home_score) into hw,aw from public.sport_engine_event_units where event_id=e.id and unit_type=coalesce(nullif(p_unit_type,''),'set');
 need:=greatest(1,ceil(coalesce(e.best_of,r.best_of_default,1)::numeric/2)::integer);
 if hw>need or aw>need then raise exception 'Result contains more winning units than the match requires'; end if;
 update public.sport_engine_events set home_score=hw,away_score=aw,winner_participant_id=case when hw=need then home_participant_id when aw=need then away_participant_id else null end,status=case when hw=need or aw=need then 'completed' else status end,updated_at=now() where id=e.id;
 if e.mirror_game_event_id is not null then select public.record_game_event_unit(e.mirror_game_event_id,p_unit_number,p_home_score,p_away_score,p_unit_type,p_detail) into adapter; end if;
 return jsonb_build_object('success',true,'home_units',hw,'away_units',aw,'needed',need,'complete',(hw=need or aw=need),'adapter',adapter);
end $$;
grant execute on function public.record_sport_engine_unit(uuid,integer,numeric,numeric,text,jsonb) to authenticated;

create or replace function public.stage_sport_engine_score(p_event_id uuid,p_home_score numeric,p_away_score numeric,p_result_method text default 'official')
returns jsonb
language plpgsql security definer set search_path=public,private as $$
declare e public.sport_engine_events%rowtype; w text; sport_slug text; draw_allowed boolean; knockout boolean;
begin
 select * into e from public.sport_engine_events where id=p_event_id for update; if not found then raise exception 'Sport event not found'; end if;
 if not private.can_manage_sport_binding(e.binding_id) then raise exception 'Sport engine management access required'; end if;
 if p_home_score is null or p_away_score is null or p_home_score<0 or p_away_score<0 then raise exception 'Scores must be zero or greater'; end if;
 select slug into sport_slug from public.platform_sports where id=e.platform_sport_id;
 knockout:=(e.next_event_id is not null or lower(coalesce(e.stage,'')) ~ '(knockout|round of|quarter|semi|final|playoff)');
 draw_allowed:=sport_slug in ('football','futsal','handball','hockey','rugby','ea-sports-fc','chess','scrabble','ayo','other') and not knockout;
 if p_home_score=p_away_score and not draw_allowed then
   raise exception 'A tied score cannot complete this % event. Record the sport-specific overtime, shoot-out, tie-break or decision first',sport_slug;
 end if;
 w:=case when p_home_score>p_away_score then e.home_participant_id when p_away_score>p_home_score then e.away_participant_id else null end;
 update public.sport_engine_events set home_score=p_home_score,away_score=p_away_score,winner_participant_id=w,result_method=p_result_method,status='completed',updated_at=now() where id=e.id;
 if e.mirror_game_event_id is not null then update public.game_events set home_score=p_home_score,away_score=p_away_score,winner_institution_id=nullif(w,'')::uuid,result_method=p_result_method,status='completed',progression_status='ready',updated_at=now() where id=e.mirror_game_event_id; end if;
 return jsonb_build_object('success',true,'winner_participant_id',w,'draw',w is null);
end $$;
grant execute on function public.stage_sport_engine_score(uuid,numeric,numeric,text) to authenticated;

create or replace function public.upsert_sport_engine_chess_board(p_event_id uuid,p_board integer,p_home_score numeric,p_away_score numeric,p_result_code text default null)
returns jsonb
language plpgsql security definer set search_path=public,private as $$
declare e public.sport_engine_events%rowtype; hs numeric; aw numeric; w text;
begin
 select * into e from public.sport_engine_events where id=p_event_id for update; if not found then raise exception 'Sport event not found'; end if;
 if not private.can_manage_sport_binding(e.binding_id) then raise exception 'Sport engine management access required'; end if;
 if p_board<1 then raise exception 'Board number must be positive'; end if;
 if p_home_score is null or p_away_score is null or p_home_score not in (0,0.5,1) or p_away_score not in (0,0.5,1) or p_home_score+p_away_score<>1 then
   raise exception 'Chess board result must be 1-0, 0.5-0.5 or 0-1';
 end if;
 insert into public.sport_engine_chess_boards(binding_id,event_id,board_number,home_score,away_score,result_code)
 values(e.binding_id,e.id,p_board,p_home_score,p_away_score,coalesce(p_result_code,case when p_home_score=1 then '1-0' when p_away_score=1 then '0-1' else '0.5-0.5' end))
 on conflict(event_id,board_number) do update set home_score=excluded.home_score,away_score=excluded.away_score,result_code=excluded.result_code,updated_at=now();
 select coalesce(sum(home_score),0),coalesce(sum(away_score),0) into hs,aw from public.sport_engine_chess_boards where event_id=e.id;
 w:=case when hs>aw then e.home_participant_id when aw>hs then e.away_participant_id else null end;
 update public.sport_engine_events set home_score=hs,away_score=aw,winner_participant_id=w,score_detail=jsonb_build_object('home_points',hs,'away_points',aw),updated_at=now() where id=e.id;
 if e.mirror_game_event_id is not null then perform public.upsert_chess_board_result(e.mirror_game_event_id,p_board,p_home_score,p_away_score,null,null,coalesce(p_result_code,case when p_home_score=1 then '1-0' when p_away_score=1 then '0-1' else '0.5-0.5' end)); end if;
 return jsonb_build_object('success',true,'home_score',hs,'away_score',aw,'winner_participant_id',w);
end $$;
grant execute on function public.upsert_sport_engine_chess_board(uuid,integer,numeric,numeric,text) to authenticated;

create or replace function public.assert_sport_engine_binding_ready(p_context_type text,p_context_id text)
returns jsonb language plpgsql security definer set search_path=public,private as $$
declare b public.sport_engine_bindings%rowtype; e public.sport_engines%rowtype; r public.sport_rule_profiles%rowtype;
begin
 select * into b from public.sport_engine_bindings where context_type=p_context_type and context_id=p_context_id and status='active' limit 1;
 if not found then raise exception 'A valid sport engine binding is required before activation'; end if;
 select * into e from public.sport_engines where id=b.engine_id;
 select * into r from public.sport_rule_profiles where id=b.rule_profile_id and status='active';
 if not found then raise exception 'An active sport rule profile is required before activation'; end if;
 if e.lifecycle_status not in ('operator_partial','staging_verified','production_verified') then
   raise exception 'This sport has a rules profile but its match operator has not passed staging verification';
 end if;
 return jsonb_build_object('ready',true,'binding_id',b.id,'engine_status',e.lifecycle_status,'rule_profile_id',r.id);
end $$;
grant execute on function public.assert_sport_engine_binding_ready(text,text) to authenticated;

create or replace function private.guard_sport_context_activation()
returns trigger language plpgsql security definer set search_path=public,private as $$
declare context_type text:=TG_ARGV[0]; target_status text:=lower(coalesce(new.status,''));
begin
  if target_status in ('active','open','live','in progress','in_progress')
     and (tg_op='INSERT' or lower(coalesce(old.status,'')) is distinct from target_status) then
    perform public.assert_sport_engine_binding_ready(context_type,new.id::text);
  end if;
  return new;
end $$;

drop trigger if exists competitions_sport_engine_activation_guard on public.competitions;
create trigger competitions_sport_engine_activation_guard
before insert or update on public.competitions
for each row execute function private.guard_sport_context_activation('competition');

drop trigger if exists tournaments_sport_engine_activation_guard on public.tournaments;
create trigger tournaments_sport_engine_activation_guard
before insert or update on public.tournaments
for each row execute function private.guard_sport_context_activation('tournament');

comment on function public.assert_sport_engine_binding_ready is 'Activation gate. Call before moving a competition, tournament or Games sport into an operational live state.';

