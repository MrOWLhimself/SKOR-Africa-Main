-- NOT APPLIED. Explicit approval and database regression checks required.
-- Scope: walkover disciplinary cards and unlinked coach cautions only.
-- Existing trigger/function replacements. No new public grants or RLS changes.
CREATE OR REPLACE FUNCTION private.guard_walkover_performance_v161()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
 -- Lock the parent so a concurrent event/stat write cannot race an award.
 perform 1 from public.matches where id=new.match_id::text for update;
 if exists(select 1 from public.matches where id=new.match_id::text and lower(coalesce(result_type,''))='walkover') then
  if tg_table_name='match_events' and lower(to_jsonb(new)->>'event_type') in('yellow_card','red_card','second_yellow_red','second_yellow','red_card_rescinded') then return new;end if;
  raise exception 'Walkovers allow disciplinary cards only, without played events, appearances, statistics or ratings';
 end if;
 return new;
end $function$


CREATE OR REPLACE FUNCTION public.skor_bind_event_player()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare rid text; rprof uuid;
begin
  if new.metadata->>'subject_type' in('coach','team_official') then
    if lower(new.event_type) not in('yellow_card','red_card','second_yellow_red','incident') then raise exception 'Team officials cannot have playing events';end if;
    new.player_id:=null;new.profile_id:=null;return new;
  end if;
  if new.player_id is null then
    rid := public.skor_resolve_match_player(new.match_id,new.team_id,new.player_name,null);
    new.player_id := rid;
  end if;
  if new.player_id is not null and new.profile_id is null then
    select p.profile_id into rprof from public.players p where p.id::text=new.player_id::text limit 1;
    if rprof is null then
      select tp.profile_id into rprof from public.tournament_players tp
      where tp.id=new.player_id and tp.team_id=new.team_id
        and tp.tournament_id=new.tournament_id limit 1;
    end if;
    if rprof is null then
      select pp.id into rprof from public.player_profiles pp where pp.id::text=new.player_id limit 1;
    end if;
    new.profile_id := rprof;
  end if;
  if new.related_player_id is null and nullif(trim(coalesce(new.related_player_name,'')),'') is not null then
    new.related_player_id := public.skor_resolve_match_player(new.match_id,new.team_id,new.related_player_name,null);
  end if;
  return new;
end$function$


CREATE OR REPLACE FUNCTION public.core_record_match_event_v1(p_match_id text, p_team_id text, p_tournament_player_id text DEFAULT NULL::text, p_player_name text DEFAULT NULL::text, p_related_tournament_player_id text DEFAULT NULL::text, p_related_player_name text DEFAULT NULL::text, p_event_type text DEFAULT NULL::text, p_minute integer DEFAULT 0, p_second integer DEFAULT 0, p_metadata jsonb DEFAULT '{}'::jsonb, p_mutation_id uuid DEFAULT gen_random_uuid())
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare m public.matches%rowtype; tp public.tournament_players%rowtype; rtp public.tournament_players%rowtype; ev public.match_events%rowtype; et text := lower(trim(coalesce(p_event_type,''))); sc jsonb;
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  if not private.can_manage_match(p_match_id) and not private.current_user_is_admin() then raise exception 'Organizer permission required'; end if;
  if et = '' then raise exception 'Event type is required'; end if;
  select * into m from public.matches where id=p_match_id for update; if not found then raise exception 'Match not found'; end if;
  if p_mutation_id is not null then select * into ev from public.match_events where match_id=p_match_id and mutation_id=p_mutation_id limit 1; if found then return jsonb_build_object('event',to_jsonb(ev),'idempotent_replay',true); end if; end if;
  if lower(coalesce(m.result_type,''))='walkover' then
    if et not in('yellow_card','red_card','second_yellow_red') then raise exception 'Walkovers allow disciplinary cards only';end if;
    if length(trim(coalesce(p_metadata->>'official_note','')))<8 then raise exception 'Record the official disciplinary report';end if;
  elsif lower(coalesce(m.status,'')) not in ('live','half time','halftime') then raise exception 'Match is not live'; end if;
  if coalesce(m.locked,false) and lower(coalesce(m.result_type,''))<>'walkover' then raise exception 'Match is locked'; end if;
  if p_team_id is not null and p_team_id not in (m.home_team_id,m.away_team_id) then raise exception 'Team is not part of this match'; end if;
  if et not in ('goal','penalty_goal','own_goal','penalty_miss','assist','yellow_card','red_card','second_yellow_red','suspension','red_card_rescinded','substitution','sub_on','sub_off','foul','foul_won','corner','injury','offside','var_review','goalkeeper_save','penalty_saved','shot','shot_on_target','shot_off_target','shot_blocked','big_chance_created','big_chance_missed','pass_completed','pass_failed','key_pass','progressive_pass','through_ball','long_pass_completed','cross_completed','dribble_completed','dribble_failed','carry','progressive_carry','ball_loss','recovery','tackle_won','tackle_lost','interception','clearance','block','duel_won','duel_lost','aerial_duel_won','aerial_duel_lost','touch_in_box','incident','goalkeeper_change') then raise exception 'Unsupported event type'; end if;

  if p_tournament_player_id is not null then select * into tp from public.tournament_players where id=p_tournament_player_id and tournament_id=m.tournament_id; end if;
  if p_related_tournament_player_id is not null then select * into rtp from public.tournament_players where id=p_related_tournament_player_id and tournament_id=m.tournament_id; end if;
  insert into public.match_events(id,match_id,tournament_id,season_id,competition_id,team_id,player_id,profile_id,player_name,event_type,minute,related_player_id,related_player_name,status,created_by,event_second,period,source_system,metadata,mutation_id,official_visibility) values(gen_random_uuid()::text,m.id,m.tournament_id,m.season_id,m.competition_id,p_team_id,coalesce(tp.id,p_tournament_player_id),tp.profile_id,coalesce(nullif(p_player_name,''),tp.display_name),et,case when p_metadata->>'time_unknown'='true' then null else greatest(coalesce(p_minute,0),0) end,coalesce(rtp.id,p_related_tournament_player_id),coalesce(nullif(p_related_player_name,''),rtp.display_name),'approved',auth.uid(),greatest(0,least(coalesce(p_second,0),59)),case when lower(coalesce(m.result_type,''))='walkover' then 'NOT_PLAYED' else m.match_period end,'SKOR_CORE_SIMPLE_V1',coalesce(p_metadata,'{}'::jsonb),p_mutation_id,'official') returning * into ev;
  if et='sub_on' and tp.id is not null then update public.match_lineup_players set subbed_in_minute=greatest(coalesce(p_minute,0),0),updated_at=now() where match_id=p_match_id and tournament_player_id=tp.id; elsif et='sub_off' and tp.id is not null then update public.match_lineup_players set subbed_out_minute=greatest(coalesce(p_minute,0),0),updated_at=now() where match_id=p_match_id and tournament_player_id=tp.id; end if;
  if lower(coalesce(m.result_type,''))<>'walkover' then sc := private.phase5_recalculate_score(p_match_id);else sc:=jsonb_build_object('home_score',m.home_score,'away_score',m.away_score);end if; perform private.rebuild_player_match_records(p_match_id);
  update public.player_match_records set appearance=true,appearance_confirmed=true,minutes_played=greatest(coalesce(minutes_played,0),1),calculation_status='STALE',updated_at=now() where match_id=p_match_id and evidence_source='match_event' and private.football_appearance_v161(player_match_records);
  if m.tournament_id is not null then perform private.core_refresh_tournament_player_totals_v1(m.tournament_id); end if;
  return jsonb_build_object('event',to_jsonb(ev),'score',sc,'idempotent_replay',false);
exception when unique_violation then if p_mutation_id is not null then select * into ev from public.match_events where match_id=p_match_id and mutation_id=p_mutation_id limit 1; if found then return jsonb_build_object('event',to_jsonb(ev),'idempotent_replay',true); end if; end if; raise;
end;
$function$


CREATE OR REPLACE FUNCTION private.core_refresh_tournament_player_totals_v1(p_tournament_id text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  update public.tournament_players tp
  set goals = coalesce(s.goals,0), assists = coalesce(s.assists,0), yellow_cards = coalesce(s.yellow_cards,0), red_cards = coalesce(s.red_cards,0), own_goals = coalesce(s.own_goals,0), appearances = coalesce(s.appearances,0), avg_rating = coalesce(s.avg_rating,0), rating_count = coalesce(s.rating_count,0)
  from (
    select tp2.id as tournament_player_id,
      coalesce(sum(r.goals),0)::int as goals,
      coalesce(sum(r.assists),0)::int as assists,
      (coalesce(sum(r.yellow_cards),0)+(select count(*) from public.match_events e join public.matches m on m.id=e.match_id where lower(coalesce(m.result_type,''))='walkover' and e.player_id=tp2.id and e.event_type='yellow_card' and private.event_is_verified(e.status)))::int as yellow_cards,
      (coalesce(sum(r.red_cards),0)+(select count(*) from public.match_events e join public.matches m on m.id=e.match_id where lower(coalesce(m.result_type,''))='walkover' and e.player_id=tp2.id and e.event_type in('red_card','second_yellow_red','second_yellow') and private.event_is_verified(e.status)))::int as red_cards,
      coalesce(sum(r.own_goals),0)::int as own_goals,
      count(distinct r.match_id) filter (where coalesce(r.appearance,true))::int as appearances,
      round(coalesce(avg(pr.final_rating) filter (where pr.eligible),0),2) as avg_rating,
      count(pr.id) filter (where pr.eligible)::int as rating_count
    from public.tournament_players tp2
    left join public.player_match_records r on r.tournament_player_id = tp2.id
    left join public.player_match_ratings pr on pr.match_id = r.match_id and pr.tournament_player_id = tp2.id
    where tp2.tournament_id = p_tournament_id
    group by tp2.id
  ) s
  where tp.id = s.tournament_player_id
    and (tp.goals,tp.assists,tp.yellow_cards,tp.red_cards,tp.own_goals,tp.appearances,tp.avg_rating,tp.rating_count)
        is distinct from (coalesce(s.goals,0),coalesce(s.assists,0),coalesce(s.yellow_cards,0),coalesce(s.red_cards,0),coalesce(s.own_goals,0),coalesce(s.appearances,0),coalesce(s.avg_rating,0),coalesce(s.rating_count,0));
end;
$function$

