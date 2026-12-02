-- Run through execute_sql against the connected project. Nothing is committed.
begin;
set local lock_timeout='5s';
set local statement_timeout='20s';
select set_config('request.jwt.claim.sub','2593fc42-5ce1-47fa-a32f-4a1b588d8f5b',true);
select set_config('request.jwt.claims','{"sub":"2593fc42-5ce1-47fa-a32f-4a1b588d8f5b","email":"skorafrica.app@gmail.com","role":"authenticated"}',true);
set local role authenticated;
do $$
declare c text; tm text; reg text; sc text; st text;
begin
 insert into public.clubs(name,slug,manager_user_id,manager_email,captain_name,captain_whatsapp,is_public,registration_kind)
 values('__registration_compat_rollback_test__','registration-compat-'||gen_random_uuid(),'2593fc42-5ce1-47fa-a32f-4a1b588d8f5b','skorafrica.app@gmail.com','Test captain','00000000000',false,'club') returning id into c;
 insert into public.teams(tournament_id,competition_id,season_id,club_id,name,captain_name,captain_whatsapp,payer_email,manager_user_id,manager_email,amount_due,amount_paid,registration_status,registration_kind,is_permanent,created_by)
 values('74e77cd2-57cb-4b07-9934-6cf2ae9f7681','tasfued_freshers_cup','471db245-b88d-422d-a41f-a9f4676d6a2d',c,'__registration_compat_rollback_test__','Test captain','00000000000','skorafrica.app@gmail.com','2593fc42-5ce1-47fa-a32f-4a1b588d8f5b','skorafrica.app@gmail.com',0,0,'Confirmed','tournament_registration',false,'2593fc42-5ce1-47fa-a32f-4a1b588d8f5b') returning id into tm;
 insert into public.team_registrations(club_id,team_id,tournament_id,competition_id,season_id,display_name,manager_user_id,manager_email,captain_name,captain_whatsapp,registration_status,payment_status,amount_due_kobo,amount_paid_kobo,created_by)
 values(c,tm,'74e77cd2-57cb-4b07-9934-6cf2ae9f7681','tasfued_freshers_cup','471db245-b88d-422d-a41f-a9f4676d6a2d','__registration_compat_rollback_test__','2593fc42-5ce1-47fa-a32f-4a1b588d8f5b','skorafrica.app@gmail.com','Test captain','00000000000','approved','paid',0,0,'2593fc42-5ce1-47fa-a32f-4a1b588d8f5b') returning id into reg;
 select id into sc from public.season_clubs where club_id=c and season_id='471db245-b88d-422d-a41f-a9f4676d6a2d' limit 1;
 if sc is null then
 insert into public.season_clubs(club_id,team_id,season_id,competition_id,season_manager_id,season_manager_email,season_coach_name,registration_status,payment_status,amount_due_kobo,amount_paid_kobo)
 values(c,tm,'471db245-b88d-422d-a41f-a9f4676d6a2d','tasfued_freshers_cup','2593fc42-5ce1-47fa-a32f-4a1b588d8f5b','skorafrica.app@gmail.com','Test captain','approved','paid',0,0) returning id into sc;
 end if;
 update public.teams set team_registration_id=reg where id=tm;
 insert into public.standings(tournament_id,team_id,team_name,club_id,competition_id,season_id)
 values('74e77cd2-57cb-4b07-9934-6cf2ae9f7681',tm,'__registration_compat_rollback_test__',c,'tasfued_freshers_cup','471db245-b88d-422d-a41f-a9f4676d6a2d') returning id into st;
 if not exists(select 1 from public.teams where id=tm and team_registration_id=reg and registration_kind='tournament_registration') then raise exception 'Registration link failed'; end if;
 if (select count(*) from public.teams where club_id=c and tournament_id='74e77cd2-57cb-4b07-9934-6cf2ae9f7681')<>1 then raise exception 'Season sync duplicated the team'; end if;
end $$;
rollback;
