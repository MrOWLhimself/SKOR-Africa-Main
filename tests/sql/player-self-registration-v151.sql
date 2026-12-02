begin;
do $$
declare
 uid uuid := gen_random_uuid();
 uid2 uuid := gen_random_uuid();
 tid text := 'self-reg-test-'||gen_random_uuid();
 teamid text := 'self-reg-team-'||gen_random_uuid();
 otherid text := 'self-reg-other-'||gen_random_uuid();
 result jsonb;
 repeat_result jsonb;
 rejected boolean;
 photo text;
begin
 insert into auth.users(id,email,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,created_at,updated_at)
 values(uid,'self-reg-'||uid::text||'@example.invalid',now(),'{"provider":"email","providers":["email"]}','{}',now(),now()),(uid2,'self-reg-'||uid2::text||'@example.invalid',now(),'{"provider":"email","providers":["email"]}','{}',now(),now());
 select id into tid from public.tournaments where status='Open' and sport='Football' limit 1;
 if tid is null then raise exception 'No open football scope is available for verification'; end if;
 insert into public.teams(id,tournament_id,name,player_registration_open,player_registration_lock) values(teamid,tid,'Registration test team',true,'open'),(otherid,tid,'Other test team',true,'open');
 perform set_config('request.jwt.claims',jsonb_build_object('sub',uid,'email','self-reg-'||uid::text||'@example.invalid','role','authenticated')::text,true);
 photo:='https://cqnvtzzenifzeojeotcx.supabase.co/storage/v1/object/public/uploads/'||uid::text||'/verification.png';
 result:=public.register_my_team_player_v151(teamid,tid,'Verification Player','Midfielder','+2348000000000',11,photo,null);
 if result->>'profile_id' is null or not (result->>'profile_created')::boolean then raise exception 'Expected a newly linked profile'; end if;
 if not exists(select 1 from player_profiles where id=result->>'profile_id' and user_id=uid::text and photo_url=photo) then raise exception 'Profile ownership/photo mismatch'; end if;
 if not exists(select 1 from tournament_players where id=result->>'player_id' and profile_id=result->>'profile_id' and claimed_by_user_id=uid and photo_url=photo) then raise exception 'Squad linkage mismatch'; end if;
 if not exists(select 1 from app_users where id=uid::text and email='self-reg-'||uid::text||'@example.invalid') then raise exception 'Verified account email was not retained';end if;
 repeat_result:=public.register_my_team_player_v151(teamid,tid,'Verification Player','Midfielder','+2348000000000',11,photo,null);
 if repeat_result->>'player_id'<>result->>'player_id' or not (repeat_result->>'already_registered')::boolean then raise exception 'Retry created a duplicate'; end if;
 rejected:=false;begin perform public.register_my_team_player_v151(otherid,tid,'Verification Player','Midfielder','+2348000000000');exception when others then rejected:=true;end;
 if not rejected then raise exception 'Cross-team registration was accepted';end if;
 perform set_config('request.jwt.claims',jsonb_build_object('sub',uid2,'role','authenticated')::text,true);
 rejected:=false;begin perform public.register_my_team_player_v151(teamid,tid,'Different Player','Goalkeeper','+2348000000001',11,null,null);exception when others then rejected:=true;end;
 if not rejected then raise exception 'Duplicate shirt was accepted';end if;
 update teams set player_registration_lock='global_lock' where id=teamid;
 rejected:=false;begin perform public.register_my_team_player_v151(teamid,tid,'Different Player','Goalkeeper','+2348000000001');exception when others then rejected:=true;end;
 if not rejected then raise exception 'Global lock was bypassed';end if;
 perform set_config('request.jwt.claims','{}',true);
 rejected:=false;begin perform public.register_my_team_player_v151(teamid,tid,'Anonymous Player','Goalkeeper','+2348000000001');exception when insufficient_privilege then rejected:=true;end;
 if not rejected then raise exception 'Unauthenticated registration was accepted';end if;
end $$;
select 'Profile ownership, shared photo, verified email, retry, duplicate-shirt, cross-team and locked-squad checks passed' as result;
rollback;
