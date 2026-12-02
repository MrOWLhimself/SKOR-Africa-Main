-- Make football_event_rules_v161 safe for re-saves (upserts) of an already-recorded event.
-- Problems fixed (2026-11-01):
--  1) A re-saved yellow card counted ITSELF as a prior yellow and was converted to second_yellow_red,
--     which also created a false suspension.
--  2) A re-saved substitution was validated again against a lineup that the original substitution had
--     already updated, so it failed ("Outgoing player is not on the field", "Record substitutions in
--     match-time order").
-- New events are validated exactly as before. Only a re-save of an existing, already-verified event with
-- the same type, minute, team and players skips re-validation and keeps its validated values.
CREATE OR REPLACE FUNCTION private.football_event_rules_v161()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare m public.matches%rowtype; onid text; offid text; onp public.match_lineup_players%rowtype; offp public.match_lineup_players%rowtype; total int; windows int; allowed int; wid text; prior int; shootout boolean; protocol text; return_ok boolean; otherteam text; prev public.match_events%rowtype;
begin
 select * into m from public.matches where id=new.match_id for update;
 if not found or m.waug_event_id is not null or lower(coalesce(nullif(m.sport,''),(select nullif(sport,'') from public.tournaments where id=m.tournament_id),'football'))<>'football' then return new;end if;
 if not private.event_is_verified(new.status) then return new;end if;
 -- Idempotent re-save: the stored event was validated when it was first recorded.
 select * into prev from public.match_events where id=new.id;
 if found and private.event_is_verified(prev.status)
    and prev.match_id=new.match_id
    and lower(coalesce(prev.event_type,''))=lower(coalesce(new.event_type,''))
    and prev.team_id is not distinct from new.team_id
    and prev.minute is not distinct from new.minute
    and least(coalesce(prev.player_id,''),coalesce(prev.related_player_id,''))=least(coalesce(new.player_id,''),coalesce(new.related_player_id,''))
    and greatest(coalesce(prev.player_id,''),coalesce(prev.related_player_id,''))=greatest(coalesce(new.player_id,''),coalesce(new.related_player_id,'')) then
  new.event_type:=prev.event_type; new.player_id:=prev.player_id; new.related_player_id:=prev.related_player_id;
  new.player_name:=coalesce(prev.player_name,new.player_name); new.related_player_name:=coalesce(prev.related_player_name,new.related_player_name);
  new.metadata:=coalesce(prev.metadata,'{}'::jsonb)||coalesce(new.metadata,'{}'::jsonb);
  return new;
 end if;
 if new.player_id is not null and exists(select 1 from public.tournament_players where id=new.player_id and (tournament_id is distinct from m.tournament_id or team_id is distinct from new.team_id)) then raise exception 'Player does not belong to this team and tournament';end if;
 if new.player_id is not null and exists(select 1 from public.match_events where match_id=m.id and private.event_is_verified(status) and metadata->>'substitution_protocol'='concussion' and metadata->>'player_off_id'=new.player_id) and lower(new.event_type) not in('yellow_card','red_card','incident') then raise exception 'Concussion-replaced player cannot take further part';end if;
 shootout:=upper(coalesce(new.period,'')) in ('PENALTY_SHOOTOUT','PENALTIES');
 if lower(new.event_type)='yellow_card' and new.player_id is not null then
  -- Exclude this event itself, so a re-saved first yellow is not mistaken for a second yellow.
  select count(*) into prior from public.match_events where match_id=new.match_id and player_id=new.player_id and id is distinct from new.id and private.event_is_verified(status) and lower(event_type)='yellow_card' and (upper(coalesce(period,'')) in ('PENALTY_SHOOTOUT','PENALTIES'))=shootout;
  if prior>=1 then new.event_type:='second_yellow_red';end if;
 end if;
 if new.player_id is not null and lower(new.event_type) in ('goal','penalty_goal','assist','sub_on','goalkeeper_save') and exists(select 1 from public.match_events where match_id=new.match_id and player_id=new.player_id and private.event_is_verified(status) and event_type in('red_card','second_yellow_red','second_yellow')) then raise exception 'Sent-off player cannot take part in play';end if;
 if lower(new.event_type)='goalkeeper_change' then
  if new.player_id is null or not exists(select 1 from public.match_lineup_players where match_id=m.id and team_id=new.team_id and new.player_id in(tournament_player_id,player_id,id) and (is_starting or subbed_in_minute is not null) and subbed_out_minute is null) then raise exception 'The new goalkeeper must be on the field';end if;
  if exists(select 1 from public.match_events where match_id=m.id and new.player_id=player_id and event_type in('red_card','second_yellow_red','second_yellow') and private.event_is_verified(status)) then raise exception 'Sent-off player cannot become goalkeeper';end if;
  if new.metadata->>'referee_informed' is distinct from 'true' then raise exception 'Confirm that the referee was informed of the goalkeeper change';end if;
 end if;
 if lower(new.event_type)='substitution' then
  onid:=coalesce(nullif(new.metadata->>'player_on_id',''),new.player_id);offid:=coalesce(nullif(new.metadata->>'player_off_id',''),new.related_player_id);
  if onid is null or offid is null or onid=offid then raise exception 'Select different incoming and outgoing players';end if;
  select * into onp from public.match_lineup_players where match_id=m.id and team_id=new.team_id and onid in(tournament_player_id,player_id,id) limit 1;
  select * into offp from public.match_lineup_players where match_id=m.id and team_id=new.team_id and offid in(tournament_player_id,player_id,id) limit 1;
  if onp.id is null or offp.id is null then raise exception 'Both substitution players must be in the match lineup';end if;
  if (onp.is_starting or onp.subbed_in_minute is not null) and onp.subbed_out_minute is null then raise exception 'Incoming player is already on the field';end if;
  protocol:=coalesce(nullif(new.metadata->>'substitution_protocol',''),'normal');
  if protocol not in('normal','concussion','opponent_concussion') then raise exception 'Unsupported substitution protocol';end if;
  return_ok:=coalesce((m.football_rule_snapshot->>'return_substitutions')::boolean,false)
    or (protocol='concussion' and (m.football_rule_snapshot->>'max_named_substitutes')::int=(m.football_rule_snapshot->>'max_substitutions')::int);
  if onp.subbed_out_minute is not null and not return_ok then raise exception 'Return substitutions require a separate approved protocol';end if;
  if exists(select 1 from public.match_events where match_id=m.id and private.event_is_verified(status) and metadata->>'substitution_protocol'='concussion' and metadata->>'player_off_id'=onid) then raise exception 'A concussion-replaced player cannot return, including shootouts';end if;
  if exists(select 1 from public.match_events where match_id=m.id and team_id=new.team_id and private.event_is_verified(status) and event_type='substitution' and minute*60+coalesce(event_second,0)>new.minute*60+coalesce(new.event_second,0)) then raise exception 'Record substitutions in match-time order';end if;
  if protocol<>'normal' then
   if not coalesce((m.football_rule_snapshot->>'concussion_substitutions')::boolean,false) then raise exception 'Concussion substitution protocol is not approved for this match';end if;
   if length(trim(coalesce(new.metadata->>'official_note','')))<8 then raise exception 'Record the team decision and notification to the match official';end if;
   otherteam:=case when new.team_id=m.home_team_id then m.away_team_id else m.home_team_id end;
   if exists(select 1 from public.match_events where match_id=m.id and team_id=new.team_id and private.event_is_verified(status) and metadata->>'substitution_protocol'=protocol) then raise exception 'This additional substitution allowance has already been used';end if;
   if protocol='opponent_concussion' and not exists(select 1 from public.match_events where match_id=m.id and team_id=otherteam and private.event_is_verified(status) and metadata->>'substitution_protocol'='concussion') then raise exception 'No opponent concussion substitution allowance is available';end if;
  end if;
  if not (offp.is_starting or offp.subbed_in_minute is not null) or offp.subbed_out_minute is not null then raise exception 'Outgoing player is not on the field';end if;
  if exists(select 1 from public.match_events where match_id=m.id and player_id in(onid,offid) and private.event_is_verified(status) and event_type in('red_card','second_yellow_red','second_yellow')) then raise exception 'Sent-off player cannot be substituted';end if;
  new.metadata:=coalesce(new.metadata,'{}')||jsonb_build_object('player_on_id',onid,'player_off_id',offid);
  new.player_id:=onid;new.related_player_id:=offid;new.player_name:=onp.display_name;new.related_player_name:=offp.display_name;
  if m.football_rule_snapshot is not null and protocol='normal' then
   allowed:=(m.football_rule_snapshot->>'max_substitutions')::int+case when upper(coalesce(m.match_period,'')) like 'EXTRA_TIME%' then coalesce((m.football_rule_snapshot->>'extra_time_substitutes')::int,0) else 0 end;
   select count(*) into total from public.match_events where match_id=m.id and team_id=new.team_id and event_type in('substitution','sub_on') and coalesce(metadata->>'substitution_protocol','normal')='normal' and private.event_is_verified(status);
   if total>=allowed then raise exception 'Approved substitution limit reached';end if;
   if (m.football_rule_snapshot->>'max_windows')::int>0 and upper(coalesce(new.period,'')) not in('HALF_TIME','EXTRA_TIME_BREAK') then
    wid:=nullif(new.metadata->>'substitution_window_id','');if wid is null then raise exception 'Choose a substitution opportunity, or record the changes together';end if;
    if exists(select 1 from public.match_events where match_id=m.id and team_id=new.team_id and coalesce(metadata->>'substitution_protocol','normal')='normal' and metadata->>'substitution_window_id'=wid and (minute is distinct from new.minute or period is distinct from new.period)) then raise exception 'A substitution opportunity can only be shared at the same official minute and period';end if;
    select count(distinct metadata->>'substitution_window_id') into windows from public.match_events where match_id=m.id and team_id=new.team_id and event_type='substitution' and coalesce(metadata->>'substitution_protocol','normal')='normal' and private.event_is_verified(status) and upper(coalesce(period,'')) not in('HALF_TIME','EXTRA_TIME_BREAK');
    if not exists(select 1 from public.match_events where match_id=m.id and team_id=new.team_id and coalesce(metadata->>'substitution_protocol','normal')='normal' and metadata->>'substitution_window_id'=wid) and windows>=((m.football_rule_snapshot->>'max_windows')::int+case when upper(coalesce(m.match_period,'')) like 'EXTRA_TIME%' and coalesce((m.football_rule_snapshot->>'extra_time_substitutes')::int,0)>0 then 1 else 0 end) then raise exception 'Approved substitution opportunities exhausted';end if;
   end if;
  end if;
 elsif lower(new.event_type) in('sub_on','sub_off') and m.football_rule_snapshot is not null then raise exception 'Record the incoming and outgoing player together as one substitution';
 end if;
 return new;
end $function$;
