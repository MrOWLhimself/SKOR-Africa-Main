begin;
create temp table matches(like public.matches including defaults);
create temp table teams(like public.teams including defaults);
create temp table club_roles(like public.club_roles including defaults);
create temp table team_registrations(like public.team_registrations including defaults);
create function pg_temp.phase4_can_generate_document(text,text) returns boolean language sql as $$select auth.uid()='22222222-2222-4222-8222-222222222222'::uuid$$;
do $test$
declare definition text;
begin
 definition:=pg_get_functiondef('private.can_print_substitutions_v156(text)'::regprocedure);
 definition:=replace(replace(replace(definition,'private.can_print_substitutions_v156','pg_temp.can_print_substitutions_v156'),'private.phase4_can_generate_document','pg_temp.phase4_can_generate_document'),'public.','pg_temp.');execute definition;
 insert into pg_temp.matches(id,tournament_id,home_team_id,away_team_id) values('m','t','h','a');
 insert into pg_temp.teams(id,name,manager_user_id) values('h','Home','11111111-1111-4111-8111-111111111111');
 perform set_config('request.jwt.claims','{"sub":"11111111-1111-4111-8111-111111111111"}',true);
 if not pg_temp.can_print_substitutions_v156('m') then raise exception 'Team manager should print';end if;
 perform set_config('request.jwt.claims','{"sub":"33333333-3333-4333-8333-333333333333"}',true);
 if pg_temp.can_print_substitutions_v156('m') then raise exception 'Unrelated user must not receive document permission';end if;
 perform set_config('request.jwt.claims','{"sub":"22222222-2222-4222-8222-222222222222"}',true);
 if not pg_temp.can_print_substitutions_v156('m') then raise exception 'Organizer should print';end if;
 perform set_config('request.jwt.claims','{}',true);
 if pg_temp.can_print_substitutions_v156('m') then raise exception 'Anonymous must not receive permission';end if;
end $test$;
rollback;
select 'PASS: isolated coach, organizer, unrelated user and anonymous document permissions' result;
