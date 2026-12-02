alter table public.teams add column if not exists player_reg_reopen_until timestamptz;
-- This narrow authenticated API owns profile + tournament registration atomically.
-- No caller-supplied user ID, profile ID, verification flag or email is trusted.
create or replace function private.register_my_team_player_v151(
  p_team_id text, p_tournament_id text, p_name text, p_position text, p_phone text,
  p_jersey integer default null, p_photo_url text default null, p_nickname text default null
) returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_uid uuid := auth.uid();
  v_email text;
  v_team public.teams%rowtype;
  v_tournament public.tournaments%rowtype;
  v_profile public.player_profiles%rowtype;
  v_player public.tournament_players%rowtype;
  v_lock text;
  v_limit integer;
  v_new_profile boolean := false;
  v_photo text := nullif(trim(p_photo_url),'');
begin
  if v_uid is null then raise exception 'Sign in to finish your registration.' using errcode='42501'; end if;
  select lower(email) into v_email from auth.users where id=v_uid and email_confirmed_at is not null and not coalesce(is_anonymous,false);
  if coalesce(v_email,'')='' then raise exception 'Verify your email to finish registration.' using errcode='42501'; end if;
  if length(trim(coalesce(p_name,''))) not between 2 and 160 or length(trim(coalesce(p_position,''))) not between 1 and 80 or length(trim(coalesce(p_phone,''))) not between 5 and 50 then raise exception 'Enter your name, position and WhatsApp number.'; end if;
  if p_jersey is not null and (p_jersey<0 or p_jersey>999) then raise exception 'Invalid shirt number.'; end if;
  if length(coalesce(p_nickname,''))>120 or length(coalesce(v_photo,''))>1500 then raise exception 'Some registration details are too long.'; end if;
  perform pg_advisory_xact_lock(hashtextextended('self-registration:'||v_uid::text,0));
  -- Serialize capacity and shirt allocation, including parallel retries.
  select * into v_team from public.teams where id=p_team_id for update;
  if not found or v_team.tournament_id is distinct from p_tournament_id then raise exception 'This team invitation is invalid.'; end if;
  select * into v_tournament from public.tournaments where id=v_team.tournament_id;
  if not found then raise exception 'Tournament not found.'; end if;
  select * into v_profile from public.player_profiles where user_id=v_uid::text order by created_at,id limit 1;
  select * into v_player from public.tournament_players
    where tournament_id=v_team.tournament_id and team_id=v_team.id
      and (user_id=v_uid::text or claimed_by_user_id=v_uid or (v_profile.id is not null and profile_id=v_profile.id))
    order by created_at,id limit 1;
  -- A retry must succeed even if the manager subsequently locks the squad.
  if v_player.id is not null and v_profile.id is not null and v_player.profile_id=v_profile.id then
    return jsonb_build_object('player_id',v_player.id,'profile_id',v_profile.id,'already_registered',true,'profile_created',false);
  end if;
  v_lock:=lower(coalesce(v_team.player_registration_lock,''));
  if lower(coalesce(v_tournament.status,'')) in ('ended','completed','archived','cancelled')
    or v_lock in ('locked','global_lock')
    or (v_lock='temporarily_reopened' and (v_team.player_reg_reopen_until is null or v_team.player_reg_reopen_until::timestamptz<=now()))
    or (v_lock not in ('open','temporarily_reopened') and not coalesce(v_team.player_registration_open,false))
  then raise exception 'Player registration is closed for this team.'; end if;
  if exists(select 1 from public.tournament_players where tournament_id=v_team.tournament_id and team_id<>v_team.id and (user_id=v_uid::text or claimed_by_user_id=v_uid or (v_profile.id is not null and profile_id=v_profile.id)) and coalesce(lower(status),'active') not in ('transferred_out','released','withdrawn','rejected')) then raise exception 'Your account is already registered with another team in this tournament. Contact the organizer.'; end if;
  if v_player.id is null then
    -- Only verified contact equality can claim an existing roster entry.
    select * into v_player from public.tournament_players where tournament_id=v_team.tournament_id and team_id=v_team.id and lower(trim(player_email))=v_email and claimed_by_user_id is null and coalesce(user_id,'')='' and (coalesce(profile_id,'')='' or profile_id=v_profile.id) order by created_at,id limit 1;
  end if;
  v_limit:=coalesce(nullif(v_tournament.max_players_per_team,0),25);
  if v_player.id is null and (select count(*) from public.tournament_players where team_id=v_team.id and coalesce(lower(status),'active') not in ('transferred_out','released','withdrawn','rejected'))>=v_limit then raise exception 'This squad is full. Contact the team manager.'; end if;
  if p_jersey is not null and exists(select 1 from public.tournament_players where team_id=v_team.id and jersey_number=p_jersey and (v_player.id is null or id<>v_player.id) and coalesce(lower(status),'active') not in ('transferred_out','released','withdrawn','rejected')) then raise exception 'That shirt number is already registered. Leave it blank or contact the team manager.'; end if;
  if v_player.id is null and exists(select 1 from public.tournament_players where team_id=v_team.id and lower(regexp_replace(trim(display_name),'\s+',' ','g'))=lower(regexp_replace(trim(p_name),'\s+',' ','g'))) then raise exception 'A player with this name is already on the squad. Ask the manager to add your email to that entry, then try again.'; end if;
  if v_photo is not null and v_photo is distinct from v_profile.photo_url
    and v_photo not like 'https://cqnvtzzenifzeojeotcx.supabase.co/storage/v1/object/public/uploads/'||v_uid::text||'/%'
  then raise exception 'Upload a photo from your account to continue.'; end if;
  if v_profile.id is null then
    insert into public.player_profiles(user_id,created_by,full_name,nickname,primary_position,jersey_number,whatsapp,photo_url,availability,is_public)
    values(v_uid::text,v_uid,trim(p_name),nullif(trim(p_nickname),''),trim(p_position),p_jersey,trim(p_phone),v_photo,'Available',true) returning * into v_profile;
    v_new_profile:=true;
  elsif v_photo is not null and v_photo is distinct from v_profile.photo_url then
    update public.player_profiles set photo_url=v_photo where id=v_profile.id and user_id=v_uid::text returning * into v_profile;
  end if;
  if v_player.id is null then
    insert into public.tournament_players(tournament_id,season_id,competition_id,team_id,club_id,profile_id,user_id,claimed_by_user_id,display_name,position,jersey_number,player_phone,photo_url,claim_status,contact_verified_at,status,registration_status,source)
    values(v_team.tournament_id,v_team.season_id,v_team.competition_id,v_team.id,v_team.club_id,v_profile.id,v_uid::text,v_uid,trim(p_name),trim(p_position),p_jersey,trim(p_phone),coalesce(v_photo,v_profile.photo_url),'claimed',now(),'active','pending','player_self_registration') returning * into v_player;
  else
    update public.tournament_players set profile_id=v_profile.id,user_id=v_uid::text,claimed_by_user_id=v_uid,claim_status='claimed',contact_verified_at=now(),player_phone=trim(p_phone),photo_url=coalesce(v_photo,photo_url,v_profile.photo_url) where id=v_player.id returning * into v_player;
  end if;
  -- The verified account owns the email; public squad rows retain its user ID only.
  insert into public.app_users(id,email,full_name,role,onboarding_completed,created_by)
    values(v_uid::text,v_email,trim(p_name),'player',true,v_uid)
    on conflict(id) do update set email=excluded.email,full_name=coalesce(nullif(app_users.full_name,''),excluded.full_name),role=case when coalesce(app_users.role,'') in ('','user','fan') then 'player' else app_users.role end,onboarding_completed=true,updated_at=now();
  return jsonb_build_object('player_id',v_player.id,'profile_id',v_profile.id,'profile_created',v_new_profile,'already_registered',false);
end;
$$;
revoke all on function private.register_my_team_player_v151(text,text,text,text,text,integer,text,text) from public,anon;
grant execute on function private.register_my_team_player_v151(text,text,text,text,text,integer,text,text) to authenticated;
create or replace function public.register_my_team_player_v151(
  p_team_id text, p_tournament_id text, p_name text, p_position text, p_phone text,
  p_jersey integer default null, p_photo_url text default null, p_nickname text default null
) returns jsonb language sql security invoker set search_path=public,pg_temp as $$
  select private.register_my_team_player_v151(p_team_id,p_tournament_id,p_name,p_position,p_phone,p_jersey,p_photo_url,p_nickname);
$$;
revoke all on function public.register_my_team_player_v151(text,text,text,text,text,integer,text,text) from public,anon;
grant execute on function public.register_my_team_player_v151(text,text,text,text,text,integer,text,text) to authenticated;
