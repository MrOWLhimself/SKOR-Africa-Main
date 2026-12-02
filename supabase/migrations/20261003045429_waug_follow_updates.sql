create or replace function public.games_follow_status_v1(p_game_id uuid) returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('following',exists(select 1 from public.tournament_followers f where f.game_id=p_game_id and f.user_id=auth.uid()::text),'followers',(select count(*) from public.tournament_followers f where f.game_id=p_game_id)) where exists(select 1 from public.multi_sport_games g where g.id=p_game_id and g.is_public);
$$;
revoke all on function public.games_follow_status_v1(uuid) from public;
grant execute on function public.games_follow_status_v1(uuid) to anon,authenticated;
create or replace function public.games_follow_v1(p_game_id uuid,p_follow boolean) returns jsonb language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is null then raise exception 'Sign in to follow Games'; end if;
 if not exists(select 1 from public.multi_sport_games g where g.id=p_game_id and g.is_public and lower(coalesce(g.status,'')) not in ('draft','cancelled','canceled')) then raise exception 'Games unavailable';end if;
 if p_follow then insert into public.tournament_followers(id,game_id,user_id,notify_telegram,created_at,updated_at) values(gen_random_uuid()::text,p_game_id,auth.uid()::text,false,now(),now()) on conflict (game_id,user_id) where game_id is not null do nothing;
 else delete from public.tournament_followers where game_id=p_game_id and user_id=auth.uid()::text;end if;
 return public.games_follow_status_v1(p_game_id);
end $$;
revoke all on function public.games_follow_v1(uuid,boolean) from public;
grant execute on function public.games_follow_v1(uuid,boolean) to authenticated;
create or replace function public.waug_athlete_auto_follow_v1() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if not exists(select 1 from public.multi_sport_games g where g.id=new.game_id and g.slug='waug-2026' and g.is_public) then return new;end if;
 if tg_op='UPDATE' then if new.profile_id is not distinct from old.profile_id then return new;end if;end if;
 if new.profile_id is null or not exists(select 1 from auth.users u where u.id::text=new.profile_id) then return new;end if;
 if new.sport_person_id is not null and exists(select 1 from public.sport_people p where p.id=new.sport_person_id and p.user_id is not null and p.user_id<>new.profile_id) then raise exception 'Athlete account identity mismatch';end if;
 insert into public.tournament_followers(id,game_id,user_id,notify_telegram,created_at,updated_at) values(gen_random_uuid()::text,new.game_id,new.profile_id,false,now(),now()) on conflict (game_id,user_id) where game_id is not null do nothing;
 return new;
end $$;
revoke all on function public.waug_athlete_auto_follow_v1() from public,anon,authenticated;
create trigger waug_athlete_auto_follow_v1 after insert or update of profile_id on public.game_athletes for each row execute function public.waug_athlete_auto_follow_v1();
CREATE OR REPLACE FUNCTION public.claim_my_games_athlete_identity()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_uid uuid := auth.uid();
  v_email text;
  v_person uuid;
  v_people integer;
  v_profile public.player_profiles%rowtype;
  v_account_profile public.player_profiles%rowtype;
  v_person_profiles integer;
  v_account_profiles integer;
  v_claimed integer;
  v_name text;
  v_operation text := pg_catalog.current_setting('skor.waug_operation',true);
begin
  if v_uid is null then raise exception 'Sign in to claim a Games registration'; end if;
  select lower(trim(u.email)) into v_email from auth.users u
  where u.id = v_uid and u.email_confirmed_at is not null;
  if nullif(v_email, '') is null then raise exception 'A verified account email is required'; end if;

  select count(distinct a.sport_person_id), min(a.sport_person_id::text)::uuid
  into v_people, v_person
  from public.game_athletes a
  where lower(trim(a.email)) = v_email and a.sport_person_id is not null;
  if v_people = 0 then return jsonb_build_object('status','not_found'); end if;
  if v_people <> 1 then return jsonb_build_object('status','identity_review_required'); end if;

  perform 1 from public.sport_people sp where sp.id = v_person for update;
  if exists (select 1 from public.sport_people sp where sp.id = v_person
             and sp.user_id is not null and sp.user_id <> v_uid::text)
     or exists (select 1 from public.game_athletes a where lower(trim(a.email)) = v_email
             and a.sport_person_id = v_person and a.profile_id is not null and a.profile_id <> v_uid::text)
  then return jsonb_build_object('status','identity_review_required'); end if;

  select count(*) into v_person_profiles from public.player_profiles p where p.sport_person_id = v_person;
  select count(*) into v_account_profiles from public.player_profiles p where p.user_id = v_uid::text;
  if v_person_profiles > 1 or v_account_profiles > 1 then
    return jsonb_build_object('status','identity_review_required');
  end if;
  select * into v_profile from public.player_profiles p where p.sport_person_id = v_person limit 1;
  select * into v_account_profile from public.player_profiles p where p.user_id = v_uid::text limit 1;
  if v_profile.id is not null and v_profile.user_id is not null and v_profile.user_id <> v_uid::text
     or v_account_profile.id is not null and v_account_profile.sport_person_id is not null
        and v_account_profile.sport_person_id <> v_person
     or v_profile.id is not null and v_account_profile.id is not null
        and v_profile.id <> v_account_profile.id
  then return jsonb_build_object('status','identity_review_required'); end if;

  if v_profile.id is not null then
    update public.player_profiles set user_id = v_uid::text where id = v_profile.id;
  elsif v_account_profile.id is not null then
    update public.player_profiles set sport_person_id = v_person where id = v_account_profile.id;
  else
    select a.full_name into v_name from public.game_athletes a
      where a.sport_person_id = v_person and lower(trim(a.email)) = v_email
      order by a.created_at limit 1;
    insert into public.player_profiles (full_name,user_id,created_by,sport_person_id,is_public,verification_status)
    values (v_name,v_uid::text,v_uid,v_person,false,'unverified');
  end if;

  update public.sport_people set user_id = v_uid::text, updated_at = now()
  where id = v_person and (user_id is null or user_id = v_uid::text);
  perform pg_catalog.set_config('skor.waug_operation','enabled',true);
  update public.game_athletes set profile_id = v_uid::text,
    email_verified_at = coalesce(email_verified_at,now()),updated_at = now()
  where sport_person_id = v_person and lower(trim(email)) = v_email
    and (profile_id is null or profile_id = v_uid::text);
  get diagnostics v_claimed = row_count;
  perform pg_catalog.set_config('skor.waug_operation',coalesce(v_operation,''),true);
  return jsonb_build_object('status','linked','registrations_linked',v_claimed);
end
$function$
;
