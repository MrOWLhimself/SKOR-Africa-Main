-- Already deployed to production. Apply only to a v162 database as a reviewed release migration.
alter table private.football_match_rules_v161 add column if not exists return_substitutions boolean not null default false;
alter table private.football_match_rules_v161 add column if not exists concussion_substitutions boolean not null default false;
alter table private.football_match_rules_v161 add column if not exists protocol_approval_reference text;
CREATE OR REPLACE FUNCTION private.capture_team_registration_communication_event()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare t public.tournaments%rowtype; payload jsonb;
begin
 select * into t from public.tournaments where id=new.tournament_id;
 payload:=jsonb_build_object('team_id',new.id,'team_name',new.name,'manager_user_id',new.manager_user_id,'manager_email',new.manager_email,'manager_phone',new.captain_whatsapp,'tournament_name',t.name,'registration_status',new.registration_status,'registration_fee',coalesce(new.amount_due,0),'currency_code',coalesce(nullif(t.currency_code,''),'NGN'),'team_url','https://skor.africa/my-teams?team='||new.id);
 if tg_op='INSERT' and new.tournament_id is not null then
  perform private.add_communication_event('team.registration.received','team.received:'||new.id,payload,new.tournament_id,new.competition_id,new.club_id,null);
 end if;
 if lower(coalesce(new.registration_status,'')) in ('approved','confirmed','paid') and (tg_op='INSERT' or old.registration_status is distinct from new.registration_status) then
  perform private.add_communication_event('team.registration.approved','team.approved:'||new.id||':'||lower(new.registration_status),payload,new.tournament_id,new.competition_id,new.club_id,null);
 end if;
 return new;
end $function$
;

CREATE OR REPLACE FUNCTION private.rebuild_player_match_records(p_match_id text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_match public.matches%rowtype;
begin
  -- WAUG lineup boundary: Games performances own confirmed statistics.
  if exists(select 1 from public.matches where id=p_match_id and waug_event_id is not null) and coalesce(current_setting('skor.shared_match_operation',true),'')<>p_match_id then return; end if;
  select * into v_match from public.matches where id = p_match_id;
  if not found then return; end if;

  if lower(coalesce(v_match.result_type,''))='walkover' then
    delete from public.player_match_records where match_id=p_match_id;
    return;
  end if;

  -- Modern lineups. Upsert only when the stored row actually differs.
  insert into public.player_match_records (
    record_key,match_id,tournament_id,competition_id,season_id,team_id,
    tournament_player_id,profile_id,player_name,is_starter,entered_minute,exited_minute,
    minutes_played,evidence_source,verification_status,confidence,source_ids
  )
  select private.player_record_identity(lp.match_id,tp.id,tp.profile_id,lp.player_id,lp.display_name),
    lp.match_id,v_match.tournament_id,v_match.competition_id,v_match.season_id,lp.team_id,
    tp.id,tp.profile_id,coalesce(nullif(lp.display_name,''),tp.display_name,'Unknown player'),
    coalesce(lp.is_starting,false),
    case when lp.is_starting then 0 else lp.subbed_in_minute::int end,
    lp.subbed_out_minute::int,
    greatest(0,coalesce(lp.subbed_out_minute::int,private.football_elapsed_minutes_v161(v_match),90) - coalesce(case when lp.is_starting then 0 else lp.subbed_in_minute::int end,0)),
    case when lp.is_starting then 'lineup' else 'substitution' end,
    'verified',case when lp.is_starting then 95 else 100 end,jsonb_build_array(lp.id)
  from public.match_lineup_players lp
  left join public.tournament_players tp on tp.id = lp.tournament_player_id or tp.id = lp.player_id
  where lp.match_id = p_match_id and (lp.is_starting = true or lp.subbed_in_minute is not null)
  on conflict (record_key) do update set
    is_starter = excluded.is_starter,
    entered_minute = excluded.entered_minute,
    exited_minute = excluded.exited_minute,
    minutes_played = excluded.minutes_played,
    evidence_source = excluded.evidence_source,
    verification_status = excluded.verification_status,
    confidence = excluded.confidence,
    source_ids = excluded.source_ids,
    team_id = excluded.team_id,
    tournament_player_id = excluded.tournament_player_id,
    profile_id = excluded.profile_id,
    player_name = excluded.player_name,
    updated_at = now()
  where (public.player_match_records.is_starter,
         public.player_match_records.entered_minute,
         public.player_match_records.exited_minute,
         public.player_match_records.minutes_played,
         public.player_match_records.evidence_source,
         public.player_match_records.verification_status,
         public.player_match_records.confidence,
         public.player_match_records.source_ids,
         public.player_match_records.team_id,
         public.player_match_records.tournament_player_id,
         public.player_match_records.profile_id,
         public.player_match_records.player_name)
    is distinct from
        (excluded.is_starter,excluded.entered_minute,excluded.exited_minute,
         excluded.minutes_played,excluded.evidence_source,excluded.verification_status,
         excluded.confidence,excluded.source_ids,excluded.team_id,
         excluded.tournament_player_id,excluded.profile_id,excluded.player_name);

  -- Legacy starting lineups.
  insert into public.player_match_records (
    record_key,match_id,tournament_id,competition_id,season_id,team_id,
    tournament_player_id,profile_id,player_name,is_starter,entered_minute,
    minutes_played,evidence_source,verification_status,confidence,source_ids
  )
  select private.player_record_identity(l.match_id,tp.id,tp.profile_id,l.player_id,l.player_name),
    l.match_id,v_match.tournament_id,v_match.competition_id,v_match.season_id,l.team_id,
    tp.id,tp.profile_id,coalesce(nullif(l.player_name,''),tp.display_name,'Unknown player'),true,0,
    private.football_elapsed_minutes_v161(v_match),
    'team_sheet','reconstructed',85,jsonb_build_array(l.id)
  from public.match_lineups l
  left join public.tournament_players tp on tp.id = l.player_id
  where l.match_id = p_match_id and l.is_starter = true
  on conflict (record_key) do nothing;

  insert into public.player_match_records (
    record_key,match_id,tournament_id,competition_id,season_id,team_id,
    tournament_player_id,profile_id,player_name,is_starter,entered_minute,
    minutes_played,evidence_source,verification_status,confidence,source_ids
  )
  select private.player_record_identity(s.match_id,tp.id,tp.profile_id,s.player_id,s.player_name),
    s.match_id,v_match.tournament_id,v_match.competition_id,v_match.season_id,s.team_id,
    tp.id,tp.profile_id,coalesce(nullif(s.player_name,''),tp.display_name,'Unknown player'),true,0,
    private.football_elapsed_minutes_v161(v_match),
    'team_sheet','reconstructed',80,jsonb_build_array(s.id)
  from public.match_squads s
  left join public.tournament_players tp on tp.id = s.player_id
  where s.match_id = p_match_id and s.is_starter = true
  on conflict (record_key) do nothing;

  -- Approved events prove participation and update event totals only when changed.
  insert into public.player_match_records (
    record_key,match_id,tournament_id,competition_id,season_id,team_id,
    tournament_player_id,profile_id,player_name,is_starter,appearance_confirmed,evidence_source,
    verification_status,confidence,source_ids,goals,assists,yellow_cards,red_cards,own_goals,goalkeeper_saves
  )
  select private.player_record_identity(e.match_id,tp.id,coalesce(e.profile_id,tp.profile_id),e.player_id,e.player_name),
    e.match_id,coalesce(e.tournament_id,v_match.tournament_id),coalesce(e.competition_id,v_match.competition_id),
    coalesce(e.season_id,v_match.season_id),e.team_id,tp.id,coalesce(e.profile_id,tp.profile_id),
    coalesce(nullif(e.player_name,''),tp.display_name,'Unknown player'),false,true,'match_event','reconstructed',70,
    jsonb_agg(e.id order by e.created_at),
    count(*) filter (where e.event_type in ('goal','penalty_goal')),
    count(*) filter (where e.event_type = 'assist'),
    count(*) filter (where e.event_type = 'yellow_card'),
    count(*) filter (where e.event_type = 'red_card'),
    count(*) filter (where e.event_type = 'own_goal'),
    count(*) filter (where e.event_type = 'goalkeeper_save')
  from public.match_events e
  left join public.tournament_players tp on tp.id = e.player_id
  where e.match_id = p_match_id and (e.status is null or e.status in ('approved','confirmed','verified','published'))
    and e.player_id is not null
  group by e.match_id,e.tournament_id,e.competition_id,e.season_id,e.team_id,tp.id,
    coalesce(e.profile_id,tp.profile_id),e.player_id,e.player_name,tp.display_name
  on conflict (record_key) do update set
    goals = excluded.goals,
    assists = excluded.assists,
    yellow_cards = excluded.yellow_cards,
    red_cards = excluded.red_cards,
    own_goals = excluded.own_goals,
    goalkeeper_saves = excluded.goalkeeper_saves,
    appearance_confirmed = true,
    confidence = greatest(public.player_match_records.confidence, excluded.confidence),
    updated_at = now()
  where (public.player_match_records.goals,
         public.player_match_records.assists,
         public.player_match_records.yellow_cards,
         public.player_match_records.red_cards,
         public.player_match_records.own_goals,
         public.player_match_records.goalkeeper_saves,
         public.player_match_records.appearance_confirmed)
    is distinct from
        (excluded.goals,excluded.assists,excluded.yellow_cards,excluded.red_cards,
         excluded.own_goals,excluded.goalkeeper_saves,true);

  -- Organizer confirmations remain authoritative.
  insert into public.player_match_records (
    record_key,match_id,tournament_id,competition_id,season_id,team_id,
    tournament_player_id,profile_id,player_name,is_starter,entered_minute,exited_minute,
    minutes_played,appearance_confirmed,evidence_source,verification_status,confidence,
    evidence_url,notes,confirmed_by,confirmed_at,source_ids
  )
  select private.player_record_identity(c.match_id,c.tournament_player_id,c.profile_id,c.tournament_player_id,c.player_name),
    c.match_id,c.tournament_id,v_match.competition_id,v_match.season_id,c.team_id,
    c.tournament_player_id,coalesce(c.profile_id,tp.profile_id),c.player_name,c.is_starter,
    c.entered_minute,c.exited_minute,c.minutes_played,c.appearance_confirmed,
    'organizer_confirmation','organizer_confirmed',100,c.evidence_url,c.notes,c.confirmed_by,c.confirmed_at,
    jsonb_build_array(c.id)
  from public.player_appearance_confirmations c
  left join public.tournament_players tp on tp.id = c.tournament_player_id
  where c.match_id = p_match_id
  on conflict (record_key) do update set
    is_starter=excluded.is_starter,
    entered_minute=excluded.entered_minute,
    exited_minute=excluded.exited_minute,
    minutes_played=excluded.minutes_played,
    appearance_confirmed=excluded.appearance_confirmed,
    evidence_source=excluded.evidence_source,
    verification_status=excluded.verification_status,
    confidence=100,
    evidence_url=excluded.evidence_url,
    notes=excluded.notes,
    confirmed_by=excluded.confirmed_by,
    confirmed_at=excluded.confirmed_at,
    profile_id=excluded.profile_id,
    player_name=excluded.player_name,
    updated_at=now()
  where (public.player_match_records.is_starter,
         public.player_match_records.entered_minute,
         public.player_match_records.exited_minute,
         public.player_match_records.minutes_played,
         public.player_match_records.appearance_confirmed,
         public.player_match_records.evidence_source,
         public.player_match_records.verification_status,
         public.player_match_records.confidence,
         public.player_match_records.evidence_url,
         public.player_match_records.notes,
         public.player_match_records.confirmed_by,
         public.player_match_records.confirmed_at,
         public.player_match_records.profile_id,
         public.player_match_records.player_name)
    is distinct from
        (excluded.is_starter,excluded.entered_minute,excluded.exited_minute,
         excluded.minutes_played,excluded.appearance_confirmed,excluded.evidence_source,
         excluded.verification_status,100,excluded.evidence_url,excluded.notes,
         excluded.confirmed_by,excluded.confirmed_at,excluded.profile_id,excluded.player_name);

  -- Delete only derived rows whose underlying evidence no longer exists.
  delete from public.player_match_records r
  where r.match_id = p_match_id
    and r.evidence_source <> 'organizer_confirmation'
    and not exists (
      select 1
      from (
        select private.player_record_identity(lp.match_id,tp.id,tp.profile_id,lp.player_id,lp.display_name) as record_key
        from public.match_lineup_players lp
        left join public.tournament_players tp on tp.id = lp.tournament_player_id or tp.id = lp.player_id
        where lp.match_id = p_match_id and (lp.is_starting = true or lp.subbed_in_minute is not null)
        union
        select private.player_record_identity(l.match_id,tp.id,tp.profile_id,l.player_id,l.player_name)
        from public.match_lineups l
        left join public.tournament_players tp on tp.id=l.player_id
        where l.match_id=p_match_id and l.is_starter=true
        union
        select private.player_record_identity(s.match_id,tp.id,tp.profile_id,s.player_id,s.player_name)
        from public.match_squads s
        left join public.tournament_players tp on tp.id=s.player_id
        where s.match_id=p_match_id and s.is_starter=true
        union
        select private.player_record_identity(e.match_id,tp.id,coalesce(e.profile_id,tp.profile_id),e.player_id,e.player_name)
        from public.match_events e
        left join public.tournament_players tp on tp.id=e.player_id
        where e.match_id=p_match_id
          and (e.status is null or e.status in ('approved','confirmed','verified','published'))
          and e.player_id is not null
      ) live_keys
      where live_keys.record_key = r.record_key
    );


  update public.player_match_records r set minutes_played=least(coalesce(r.minutes_played,0),greatest(0,private.football_elapsed_minutes_v161(v_match)-coalesce(r.entered_minute,0))),
   appearance_confirmed=case when r.evidence_source in('lineup','team_sheet') then v_match.actual_kickoff_at is not null or lower(v_match.status) in('live','completed','finished','ended','closed') else r.appearance_confirmed end
  where r.match_id=p_match_id and r.evidence_source in('lineup','team_sheet','substitution');
  update public.player_match_records r set appearance=private.football_appearance_v161(r),appearance_confirmed=private.football_appearance_v161(r),minutes_played=case when private.football_appearance_v161(r) then r.minutes_played else 0 end where match_id=p_match_id and evidence_source<>'organizer_confirmation';
  
  update public.player_match_records r set minutes_played=(
   select floor(coalesce(sum(greatest(0,(x->>'to_second')::int-(x->>'from_second')::int)),0)/60)::int
   from jsonb_array_elements(private.football_player_stints_v163(p_match_id,r.tournament_player_id)) x
  ) where r.match_id=p_match_id and r.tournament_player_id is not null and r.evidence_source<>'organizer_confirmation'
    and exists(select 1 from public.match_lineup_players lp where lp.match_id=p_match_id and lp.tournament_player_id=r.tournament_player_id)
    and (r.appearance or r.appearance_confirmed);
  -- Aggregate totals, but write only when values differ.
  with s as (
    select tournament_player_id,
      count(distinct match_id) filter(where appearance_confirmed)::int appearances,
      coalesce(sum(goals),0)::int goals,
      coalesce(sum(assists),0)::int assists,
      coalesce(sum(yellow_cards),0)::int yellow_cards,
      coalesce(sum(red_cards),0)::int red_cards,
      round(avg(rating) filter(where appearance_confirmed),2) avg_rating
    from private.football_canonical_records_v161
    where tournament_player_id is not null and verification_status <> 'disputed'
    group by tournament_player_id
  )
  update public.tournament_players tp
  set goals=s.goals,assists=s.assists,yellow_cards=s.yellow_cards,red_cards=s.red_cards,
      appearances=s.appearances,avg_rating=coalesce(s.avg_rating,0)
  from s
  where tp.id=s.tournament_player_id
    and (tp.goals,tp.assists,tp.yellow_cards,tp.red_cards,tp.appearances,tp.avg_rating)
        is distinct from
        (s.goals,s.assists,s.yellow_cards,s.red_cards,s.appearances,coalesce(s.avg_rating,0));

  with s as (
    select profile_id,
      count(distinct match_id) filter(where appearance_confirmed)::int appearances,
      coalesce(sum(goals),0)::int goals,
      coalesce(sum(assists),0)::int assists,
      coalesce(sum(yellow_cards),0)::int yellow_cards,
      coalesce(sum(red_cards),0)::int red_cards,
      round(avg(rating) filter(where appearance_confirmed),2) avg_rating
    from private.football_canonical_records_v161
    where profile_id is not null and verification_status <> 'disputed'
    group by profile_id
  )
  update public.player_profiles pp
  set career_appearances=s.appearances,career_goals=s.goals,career_assists=s.assists,
      career_yellow_cards=s.yellow_cards,career_red_cards=s.red_cards,
      average_rating=s.avg_rating,updated_at=now()
  from s
  where pp.id=s.profile_id
    and (pp.career_appearances,pp.career_goals,pp.career_assists,
         pp.career_yellow_cards,pp.career_red_cards,pp.average_rating)
        is distinct from
        (s.appearances,s.goals,s.assists,s.yellow_cards,s.red_cards,s.avg_rating);
end;
$function$
;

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
  if lower(coalesce(m.status,'')) not in ('live','half time','halftime') then raise exception 'Match is not live'; end if;
  if coalesce(m.locked,false) then raise exception 'Match is locked'; end if;
  if p_team_id is not null and p_team_id not in (m.home_team_id,m.away_team_id) then raise exception 'Team is not part of this match'; end if;
  if et not in ('goal','penalty_goal','own_goal','penalty_miss','assist','yellow_card','red_card','second_yellow_red','suspension','red_card_rescinded','substitution','sub_on','sub_off','foul','foul_won','corner','injury','offside','var_review','goalkeeper_save','penalty_saved','shot','shot_on_target','shot_off_target','shot_blocked','big_chance_created','big_chance_missed','pass_completed','pass_failed','key_pass','progressive_pass','through_ball','long_pass_completed','cross_completed','dribble_completed','dribble_failed','carry','progressive_carry','ball_loss','recovery','tackle_won','tackle_lost','interception','clearance','block','duel_won','duel_lost','aerial_duel_won','aerial_duel_lost','touch_in_box','incident','goalkeeper_change') then raise exception 'Unsupported event type'; end if;
  if p_mutation_id is not null then select * into ev from public.match_events where match_id=p_match_id and mutation_id=p_mutation_id limit 1; if found then return jsonb_build_object('event',to_jsonb(ev),'idempotent_replay',true); end if; end if;
  if p_tournament_player_id is not null then select * into tp from public.tournament_players where id=p_tournament_player_id and tournament_id=m.tournament_id; end if;
  if p_related_tournament_player_id is not null then select * into rtp from public.tournament_players where id=p_related_tournament_player_id and tournament_id=m.tournament_id; end if;
  insert into public.match_events(id,match_id,tournament_id,season_id,competition_id,team_id,player_id,profile_id,player_name,event_type,minute,related_player_id,related_player_name,status,created_by,event_second,period,source_system,metadata,mutation_id,official_visibility) values(gen_random_uuid()::text,m.id,m.tournament_id,m.season_id,m.competition_id,p_team_id,coalesce(tp.id,p_tournament_player_id),tp.profile_id,coalesce(nullif(p_player_name,''),tp.display_name),et,greatest(coalesce(p_minute,0),0),coalesce(rtp.id,p_related_tournament_player_id),coalesce(nullif(p_related_player_name,''),rtp.display_name),'approved',auth.uid(),greatest(0,least(coalesce(p_second,0),59)),m.match_period,'SKOR_CORE_SIMPLE_V1',coalesce(p_metadata,'{}'::jsonb),p_mutation_id,'official') returning * into ev;
  if et='sub_on' and tp.id is not null then update public.match_lineup_players set subbed_in_minute=greatest(coalesce(p_minute,0),0),updated_at=now() where match_id=p_match_id and tournament_player_id=tp.id; elsif et='sub_off' and tp.id is not null then update public.match_lineup_players set subbed_out_minute=greatest(coalesce(p_minute,0),0),updated_at=now() where match_id=p_match_id and tournament_player_id=tp.id; end if;
  sc := private.phase5_recalculate_score(p_match_id); perform private.rebuild_player_match_records(p_match_id);
  update public.player_match_records set appearance=true,appearance_confirmed=true,minutes_played=greatest(coalesce(minutes_played,0),1),calculation_status='STALE',updated_at=now() where match_id=p_match_id and evidence_source='match_event' and private.football_appearance_v161(player_match_records);
  if m.tournament_id is not null then perform private.core_refresh_tournament_player_totals_v1(m.tournament_id); end if;
  return jsonb_build_object('event',to_jsonb(ev),'score',sc,'idempotent_replay',false);
exception when unique_violation then if p_mutation_id is not null then select * into ev from public.match_events where match_id=p_match_id and mutation_id=p_mutation_id limit 1; if found then return jsonb_build_object('event',to_jsonb(ev),'idempotent_replay',true); end if; end if; raise;
end;
$function$
;

CREATE OR REPLACE FUNCTION private.football_elapsed_minutes_v161(m matches)
 RETURNS integer
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
 select case when lower(coalesce(m.result_type,''))='walkover' or lower(coalesce(m.status,'')) in('scheduled','pending','upcoming','cancelled','postponed') then 0
 when lower(coalesce(m.status,'')) in('completed','finished','ended','closed','ft','full_time') then greatest(coalesce(m.match_minute,0),coalesce(m.period_duration_minutes,45)*coalesce(m.regulation_periods,2))
 else greatest(0,coalesce(m.match_minute,0)+case when m.match_clock_running and m.match_clock_anchor_at is not null then greatest(0,floor(extract(epoch from(now()-m.match_clock_anchor_at))/60)::int) else 0 end) end;
$function$
;

CREATE OR REPLACE FUNCTION private.football_player_stints_v163(p_match_id text, p_player_id text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare m public.matches%rowtype; lp public.match_lineup_players%rowtype; e record; active boolean; start_at int; finish_at int; at_second int; intervals jsonb:='[]';
begin
 select * into m from public.matches where id=p_match_id;
 select * into lp from public.match_lineup_players where match_id=p_match_id and p_player_id in(tournament_player_id,player_id,id) limit 1;
 if lp.id is null or lower(coalesce(m.result_type,''))='walkover' then return intervals;end if;
 finish_at:=private.football_elapsed_minutes_v161(m)*60+coalesce(m.match_clock_second,0);
 active:=coalesce(lp.is_starting,false);start_at:=0;
 for e in select * from public.match_events where match_id=p_match_id and private.event_is_verified(status) and upper(coalesce(period,'')) not in('PENALTY_SHOOTOUT','PENALTIES')
 and (player_id=p_player_id or related_player_id=p_player_id or metadata->>'player_on_id'=p_player_id or metadata->>'player_off_id'=p_player_id)
 order by minute,coalesce(event_second,0),created_at,id loop
  at_second:=least(finish_at,greatest(0,e.minute*60+coalesce(e.event_second,0)));
  if (e.event_type in('red_card','second_yellow_red','second_yellow','sub_off') and e.player_id=p_player_id) or (e.event_type='substitution' and coalesce(e.metadata->>'player_off_id',e.related_player_id)=p_player_id) then
   if active then intervals:=intervals||jsonb_build_array(jsonb_build_object('from_second',start_at,'to_second',at_second));active:=false;end if;
  elsif (e.event_type='sub_on' and e.player_id=p_player_id) or (e.event_type='substitution' and coalesce(e.metadata->>'player_on_id',e.player_id)=p_player_id) then
   if not active then start_at:=at_second;active:=true;end if;
  end if;
 end loop;
 if active and finish_at>=start_at then intervals:=intervals||jsonb_build_array(jsonb_build_object('from_second',start_at,'to_second',finish_at));end if;
 -- Legacy sheets can record a simple substitution without a paired event.
 if intervals='[]'::jsonb and lp.subbed_in_minute is not null then intervals:=jsonb_build_array(jsonb_build_object('from_second',lp.subbed_in_minute*60,'to_second',least(finish_at,coalesce(lp.subbed_out_minute*60,finish_at))));end if;
 return intervals;
end $function$
;

CREATE OR REPLACE FUNCTION private.football_goalkeeper_stints_v163(p_match_id text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare m public.matches%rowtype; tid text; keeper text; e record; start_at int; stop_at int; finish_at int; intervals jsonb:='[]'; next_keeper text; goals int;
begin
 select * into m from public.matches where id=p_match_id;
 if m.id is null or m.waug_event_id is not null or lower(coalesce(m.result_type,''))='walkover' then return intervals;end if;
 finish_at:=private.football_elapsed_minutes_v161(m)*60+coalesce(m.match_clock_second,0);
 foreach tid in array array[m.home_team_id,m.away_team_id] loop
  keeper:=null;start_at:=0;
  if (select count(*) from public.match_lineup_players where match_id=m.id and team_id=tid and is_starting and (is_goalkeeper or lower(position) in('gk','goalkeeper','keeper'))) =1 then
   select coalesce(tournament_player_id,player_id,id) into keeper from public.match_lineup_players where match_id=m.id and team_id=tid and is_starting and (is_goalkeeper or lower(position) in('gk','goalkeeper','keeper')) limit 1;
  end if;
  for e in select * from public.match_events where match_id=m.id and team_id=tid and private.event_is_verified(status) and upper(coalesce(period,'')) not in('PENALTIES','PENALTY_SHOOTOUT') and event_type in('substitution','sub_off','goalkeeper_change','red_card','second_yellow_red','second_yellow')
  order by minute,coalesce(event_second,0),created_at,id loop
   next_keeper:=keeper;
   if e.event_type='goalkeeper_change' then next_keeper:=e.player_id;
   elsif e.event_type='substitution' and coalesce(e.metadata->>'player_off_id',e.related_player_id)=keeper then next_keeper:=coalesce(e.metadata->>'player_on_id',e.player_id);
   elsif e.event_type in('sub_off','red_card','second_yellow_red','second_yellow') and e.player_id=keeper then next_keeper:=null;
   end if;
   if next_keeper is distinct from keeper then
    stop_at:=least(finish_at,greatest(start_at,e.minute*60+coalesce(e.event_second,0)));
    if keeper is not null and stop_at>start_at then intervals:=intervals||jsonb_build_array(jsonb_build_object('team_id',tid,'player_id',keeper,'from_second',start_at,'to_second',stop_at));end if;
    keeper:=next_keeper;start_at:=stop_at;
   end if;
  end loop;
  if keeper is not null and finish_at>start_at then intervals:=intervals||jsonb_build_array(jsonb_build_object('team_id',tid,'player_id',keeper,'from_second',start_at,'to_second',finish_at));end if;
 end loop;
 select coalesce(jsonb_agg(s.value||jsonb_build_object('goals_conceded',(
 select count(*) from public.match_events g where g.match_id=m.id and g.event_type in('goal','penalty_goal','own_goal') and private.event_is_verified(g.status) and upper(coalesce(g.period,'')) not in('PENALTIES','PENALTY_SHOOTOUT')
 and ((g.event_type='own_goal' and g.team_id=s.value->>'team_id') or (g.event_type<>'own_goal' and g.team_id is distinct from s.value->>'team_id'))
 and g.minute*60+coalesce(g.event_second,0)>=(s.value->>'from_second')::int
 and (g.minute*60+coalesce(g.event_second,0)<(s.value->>'to_second')::int or ((s.value->>'to_second')::int=finish_at and g.minute*60+coalesce(g.event_second,0)=finish_at))
 ))),'[]') into intervals from jsonb_array_elements(intervals) s;
 return intervals;
end $function$
;

CREATE OR REPLACE FUNCTION private.football_rules_v161(p_tournament_id text, p_rules jsonb DEFAULT NULL::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare r private.football_match_rules_v161%rowtype;
begin
 if auth.uid() is null or not private.can_manage_tournament(p_tournament_id) then raise exception 'Tournament organizer permission required';end if;
 if exists(select 1 from public.tournaments where id=p_tournament_id and lower(coalesce(nullif(sport,''),'football'))<>'football') then raise exception 'These match controls apply to 11-a-side football';end if;
 if p_rules is not null then
  if (coalesce((p_rules->>'return_substitutions')::boolean,false) or coalesce((p_rules->>'concussion_substitutions')::boolean,false)) and length(trim(coalesce(p_rules->>'protocol_approval_reference','')))<8 then raise exception 'Record the relevant association/competition protocol approval before enabling special substitutions';end if;
  insert into private.football_match_rules_v161(tournament_id,max_substitutions,max_windows,max_named_substitutes,extra_time_substitutes,strict_lineup,updated_by)
  values(p_tournament_id,(p_rules->>'max_substitutions')::int,(p_rules->>'max_windows')::int,(p_rules->>'max_named_substitutes')::int,(p_rules->>'extra_time_substitutes')::int,coalesce((p_rules->>'strict_lineup')::boolean,true),auth.uid())
  on conflict(tournament_id) do update set max_substitutions=excluded.max_substitutions,max_windows=excluded.max_windows,max_named_substitutes=excluded.max_named_substitutes,extra_time_substitutes=excluded.extra_time_substitutes,strict_lineup=excluded.strict_lineup,updated_by=auth.uid(),updated_at=now();
  update private.football_match_rules_v161 set return_substitutions=coalesce((p_rules->>'return_substitutions')::boolean,false),concussion_substitutions=coalesce((p_rules->>'concussion_substitutions')::boolean,false),protocol_approval_reference=nullif(trim(p_rules->>'protocol_approval_reference'),'') where tournament_id=p_tournament_id;
 end if;
 select * into r from private.football_match_rules_v161 where tournament_id=p_tournament_id;
 return case when found then to_jsonb(r)||jsonb_build_object('configured',true) else jsonb_build_object('configured',false) end;
end $function$
;

CREATE OR REPLACE FUNCTION private.football_event_rules_v161()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare m public.matches%rowtype; onid text; offid text; onp public.match_lineup_players%rowtype; offp public.match_lineup_players%rowtype; total int; windows int; allowed int; wid text; prior int; shootout boolean; protocol text; return_ok boolean; otherteam text;
begin
 select * into m from public.matches where id=new.match_id for update;
 if not found or m.waug_event_id is not null or lower(coalesce(nullif(m.sport,''),(select nullif(sport,'') from public.tournaments where id=m.tournament_id),'football'))<>'football' then return new;end if;
 if not private.event_is_verified(new.status) then return new;end if;
 if new.player_id is not null and exists(select 1 from public.tournament_players where id=new.player_id and (tournament_id is distinct from m.tournament_id or team_id is distinct from new.team_id)) then raise exception 'Player does not belong to this team and tournament';end if;
 if new.player_id is not null and exists(select 1 from public.match_events where match_id=m.id and private.event_is_verified(status) and metadata->>'substitution_protocol'='concussion' and metadata->>'player_off_id'=new.player_id) and lower(new.event_type) not in('yellow_card','red_card','incident') then raise exception 'Concussion-replaced player cannot take further part';end if;
 shootout:=upper(coalesce(new.period,'')) in ('PENALTY_SHOOTOUT','PENALTIES');
 if lower(new.event_type)='yellow_card' and new.player_id is not null then
  select count(*) into prior from public.match_events where match_id=new.match_id and player_id=new.player_id and private.event_is_verified(status) and lower(event_type)='yellow_card' and (upper(coalesce(period,'')) in ('PENALTY_SHOOTOUT','PENALTIES'))=shootout;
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
end $function$
;

CREATE OR REPLACE FUNCTION private.football_substitution_apply_v161()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
 if new.event_type in('red_card','second_yellow_red','second_yellow') and private.event_is_verified(new.status) then
 update public.match_player_participation set state='SENT_OFF',sent_off_minute=new.minute,exited_minute=new.minute,exited_second=new.event_second,updated_at=now() where match_id=new.match_id and new.player_id in(player_id,tournament_player_id,lineup_player_id);
 update public.match_lineup_players set subbed_out_minute=new.minute where match_id=new.match_id and team_id=new.team_id and new.player_id in(tournament_player_id,player_id,id) and (is_starting or subbed_in_minute is not null);
 end if;
 if new.event_type<>'substitution' or not private.event_is_verified(new.status) or new.metadata->>'player_on_id' is null then return new;end if;
 update public.match_lineup_players set subbed_out_minute=new.minute where match_id=new.match_id and team_id=new.team_id and new.metadata->>'player_off_id' in(tournament_player_id,player_id,id);
 update public.match_lineup_players set subbed_in_minute=new.minute,subbed_out_minute=null where match_id=new.match_id and team_id=new.team_id and new.metadata->>'player_on_id' in(tournament_player_id,player_id,id);
 update public.match_player_participation set state='SUBSTITUTED_OFF',exited_minute=new.minute,exited_second=new.event_second,updated_at=now() where match_id=new.match_id and team_id=new.team_id and new.metadata->>'player_off_id' in(tournament_player_id,player_id,lineup_player_id);
 update public.match_player_participation set state='ACTIVE',appearance_confirmed=true,entered_minute=new.minute,entered_second=new.event_second,updated_at=now() where match_id=new.match_id and team_id=new.team_id and new.metadata->>'player_on_id' in(tournament_player_id,player_id,lineup_player_id);
 return new;
end $function$
;

CREATE OR REPLACE FUNCTION private.football_detail_report_v163(p_match_id text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare result jsonb; keepers jsonb; m public.matches%rowtype;
begin
 if auth.uid() is null or not (private.phase6_can_read_analysis(p_match_id) or exists(select 1 from public.matches x where x.id=p_match_id and private.phase4_can_generate_document(x.tournament_id,x.id))) then raise exception 'Match analysis permission required';end if;
 select * into m from public.matches where id=p_match_id;
 if m.id is null or m.waug_event_id is not null or lower(coalesce(nullif(m.sport,''),(select sport from public.tournaments where id=m.tournament_id),'football'))<>'football' then raise exception 'Football match required';end if;
 if lower(coalesce(m.result_type,''))='walkover' then return jsonb_build_object('status','NOT_PLAYED','players','[]'::jsonb,'goalkeepers','[]'::jsonb);end if;
 with actions as(select * from public.match_analysis_events where match_id=p_match_id and deleted_at is null and not duplicate_suspected and upper(coalesce(period,'')) not in('PENALTIES','PENALTY_SHOOTOUT')),
 metrics as(select team_id,coalesce(tournament_player_id,player_id) player_id,count(*) recorded_actions,
 count(*) filter(where event_type='SHOT') shots,
 count(*) filter(where event_type='SHOT' and outcome in('GOAL','SAVED')) shots_on_target,
 count(*) filter(where event_type='SHOT' and outcome='OFF_TARGET') shots_off_target,
 count(*) filter(where event_type='SHOT' and outcome='BLOCKED') shots_blocked,
 count(*) filter(where event_type='SHOT' and outcome='WOODWORK') shots_woodwork,
 count(*) filter(where event_type='PASS') passes_attempted,
 count(*) filter(where event_type='PASS' and outcome='COMPLETED') passes_completed,
 round(100.0*count(*) filter(where event_type='PASS' and outcome='COMPLETED')/nullif(count(*) filter(where event_type='PASS'),0),1) pass_accuracy,
 count(*) filter(where event_type='PASS' and 'KEY_PASS'=any(qualifiers)) key_passes,
 count(*) filter(where event_type='PASS' and 'PROGRESSIVE'=any(qualifiers)) progressive_passes,
 count(*) filter(where event_type='PASS' and 'THROUGH_BALL'=any(qualifiers)) through_balls,
 count(*) filter(where event_type='CROSS') crosses_attempted,
 count(*) filter(where event_type='CROSS' and outcome='COMPLETED') crosses_completed,
 count(*) filter(where event_type='DRIBBLE') dribbles_attempted,
 count(*) filter(where event_type='DRIBBLE' and outcome='SUCCESSFUL') dribbles_completed,
 count(*) filter(where event_type='TACKLE') tackles,
 count(*) filter(where event_type='TACKLE' and outcome='WON') tackles_won,
 count(*) filter(where event_type='INTERCEPTION') interceptions,
 count(*) filter(where event_type='CLEARANCE') clearances,
 count(*) filter(where event_type in('BLOCK','BLOCKED_SHOT')) blocks,
 count(*) filter(where event_type in('RECOVERY','BALL_WON')) recoveries,
 count(*) filter(where event_type='GROUND_DUEL' and outcome='WON') ground_duels_won,
 count(*) filter(where event_type='AERIAL_DUEL' and outcome='WON') aerial_duels_won,
 count(*) filter(where event_type='SAVE') saves,
 count(*) filter(where event_type='PRESSURE') pressures,
 count(*) filter(where event_type='PRESSURE' and outcome='SUCCESSFUL') successful_pressures,
 count(*) filter(where event_type='ERROR') errors
 from actions group by team_id,coalesce(tournament_player_id,player_id))
 select coalesce(jsonb_agg((select jsonb_object_agg(k,case when v='0'::jsonb then 'null'::jsonb else v end) from jsonb_each(to_jsonb(x)) j(k,v))||jsonb_build_object('shots_on_target',case when x.shots>0 then x.shots_on_target end,'shots_off_target',case when x.shots>0 then x.shots_off_target end,'shots_blocked',case when x.shots>0 then x.shots_blocked end,'shots_woodwork',case when x.shots>0 then x.shots_woodwork end,'passes_completed',case when x.passes_attempted>0 then x.passes_completed end,'pass_accuracy',x.pass_accuracy,'crosses_completed',case when x.crosses_attempted>0 then x.crosses_completed end,'dribbles_completed',case when x.dribbles_attempted>0 then x.dribbles_completed end,'tackles_won',case when x.tackles>0 then x.tackles_won end,'successful_pressures',case when x.pressures>0 then x.successful_pressures end,'player_name',coalesce(tp.display_name,x.player_id),'stints',private.football_player_stints_v163(p_match_id,x.player_id)) order by x.team_id,tp.display_name),'[]') into result from metrics x left join public.tournament_players tp on tp.id=x.player_id;
 keepers:=private.football_goalkeeper_stints_v163(p_match_id);
 select coalesce(jsonb_agg(s.value||jsonb_build_object('player_name',coalesce(tp.display_name,s.value->>'player_id'))),'[]') into keepers from jsonb_array_elements(keepers) s left join public.tournament_players tp on tp.id=s.value->>'player_id';
 return jsonb_build_object('status','CURRENT','coverage_level','RECORDED_ACTIONS','provisional',true,'players',result,'goalkeepers',keepers,'excluded_duplicate_suspects',(select count(*) from public.match_analysis_events where match_id=p_match_id and deleted_at is null and duplicate_suspected),'explanation','Recorded actions only. Unrecorded actions are unknown. Analyst observations do not change official goals, cards or published statistics.');
end $function$
;

CREATE OR REPLACE FUNCTION public.football_detail_report_v163(p_match_id text)
 RETURNS jsonb
 LANGUAGE sql
 SET search_path TO ''
AS $function$select private.football_detail_report_v163(p_match_id);$function$
;
revoke all on function private.football_player_stints_v163(text,text),private.football_goalkeeper_stints_v163(text) from public,anon,authenticated;
revoke all on function private.football_detail_report_v163(text),public.football_detail_report_v163(text) from public,anon;
grant execute on function private.football_detail_report_v163(text),public.football_detail_report_v163(text) to authenticated;
