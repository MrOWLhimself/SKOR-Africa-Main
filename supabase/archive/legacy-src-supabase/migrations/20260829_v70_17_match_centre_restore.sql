-- SKOR Africa V70.17 — restore full Match Centre events and organizer correction controls.

create or replace function public.core_reopen_match_v1(
  p_match_id text,
  p_mutation_id uuid default gen_random_uuid()
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  m public.matches%rowtype;
  s public.knockout_slots%rowtype;
  n public.knockout_slots%rowtype;
  old_winner_id text;
  old_loser_id text;
  next_side text;
  standings_result jsonb := null;
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  if not private.can_manage_match(p_match_id) and not private.current_user_is_admin() then
    raise exception 'Organizer permission required';
  end if;

  select * into m from public.matches where id=p_match_id for update;
  if not found then raise exception 'Match not found'; end if;
  if lower(coalesce(m.status,'')) not in ('completed','finished','ended','full time','full-time','ft','closed')
     and upper(coalesce(m.match_period,'')) <> 'FULL_TIME' then
    raise exception 'Only a completed match can be reopened';
  end if;

  -- If this is a managed knockout match, undo only its own downstream propagation.
  select * into s from public.knockout_slots where match_id=p_match_id order by round_number,slot_number limit 1;
  if found then
    old_winner_id := s.winner_team_id;
    if old_winner_id is not null then
      old_loser_id := case when old_winner_id=m.home_team_id then m.away_team_id else m.home_team_id end;
    end if;

    if not coalesce(s.is_final,false) and lower(coalesce(s.round_name,'')) not like '%3rd%' then
      select * into n from public.knockout_slots
      where tournament_id=s.tournament_id and round_number=s.round_number+1
        and slot_number=ceil(s.slot_number::numeric/2)::integer
        and lower(coalesce(round_name,'')) not like '%3rd%'
      order by is_final desc,slot_number limit 1;
      if found and n.match_id is not null and exists (
        select 1 from public.matches nm where nm.id=n.match_id and nm.actual_kickoff_at is not null
      ) then
        raise exception 'Cannot reopen this knockout result because the downstream match has already started';
      end if;
      if found then
        next_side := case when mod(s.slot_number,2)=1 then 'home' else 'away' end;
        if next_side='home' and n.home_team_id=old_winner_id then
          update public.knockout_slots set home_team_id=null,home_team_name=null where id=n.id;
          if n.match_id is not null then update public.matches set home_team_id=null,home_team_name=null,updated_at=now() where id=n.match_id; end if;
        elsif next_side='away' and n.away_team_id=old_winner_id then
          update public.knockout_slots set away_team_id=null,away_team_name=null where id=n.id;
          if n.match_id is not null then update public.matches set away_team_id=null,away_team_name=null,updated_at=now() where id=n.match_id; end if;
        end if;
      end if;
    end if;

    if lower(coalesce(s.round_name,'')) like '%semi%' and old_loser_id is not null then
      select * into n from public.knockout_slots
      where tournament_id=s.tournament_id and lower(coalesce(round_name,'')) like '%3rd%'
      order by slot_number limit 1;
      if found and n.match_id is not null and exists (
        select 1 from public.matches nm where nm.id=n.match_id and nm.actual_kickoff_at is not null
      ) then
        raise exception 'Cannot reopen this semi-final because the third-place match has already started';
      end if;
      if found then
        if s.slot_number=1 and n.home_team_id=old_loser_id then
          update public.knockout_slots set home_team_id=null,home_team_name=null where id=n.id;
          if n.match_id is not null then update public.matches set home_team_id=null,home_team_name=null,updated_at=now() where id=n.match_id; end if;
        elsif s.slot_number=2 and n.away_team_id=old_loser_id then
          update public.knockout_slots set away_team_id=null,away_team_name=null where id=n.id;
          if n.match_id is not null then update public.matches set away_team_id=null,away_team_name=null,updated_at=now() where id=n.match_id; end if;
        end if;
      end if;
    end if;

    update public.knockout_slots
    set winner_team_id=null,home_score_90=null,away_score_90=null,home_score_et=null,away_score_et=null,
        home_score_pens=null,away_score_pens=null,went_to_et=false,went_to_pens=false,status='Live'
    where id=s.id;
  end if;

  delete from public.match_events
  where match_id=p_match_id and lower(event_type)='full_time'
    and team_id is null and player_id is null;

  update public.matches
  set status='Live',match_period='SECOND_HALF',locked=false,
      publication_status='LIVE',actual_full_time_at=null,
      final_score_confirmed_at=null,final_score_confirmed_by=null,
      final_score_confirmation_status='PENDING',official_verified_lock=false,
      result_under_review=true,updated_at=now()
  where id=p_match_id returning * into m;

  perform private.rebuild_player_match_records(p_match_id);
  if m.tournament_id is not null then
    perform private.core_refresh_tournament_player_totals_v1(m.tournament_id);
    begin standings_result := public.recalculate_tournament_standings_internal(m.tournament_id,'core_reopen_v1');
    exception when others then standings_result := jsonb_build_object('ok',false,'reason',sqlerrm); end;
  end if;

  return jsonb_build_object('ok',true,'match_id',p_match_id,'status','Live','match_period','SECOND_HALF','standings',standings_result);
end;
$$;

revoke all on function public.core_reopen_match_v1(text,uuid) from public, anon;
grant execute on function public.core_reopen_match_v1(text,uuid) to authenticated;

create or replace function public.core_set_match_result_v1(
  p_match_id text,
  p_home_score integer,
  p_away_score integer,
  p_status text default 'Completed',
  p_mutation_id uuid default gen_random_uuid()
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  m public.matches%rowtype;
  standings_result jsonb := null;
  rating_result jsonb := null;
  progression_result jsonb := null;
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  if not private.can_manage_match(p_match_id) and not private.current_user_is_admin() then
    raise exception 'Organizer permission required';
  end if;
  if coalesce(p_home_score,-1) < 0 or coalesce(p_away_score,-1) < 0 then raise exception 'Scores must be zero or greater'; end if;
  if lower(trim(coalesce(p_status,''))) not in ('completed','finished','full time','full-time','ft') then
    raise exception 'Set Result publishes a completed result';
  end if;

  select * into m from public.matches where id=p_match_id for update;
  if not found then raise exception 'Match not found'; end if;

  update public.matches
  set home_score=p_home_score,away_score=p_away_score,status='Completed',match_period='FULL_TIME',
      match_minute=greatest(coalesce(match_minute,90),90),locked=true,
      actual_full_time_at=coalesce(actual_full_time_at,now()),publication_status='PUBLISHED',
      result_under_review=false,final_score_confirmed_at=now(),final_score_confirmed_by=auth.uid(),
      final_score_confirmation_status='PUBLISHED',official_verified_lock=false,updated_at=now()
  where id=p_match_id returning * into m;

  insert into public.match_events(
    id,match_id,tournament_id,season_id,competition_id,event_type,minute,event_second,period,
    status,created_by,source_system,mutation_id,official_visibility,metadata
  ) values (
    gen_random_uuid()::text,p_match_id,m.tournament_id,m.season_id,m.competition_id,'full_time',
    greatest(coalesce(m.match_minute,90),90),coalesce(m.match_clock_second,0),'FULL_TIME','approved',
    auth.uid(),'SKOR_CORE_MANUAL_RESULT_V1',p_mutation_id,'official',
    jsonb_build_object('manual_score',true,'home_score',p_home_score,'away_score',p_away_score)
  ) on conflict(match_id,mutation_id) where mutation_id is not null do nothing;

  perform private.rebuild_player_match_records(p_match_id);
  begin rating_result := public.recalculate_match_ratings(p_match_id); exception when others then rating_result := jsonb_build_object('ok',false,'reason',sqlerrm); end;
  if m.tournament_id is not null then
    perform private.core_refresh_tournament_player_totals_v1(m.tournament_id);
    begin standings_result := public.recalculate_tournament_standings_internal(m.tournament_id,'core_set_result_v1');
    exception when others then standings_result := jsonb_build_object('ok',false,'reason',sqlerrm); end;
  end if;
  begin progression_result := public.advance_validated_knockout_result(p_match_id);
  exception when others then progression_result := jsonb_build_object('advanced',false,'reason',sqlerrm); end;

  return jsonb_build_object('ok',true,'match_id',p_match_id,'status','Completed','publication_status','PUBLISHED',
    'home_score',p_home_score,'away_score',p_away_score,'ratings',rating_result,'standings',standings_result,'progression',progression_result);
end;
$$;

revoke all on function public.core_set_match_result_v1(text,integer,integer,text,uuid) from public, anon;
grant execute on function public.core_set_match_result_v1(text,integer,integer,text,uuid) to authenticated;

-- Restore the full legacy operational event catalogue on the canonical simple Match Centre write path.
create or replace function public.core_record_match_event_v1(p_match_id text, p_team_id text, p_tournament_player_id text default null::text, p_player_name text default null::text, p_related_tournament_player_id text default null::text, p_related_player_name text default null::text, p_event_type text default null::text, p_minute integer default 0, p_second integer default 0, p_metadata jsonb default '{}'::jsonb, p_mutation_id uuid default gen_random_uuid())
returns jsonb language plpgsql security definer set search_path to '' as $$
declare
  m public.matches%rowtype; tp public.tournament_players%rowtype; rtp public.tournament_players%rowtype;
  ev public.match_events%rowtype; et text := lower(trim(coalesce(p_event_type,''))); sc jsonb;
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  if not private.can_manage_match(p_match_id) and not private.current_user_is_admin() then raise exception 'Organizer permission required'; end if;
  if et = '' then raise exception 'Event type is required'; end if;
  select * into m from public.matches where id=p_match_id for update;
  if not found then raise exception 'Match not found'; end if;
  if lower(coalesce(m.status,'')) not in ('live','half time','halftime') then raise exception 'Match is not live'; end if;
  if coalesce(m.locked,false) then raise exception 'Match is locked'; end if;
  if p_team_id is not null and p_team_id not in (m.home_team_id,m.away_team_id) then raise exception 'Team is not part of this match'; end if;
  if et not in (
    'goal','penalty_goal','own_goal','penalty_miss','assist','yellow_card','red_card','second_yellow_red','suspension','red_card_rescinded',
    'substitution','sub_on','sub_off','foul','foul_won','corner','injury','offside','var_review','goalkeeper_save','penalty_saved',
    'shot','shot_on_target','shot_off_target','shot_blocked','big_chance_created','big_chance_missed','pass_completed','pass_failed','key_pass',
    'progressive_pass','through_ball','long_pass_completed','cross_completed','dribble_completed','dribble_failed','carry','progressive_carry','ball_loss',
    'recovery','tackle_won','tackle_lost','interception','clearance','block','duel_won','duel_lost','aerial_duel_won','aerial_duel_lost','touch_in_box','incident'
  ) then raise exception 'Unsupported event type'; end if;
  if p_mutation_id is not null then select * into ev from public.match_events where match_id=p_match_id and mutation_id=p_mutation_id limit 1; if found then return jsonb_build_object('event',to_jsonb(ev),'idempotent_replay',true); end if; end if;
  if p_tournament_player_id is not null then select * into tp from public.tournament_players where id=p_tournament_player_id and tournament_id=m.tournament_id; end if;
  if p_related_tournament_player_id is not null then select * into rtp from public.tournament_players where id=p_related_tournament_player_id and tournament_id=m.tournament_id; end if;
  insert into public.match_events(id,match_id,tournament_id,season_id,competition_id,team_id,player_id,profile_id,player_name,event_type,minute,related_player_id,related_player_name,status,created_by,event_second,period,source_system,metadata,mutation_id,official_visibility)
  values(gen_random_uuid()::text,m.id,m.tournament_id,m.season_id,m.competition_id,p_team_id,coalesce(tp.id,p_tournament_player_id),tp.profile_id,coalesce(nullif(p_player_name,''),tp.display_name),et,greatest(coalesce(p_minute,0),0),coalesce(rtp.id,p_related_tournament_player_id),coalesce(nullif(p_related_player_name,''),rtp.display_name),'approved',auth.uid(),greatest(0,least(coalesce(p_second,0),59)),m.match_period,'SKOR_CORE_SIMPLE_V1',coalesce(p_metadata,'{}'::jsonb),p_mutation_id,'official') returning * into ev;
  if et='sub_on' and tp.id is not null then update public.match_lineup_players set subbed_in_minute=greatest(coalesce(p_minute,0),0),updated_at=now() where match_id=p_match_id and tournament_player_id=tp.id;
  elsif et='sub_off' and tp.id is not null then update public.match_lineup_players set subbed_out_minute=greatest(coalesce(p_minute,0),0),updated_at=now() where match_id=p_match_id and tournament_player_id=tp.id; end if;
  sc := private.phase5_recalculate_score(p_match_id);
  perform private.rebuild_player_match_records(p_match_id);
  update public.player_match_records set appearance=true,appearance_confirmed=true,minutes_played=greatest(coalesce(minutes_played,0),1),calculation_status='STALE',updated_at=now() where match_id=p_match_id and evidence_source='match_event';
  if m.tournament_id is not null then perform private.core_refresh_tournament_player_totals_v1(m.tournament_id); end if;
  return jsonb_build_object('event',to_jsonb(ev),'score',sc,'idempotent_replay',false);
exception when unique_violation then
  if p_mutation_id is not null then select * into ev from public.match_events where match_id=p_match_id and mutation_id=p_mutation_id limit 1; if found then return jsonb_build_object('event',to_jsonb(ev),'idempotent_replay',true); end if; end if;
  raise;
end;
$$;

revoke all on function public.core_record_match_event_v1(text,text,text,text,text,text,text,integer,integer,jsonb,uuid) from public, anon;
grant execute on function public.core_record_match_event_v1(text,text,text,text,text,text,text,integer,integer,jsonb,uuid) to authenticated;
