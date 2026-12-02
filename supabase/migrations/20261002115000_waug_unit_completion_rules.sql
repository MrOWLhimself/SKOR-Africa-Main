create or replace function private.waug_team_units_guard() returns trigger language plpgsql security definer set search_path='' as $$
declare units jsonb; u jsonb; s public.game_sports%rowtype; hs numeric; aws numeric; number integer; winners_home integer:=0; winners_away integer:=0; sum_home numeric:=0; sum_away numeric:=0; target integer; final boolean; begin
 if not private.is_waug_game(new.game_id) or new.event_type not in ('team','fixture') then return new; end if;
 select * into s from public.game_sports where id=new.sport_id;
 units:=coalesce(new.score_detail->'units','[]'::jsonb);
 if jsonb_typeof(units)<>'array' or jsonb_array_length(units)>30 then raise exception 'Sets / periods must contain at most 30 score rows'; end if;
 final:=new.verification_status='official' and new.published_at is not null;
 if s.scoring_mode='sets' and final and jsonb_array_length(units)=0 then raise exception 'Enter the individual set scores before publishing this result'; end if;
 for u in select value from jsonb_array_elements(units) order by (value->>'unit_number')::integer loop
  if jsonb_typeof(u)<>'object' or exists(select 1 from jsonb_object_keys(u) k where k not in ('unit_type','unit_number','home_score','away_score','status')) then raise exception 'Unsupported set / period fields'; end if;
  if coalesce(u->>'unit_type','set') not in ('set','period','quarter','half','overtime') then raise exception 'Invalid score unit type'; end if;
  hs:=nullif(u->>'home_score','')::numeric;aws:=nullif(u->>'away_score','')::numeric;number:=nullif(u->>'unit_number','')::integer;
  if hs is null or aws is null or hs<0 or aws<0 or hs<>trunc(hs) or aws<>trunc(aws) or number is null or number<1 then raise exception 'Each score row needs its number and non-negative whole scores'; end if;
  sum_home:=sum_home+hs;sum_away:=sum_away+aws;
  if hs>aws then winners_home:=winners_home+1;elsif aws>hs then winners_away:=winners_away+1;end if;
  if final and s.scoring_mode='sets' then
   target:=coalesce(case when number=s.best_of_default then (s.rules->>'deciding_set_target')::integer end,(s.rules->>'set_target')::integer,(s.rules->>'game_target')::integer);
   if number<jsonb_array_length(units) and greatest(winners_home,winners_away)>=s.best_of_default/2+1 then raise exception 'Score rows continue after the match was won'; end if;
   if target is not null and (greatest(hs,aws)<target or ((s.rules->>'cap') is not null and greatest(hs,aws)>(s.rules->>'cap')::integer) or (abs(hs-aws)<coalesce((s.rules->>'win_by')::integer,2) and not ((s.rules->>'cap') is not null and greatest(hs,aws)=(s.rules->>'cap')::integer and hs<>aws)) or (greatest(hs,aws)>target and abs(hs-aws)<>coalesce((s.rules->>'win_by')::integer,2) and not ((s.rules->>'cap') is not null and greatest(hs,aws)=(s.rules->>'cap')::integer))) then raise exception 'Set score does not meet the configured target and winning margin'; end if;
  end if;
 end loop;
 if exists(select 1 from jsonb_array_elements(units) x group by x->>'unit_number' having count(*)>1) then raise exception 'Duplicate score unit number'; end if;
 if final and jsonb_array_length(units)>0 then
  if new.home_score is null or new.away_score is null then raise exception 'Overall scores are required'; end if;
  if (select max((score_row.value->>'unit_number')::integer) from jsonb_array_elements(units) score_row)<>jsonb_array_length(units) then raise exception 'Score unit numbers must be consecutive'; end if;
  if s.scoring_mode='sets' then
   if winners_home<>new.home_score or winners_away<>new.away_score or greatest(winners_home,winners_away)<>s.best_of_default/2+1 or winners_home+winners_away>s.best_of_default then raise exception 'Set scores do not agree with the match result'; end if;
  elsif new.home_score<>sum_home or new.away_score<>sum_away then raise exception 'Period totals do not agree with the match result'; end if;
 end if;
 return new;
end $$;

create function private.waug_fixture_kind() returns trigger language plpgsql set search_path='' as $$
begin
 if private.is_waug_game(new.game_id) and new.event_type='fixture' then new.event_type:='team'; end if;
 return new;
end $$;
revoke all on function private.waug_fixture_kind() from public,anon,authenticated;
create trigger za_waug_fixture_kind before insert or update on public.game_events for each row execute function private.waug_fixture_kind();
