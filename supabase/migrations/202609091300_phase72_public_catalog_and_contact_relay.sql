begin;

-- Public sports records are exposed through an explicit field contract. The
-- underlying operational tables retain private contact, payment and ownership
-- fields and are no longer readable wholesale by browser roles.
create or replace function public.get_public_sports_catalog(
  p_entity text,
  p_filters jsonb default '{}'::jsonb,
  p_limit integer default 100
) returns jsonb
language plpgsql security definer set search_path='' stable as $$
declare
  v_limit integer := least(greatest(coalesce(p_limit,100),1),5000);
  v_result jsonb;
begin
  case lower(coalesce(p_entity,''))
    when 'clubs' then
      select coalesce(jsonb_agg(to_jsonb(x)),'[]'::jsonb) into v_result from (
        select id,name,slug,logo_url,city,state,home_ground,description,
          institution_name,institution_type,department,manager_name,captain_name,
          founded_year,total_matches,total_wins,total_draws,total_losses,
          total_goals_scored,total_goals_conceded,total_trophies,total_seasons,
          all_time_points,website_url,primary_color,secondary_color,country_code,
          claim_status,is_public,updated_at
        from public.clubs
        where is_public=true
          and (nullif(p_filters->>'id','') is null or id=p_filters->>'id')
          and (nullif(p_filters->>'slug','') is null or slug=p_filters->>'slug')
        order by name limit v_limit
      ) x;
    when 'competitions' then
      select coalesce(jsonb_agg(to_jsonb(x)),'[]'::jsonb) into v_result from (
        select id,name,slug,sport,description,logo_url,banner_url,accent_color,
          status,total_seasons,total_teams,total_matches,total_goals,current_season_id,
          founded_year,location_city,location_state,seo_title,seo_description,
          share_image_url,organizer_name,venue_name,rules,country_code,is_public,updated_at
        from public.competitions
        where is_public=true
          and (nullif(p_filters->>'id','') is null or id=p_filters->>'id')
          and (nullif(p_filters->>'slug','') is null or slug=p_filters->>'slug')
        order by name limit v_limit
      ) x;
    when 'tournaments' then
      select coalesce(jsonb_agg(to_jsonb(x)),'[]'::jsonb) into v_result from (
        select id,competition_id,season_id,name,slug,sport,status,tournament_type,
          max_teams,registration_fee,victory_points,draw_points,defeat_points,
          start_date,end_date,logo_url,banner_url,description,is_public,
          registration_open,champion_team_id,champion_team_name,top_scorer_name,
          top_scorer_goals,runner_up_team_name,third_place_team_name,ranking_criteria,
          ranking_categories,date_format,name_format,location_city,location_state,
          organizer_name,accent_color,rules,awards,allow_fan_posts,allow_comments,
          regulation_periods,period_duration_minutes,extra_time_enabled,
          extra_time_period_minutes,max_players_per_team,min_players_per_team,
          country_code,updated_at
        from public.tournaments
        where is_public=true
          and (nullif(p_filters->>'id','') is null or id=p_filters->>'id')
          and (nullif(p_filters->>'slug','') is null or slug=p_filters->>'slug')
          and (nullif(p_filters->>'competition_id','') is null or competition_id=p_filters->>'competition_id')
        order by start_date desc nulls last limit v_limit
      ) x;
    when 'teams' then
      select coalesce(jsonb_agg(to_jsonb(x)),'[]'::jsonb) into v_result from (
        select id,name,tournament_id,season_id,competition_id,club_id,logo_url,
          home_color,registration_status,is_permanent,home_town,team_colours
        from public.teams
        where (nullif(p_filters->>'id','') is null or id=p_filters->>'id')
          and (nullif(p_filters->>'club_id','') is null or club_id=p_filters->>'club_id')
          and (nullif(p_filters->>'tournament_id','') is null or tournament_id=p_filters->>'tournament_id')
        order by name limit v_limit
      ) x;
    when 'player_profiles' then
      select coalesce(jsonb_agg(to_jsonb(x)),'[]'::jsonb) into v_result from (
        select id,full_name,nickname,primary_position,secondary_position,nationality,
          nationality_flag,age,height,weight,preferred_foot,jersey_number,current_team,
          photo_url,cover_url,availability,bio,instagram,tiktok,twitter,facebook,
          youtube_url,tiktok_url,instagram_url,pace,passing,shooting,dribbling,strength,
          defending,vision,stamina,motm_awards,average_rating,is_public,career_goals,
          career_assists,career_yellow_cards,career_red_cards,career_own_goals,
          career_appearances,public_slug,verification_status,open_to_trials,
          open_to_transfer,scouting_visibility,seo_title,seo_description,
          nationality_country_code,updated_at
        from public.player_profiles
        where is_public=true
          and (nullif(p_filters->>'id','') is null or id=p_filters->>'id')
          and (nullif(p_filters->>'slug','') is null or public_slug=p_filters->>'slug')
        order by full_name limit v_limit
      ) x;
    when 'players' then
      select coalesce(jsonb_agg(to_jsonb(x)),'[]'::jsonb) into v_result from (
        select id,display_name,photo_url,position,jersey_number,nationality,bio,
          is_verified,profile_id,updated_at from public.players
        where (nullif(p_filters->>'id','') is null or id=p_filters->>'id')
        order by display_name limit v_limit
      ) x;
    when 'team_players' then
      select coalesce(jsonb_agg(to_jsonb(x)),'[]'::jsonb) into v_result from (
        select id,team_id,club_id,player_id,profile_id,display_name,photo_url,position,
          jersey_number,status,source,joined_date,released_date,goals,assists,
          appearances,yellow_cards,red_cards,season_id,tournament_id,competition_id,
          activated_date from public.team_players
        where (nullif(p_filters->>'team_id','') is null or team_id=p_filters->>'team_id')
          and (nullif(p_filters->>'club_id','') is null or club_id=p_filters->>'club_id')
        order by display_name limit v_limit
      ) x;
    when 'tournament_players' then
      select coalesce(jsonb_agg(to_jsonb(x)),'[]'::jsonb) into v_result from (
        select id,tournament_id,season_id,team_id,profile_id,display_name,jersey_number,
          position,goals,assists,yellow_cards,red_cards,own_goals,appearances,height_cm,
          dominant_hand,nationality,motm_awards,photo_url,avg_rating,rating_count,
          clean_sheets,goalkeeper_saves,penalties_scored,penalties_missed,sport_person_id,
          club_id,competition_id,status,registration_status,source,transferred_out_at,
          transferred_to_club_id,transfer_effective_at
        from public.tournament_players
        where (nullif(p_filters->>'id','') is null or id=p_filters->>'id')
          and (nullif(p_filters->>'team_id','') is null or team_id=p_filters->>'team_id')
          and (nullif(p_filters->>'tournament_id','') is null or tournament_id=p_filters->>'tournament_id')
        order by goals desc nulls last,display_name limit v_limit
      ) x;
    when 'team_registrations' then
      select coalesce(jsonb_agg(to_jsonb(x)),'[]'::jsonb) into v_result from (
        select id,club_id,team_id,tournament_id,season_id,competition_id,display_name,
          registration_status,matches_played,wins,draws,losses,goals_scored,
          goals_conceded,points,team_name,club_name,tournament_name,competition_name,
          season_year,is_champion,position,is_runner_up,status,description,updated_at
        from public.team_registrations
        where lower(coalesce(registration_status,status,'')) in ('approved','confirmed','active','completed')
          and (nullif(p_filters->>'club_id','') is null or club_id=p_filters->>'club_id')
          and (nullif(p_filters->>'tournament_id','') is null or tournament_id=p_filters->>'tournament_id')
          and (nullif(p_filters->>'competition_id','') is null or competition_id=p_filters->>'competition_id')
        order by updated_at desc limit v_limit
      ) x;
    when 'club_season_memberships' then
      select coalesce(jsonb_agg(to_jsonb(x)),'[]'::jsonb) into v_result from (
        select id,club_id,season_id,competition_id,status,team_id,description,created_at,updated_at
        from public.club_season_memberships where lower(coalesce(status,'')) in ('approved','active','completed')
          and (nullif(p_filters->>'club_id','') is null or club_id=p_filters->>'club_id')
          and (nullif(p_filters->>'competition_id','') is null or competition_id=p_filters->>'competition_id')
        order by updated_at desc limit v_limit
      ) x;
    when 'athletics_registrations' then
      select coalesce(jsonb_agg(to_jsonb(x)),'[]'::jsonb) into v_result from (
        select id,tournament_id,athlete_name,gender,photo_url,team_id,team_name,bib_number,
          profile_id,event_ids,entry_marks,registration_status,description
        from public.athletics_registrations
        where lower(coalesce(registration_status,'')) in ('approved','confirmed','active')
          and (nullif(p_filters->>'tournament_id','') is null or tournament_id=p_filters->>'tournament_id')
        order by athlete_name limit v_limit
      ) x;
    when 'referee_profiles' then
      select coalesce(jsonb_agg(to_jsonb(x)),'[]'::jsonb) into v_result from (
        select id,full_name,photo_url,nationality,nationality_flag,badge_level,
          years_experience,sports,location_city,location_state,bio,availability,
          is_verified,is_public,tournaments_officiated,association,matches_officiated,
          centre_matches,assistant_matches,fourth_official_matches,finals_officiated,
          organizer_rating,rating_count,skor_rating,ranking_points
        from public.referee_profiles where is_public=true
        order by ranking_points desc nulls last,full_name limit v_limit
      ) x;
    when 'single_match_events' then
      select coalesce(jsonb_agg(to_jsonb(x)),'[]'::jsonb) into v_result from (
        select id,event_name,event_slug,event_type,sport,home_team_id,home_team_name,
          home_team_badge_url,home_team_color,away_team_id,away_team_name,
          away_team_badge_url,away_team_color,venue_name,venue_city,venue_state,
          venue_country,kickoff_datetime,banner_url,poster_url,description,hashtags,
          ticket_link,livestream_link,organizer_name,accent_color,status,is_public,
          allow_fan_comments,allow_fan_media,predict_score_enabled,mvp_voting_enabled,
          match_id,home_score,away_score,went_to_et,went_to_pens,home_score_pens,
          away_score_pens,man_of_match_name,man_of_match_player_id,post_match_report,
          total_views,follower_count,source_type,country_code,updated_at
        from public.single_match_events where is_public=true
          and (nullif(p_filters->>'id','') is null or id=p_filters->>'id')
          and (nullif(p_filters->>'slug','') is null or event_slug=p_filters->>'slug')
        order by kickoff_datetime desc nulls last limit v_limit
      ) x;
    else raise exception 'Unsupported public entity';
  end case;
  return coalesce(v_result,'[]'::jsonb);
end; $$;

revoke all on function public.get_public_sports_catalog(text,jsonb,integer) from public;
grant execute on function public.get_public_sports_catalog(text,jsonb,integer) to anon,authenticated,service_role;

-- A contact relay stores a message without disclosing the destination contact
-- details to the sender. Delivery workers read the queue with service_role.
create table if not exists public.public_contact_requests (
  id uuid primary key default gen_random_uuid(),
  target_type text not null check (target_type in ('club','player','competition','tournament','single_match','sponsor')),
  target_id text not null,
  sender_user_id uuid,
  sender_name text not null check (char_length(sender_name) between 2 and 120),
  sender_email text not null check (char_length(sender_email) between 5 and 254),
  sender_phone text,
  subject text not null check (char_length(subject) between 2 and 160),
  message text not null check (char_length(message) between 10 and 3000),
  consent_to_contact boolean not null default false,
  status text not null default 'pending' check (status in ('pending','delivered','failed','closed','spam')),
  delivery_attempts integer not null default 0,
  delivered_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.public_contact_requests enable row level security;
revoke all on table public.public_contact_requests from anon,authenticated;
grant select on table public.public_contact_requests to authenticated;

create index if not exists public_contact_requests_sender_created_idx
  on public.public_contact_requests(sender_user_id,created_at desc);
create index if not exists public_contact_requests_delivery_idx
  on public.public_contact_requests(status,created_at) where status='pending';

drop policy if exists public_contact_requests_own_read on public.public_contact_requests;
create policy public_contact_requests_own_read on public.public_contact_requests
  for select to authenticated using (sender_user_id=(select auth.uid()) or (select private.current_user_is_admin()));

create or replace function public.submit_public_contact_request(
  p_target_type text,p_target_id text,p_sender_name text,p_sender_email text,
  p_sender_phone text,p_subject text,p_message text,p_consent_to_contact boolean
) returns uuid language plpgsql security definer set search_path='' volatile as $$
declare v_id uuid; v_exists boolean; v_uid uuid := auth.uid();
begin
  if p_consent_to_contact is not true then raise exception 'Contact consent is required'; end if;
  if char_length(btrim(coalesce(p_sender_name,''))) not between 2 and 120 then raise exception 'Invalid sender name'; end if;
  if char_length(btrim(coalesce(p_sender_email,''))) not between 5 and 254 or position('@' in p_sender_email)=0 then raise exception 'Invalid sender email'; end if;
  if char_length(btrim(coalesce(p_subject,''))) not between 2 and 160 then raise exception 'Invalid subject'; end if;
  if char_length(btrim(coalesce(p_message,''))) not between 10 and 3000 then raise exception 'Invalid message'; end if;
  if p_target_type not in ('club','player','competition','tournament','single_match','sponsor') then raise exception 'Invalid target type'; end if;
  execute case p_target_type
    when 'club' then 'select exists(select 1 from public.clubs where id=$1 and is_public=true)'
    when 'player' then 'select exists(select 1 from public.player_profiles where id=$1 and is_public=true)'
    when 'competition' then 'select exists(select 1 from public.competitions where id=$1 and is_public=true)'
    when 'tournament' then 'select exists(select 1 from public.tournaments where id=$1 and is_public=true)'
    when 'single_match' then 'select exists(select 1 from public.single_match_events where id=$1 and is_public=true)'
    else 'select exists(select 1 from public.tournament_sponsors where id=$1 and is_active=true)'
  end into v_exists using p_target_id;
  if not coalesce(v_exists,false) then raise exception 'Contact target not found'; end if;
  if exists(select 1 from public.public_contact_requests where lower(sender_email)=lower(btrim(p_sender_email)) and created_at>now()-interval '60 seconds') then
    raise exception 'Please wait before sending another message';
  end if;
  insert into public.public_contact_requests(target_type,target_id,sender_user_id,sender_name,sender_email,sender_phone,subject,message,consent_to_contact)
  values(p_target_type,p_target_id,v_uid,btrim(p_sender_name),lower(btrim(p_sender_email)),nullif(btrim(coalesce(p_sender_phone,'')),''),btrim(p_subject),btrim(p_message),true)
  returning id into v_id;
  return v_id;
end; $$;
revoke all on function public.submit_public_contact_request(text,text,text,text,text,text,text,boolean) from public;
grant execute on function public.submit_public_contact_request(text,text,text,text,text,text,text,boolean) to anon,authenticated,service_role;

-- Remove unconditional base-table reads. Explicit authenticated policies keep
-- owners and competition operators functional in their consoles.
do $block$ declare t text; begin
  foreach t in array array['athletics_registrations','club_season_memberships','clubs','competitions','player_profiles','players','profiles','referee_profiles','single_match_events','team_players','team_registrations','teams','tournament_players','tournaments'] loop
    execute format('drop policy if exists %I on public.%I',t||'_public_read',t);
    execute format('revoke select on public.%I from anon',t);
  end loop;
end $block$;

create policy clubs_authorized_read on public.clubs for select to authenticated using (private.can_manage_club(id) or (select private.current_user_is_admin()));
create policy competitions_authorized_read on public.competitions for select to authenticated using (private.can_manage_competition(id) or (select private.current_user_is_admin()));
create policy tournaments_authorized_read on public.tournaments for select to authenticated using (private.can_manage_tournament(id) or (select private.current_user_is_admin()));
create policy teams_authorized_read on public.teams for select to authenticated using (private.can_manage_team(id) or private.can_manage_tournament(tournament_id) or (select private.current_user_is_admin()));
create policy player_profiles_authorized_read on public.player_profiles for select to authenticated using (user_id=(select auth.uid())::text or (select private.current_user_is_admin()));
create policy players_authorized_read on public.players for select to authenticated using (user_id=(select auth.uid())::text or (select private.current_user_is_admin()));
create policy profiles_authorized_read on public.profiles for select to authenticated using (user_id=(select auth.uid())::text or (select private.current_user_is_admin()));
create policy referee_profiles_authorized_read on public.referee_profiles for select to authenticated using (user_id=(select auth.uid())::text or (select private.current_user_is_admin()));
create policy single_match_events_authorized_read on public.single_match_events for select to authenticated using (private.can_manage_single_match(id) or (select private.current_user_is_admin()));
create policy team_players_authorized_read on public.team_players for select to authenticated using (user_id=(select auth.uid())::text or private.can_manage_team(team_id) or private.can_manage_club(club_id) or (select private.current_user_is_admin()));
create policy tournament_players_authorized_read on public.tournament_players for select to authenticated using (claimed_by_user_id=(select auth.uid()) or user_id=(select auth.uid())::text or private.can_manage_team(team_id) or private.can_manage_tournament(tournament_id) or (select private.current_user_is_admin()));
create policy team_registrations_authorized_read on public.team_registrations for select to authenticated using (manager_user_id=(select auth.uid())::text or private.can_manage_team(team_id) or private.can_manage_club(club_id) or private.can_manage_tournament(tournament_id) or (select private.current_user_is_admin()));
create policy club_season_memberships_authorized_read on public.club_season_memberships for select to authenticated using (private.can_manage_club(club_id) or private.can_manage_competition(competition_id) or (select private.current_user_is_admin()));
create policy athletics_registrations_authorized_read on public.athletics_registrations for select to authenticated using (created_by=(select auth.uid()) or private.can_manage_tournament(tournament_id) or (select private.current_user_is_admin()));

commit;
