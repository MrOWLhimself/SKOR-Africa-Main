-- Set Result (match centre) records goals, cards and substitutions on a match
-- that is not live: before kick-off results, paper results entered later, and
-- corrections after full time. core_record_match_event_v1 is for live scoring
-- and refuses anything that is not live, so the editor failed silently.
create or replace function public.core_record_result_event_v1(
  p_match_id text, p_team_id text, p_tournament_player_id text default null, p_player_name text default null,
  p_related_tournament_player_id text default null, p_related_player_name text default null,
  p_event_type text default null, p_minute integer default 0, p_second integer default 0,
  p_metadata jsonb default '{}'::jsonb, p_mutation_id uuid default gen_random_uuid())
returns jsonb language plpgsql security definer set search_path to '' as $$
declare m public.matches%rowtype; tp public.tournament_players%rowtype; rtp public.tournament_players%rowtype; ev public.match_events%rowtype;
  et text := lower(trim(coalesce(p_event_type,''))); hs int; aws int; pr text;
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  if not (private.can_manage_match(p_match_id) or private.current_user_is_admin()) then raise exception 'Only the competition organiser can edit this result'; end if;
  select * into m from public.matches where id = p_match_id for update;
  if not found then raise exception 'Match not found'; end if;
  if m.waug_event_id is not null then raise exception 'This is a Games fixture: correct it through Games operations'; end if;
  -- A live match keeps using the live scoring path (clock, lineups, live score).
  if lower(coalesce(m.status,'')) in ('live','half time','halftime') then
    return public.core_record_match_event_v1(p_match_id,p_team_id,p_tournament_player_id,p_player_name,p_related_tournament_player_id,p_related_player_name,p_event_type,p_minute,p_second,p_metadata,p_mutation_id);
  end if;
  if lower(coalesce(m.status,'')) in ('cancelled','canceled','postponed','abandoned') then raise exception 'This match is %. Change its status before adding events', lower(m.status); end if;
  if lower(coalesce(m.result_type,'')) in ('walkover','awarded') then raise exception 'This result was awarded. Withdraw the award before adding events'; end if;
  if et not in ('goal','penalty_goal','own_goal','penalty_miss','assist','yellow_card','red_card','second_yellow_red','sub_on','sub_off','substitution','goalkeeper_save','penalty_saved','injury') then raise exception 'This event type cannot be added from Set Result'; end if;
  if p_team_id is null or p_team_id not in (m.home_team_id, m.away_team_id) then raise exception 'Choose one of the two teams in this match'; end if;
  if coalesce(p_minute,-1) < 0 or p_minute > 150 then raise exception 'Enter a minute between 0 and 150'; end if;
  if p_mutation_id is not null then
    select * into ev from public.match_events where match_id = p_match_id and mutation_id = p_mutation_id limit 1;
    if found then return jsonb_build_object('event', to_jsonb(ev), 'idempotent_replay', true); end if;
  end if;
  if p_tournament_player_id is not null then select * into tp from public.tournament_players where id = p_tournament_player_id and tournament_id = m.tournament_id; end if;
  if p_related_tournament_player_id is not null then select * into rtp from public.tournament_players where id = p_related_tournament_player_id and tournament_id = m.tournament_id; end if;
  -- The minute decides the half (normalise_football_event_period trigger); after full time a late minute is second-half added time.
  pr := case when upper(coalesce(m.match_period,'')) in ('FULL_TIME','SECOND_HALF','2ND_HALF') then 'SECOND_HALF' else null end;
  insert into public.match_events(id,match_id,tournament_id,season_id,competition_id,team_id,player_id,profile_id,player_name,event_type,minute,related_player_id,related_player_name,status,created_by,event_second,period,source_system,metadata,mutation_id,official_visibility)
  values(gen_random_uuid()::text,m.id,m.tournament_id,m.season_id,m.competition_id,p_team_id,coalesce(tp.id,p_tournament_player_id),tp.profile_id,
    coalesce(nullif(p_player_name,''),tp.display_name),et,p_minute,coalesce(rtp.id,p_related_tournament_player_id),coalesce(nullif(p_related_player_name,''),rtp.display_name),
    'approved',auth.uid(),greatest(0,least(coalesce(p_second,0),59)),pr,'SKOR_CORE_RESULT_EDITOR_V1',
    coalesce(p_metadata,'{}'::jsonb) || jsonb_build_object('client_source','RESULT_EDITOR'),p_mutation_id,'official')
  returning * into ev;
  -- Goal events can raise the score to match the record, but never lower a score the organiser entered.
  if et in ('goal','penalty_goal','own_goal') then
    select count(*) filter (where (event_type in ('goal','penalty_goal') and team_id = m.home_team_id) or (event_type = 'own_goal' and team_id = m.away_team_id)),
           count(*) filter (where (event_type in ('goal','penalty_goal') and team_id = m.away_team_id) or (event_type = 'own_goal' and team_id = m.home_team_id))
      into hs, aws from public.match_events where match_id = p_match_id and (status is null or lower(status) in ('approved','confirmed','verified','published'));
    if hs > coalesce(m.home_score,0) or aws > coalesce(m.away_score,0) then
      update public.matches set home_score = greatest(coalesce(home_score,0), hs), away_score = greatest(coalesce(away_score,0), aws), updated_at = now() where id = p_match_id;
    end if;
  end if;
  perform private.rebuild_player_match_records(p_match_id);
  if m.tournament_id is not null then perform private.core_refresh_tournament_player_totals_v1(m.tournament_id); end if;
  select home_score, away_score into hs, aws from public.matches where id = p_match_id;
  return jsonb_build_object('event', to_jsonb(ev), 'score', jsonb_build_object('home_score', hs, 'away_score', aws), 'idempotent_replay', false);
exception when unique_violation then
  if p_mutation_id is not null then
    select * into ev from public.match_events where match_id = p_match_id and mutation_id = p_mutation_id limit 1;
    if found then return jsonb_build_object('event', to_jsonb(ev), 'idempotent_replay', true); end if;
  end if;
  raise;
end $$;
revoke all on function public.core_record_result_event_v1(text,text,text,text,text,text,text,integer,integer,jsonb,uuid) from public, anon;
grant execute on function public.core_record_result_event_v1(text,text,text,text,text,text,text,integer,integer,jsonb,uuid) to authenticated;
