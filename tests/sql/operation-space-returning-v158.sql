begin;
create temp table operation_space_returning_test(id uuid default gen_random_uuid(),created_by uuid,source_id text);
alter table pg_temp.operation_space_returning_test enable row level security;
grant select,insert on pg_temp.operation_space_returning_test to authenticated;
create function pg_temp.can_manage_space_test(p_id uuid) returns boolean language sql stable security definer set search_path='' as $$select exists(select 1 from pg_temp.operation_space_returning_test s where s.id=p_id and s.created_by=auth.uid())$$;
create policy insert_test on pg_temp.operation_space_returning_test for insert to authenticated with check(created_by=auth.uid());
create policy select_test on pg_temp.operation_space_returning_test for select to authenticated using(pg_temp.can_manage_space_test(id));
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"11111111-1111-4111-8111-111111111111","role":"authenticated"}',true);
do $$begin
 begin
  insert into pg_temp.operation_space_returning_test(created_by,source_id) values(auth.uid(),'synthetic-source') returning id;
  raise exception 'Expected legacy SELECT policy to reject INSERT RETURNING';
 exception when insufficient_privilege then null;
 end;
end $$;
reset role;
drop policy select_test on pg_temp.operation_space_returning_test;
do $policy$ declare expression text;begin select pg_get_expr(polqual,polrelid) into expression from pg_policy where polrelid='public.competition_operation_spaces'::regclass and polname='competition_operation_spaces_select';expression:=replace(expression,'private.can_manage_operation_space','pg_temp.can_manage_space_test');execute 'create policy select_test on pg_temp.operation_space_returning_test for select to authenticated using ('||expression||')';end $policy$;
set local role authenticated;
do $$declare r uuid;begin
 insert into pg_temp.operation_space_returning_test(created_by,source_id) values(auth.uid(),'synthetic-source') returning id into r;
 if r is null then raise exception 'Expected authorized creator to receive inserted space';end if;
 begin
  insert into pg_temp.operation_space_returning_test(created_by,source_id) values('22222222-2222-4222-8222-222222222222','other-source') returning id into r;
  raise exception 'Forged creator must remain denied';
 exception when insufficient_privilege then null;
 end;
end $$;
select set_config('request.jwt.claims','{"sub":"22222222-2222-4222-8222-222222222222","role":"authenticated"}',true);
do $$begin if exists(select 1 from pg_temp.operation_space_returning_test) then raise exception 'Unrelated account must not read space';end if;end $$;
reset role;
rollback;
select 'PASS: reproduced INSERT RETURNING denial; direct creator predicate fixes it; forged creator and unrelated reads denied' result;
