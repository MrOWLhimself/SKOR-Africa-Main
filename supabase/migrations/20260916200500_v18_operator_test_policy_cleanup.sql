drop policy if exists sport_operator_tests_admin_write on public.sport_engine_operator_test_results;
drop policy if exists sport_operator_tests_admin_insert on public.sport_engine_operator_test_results;
drop policy if exists sport_operator_tests_admin_update on public.sport_engine_operator_test_results;
drop policy if exists sport_operator_tests_admin_delete on public.sport_engine_operator_test_results;
create policy sport_operator_tests_admin_insert on public.sport_engine_operator_test_results for insert to authenticated
with check(private.current_user_is_admin());
create policy sport_operator_tests_admin_update on public.sport_engine_operator_test_results for update to authenticated
using(private.current_user_is_admin()) with check(private.current_user_is_admin());
create policy sport_operator_tests_admin_delete on public.sport_engine_operator_test_results for delete to authenticated
using(private.current_user_is_admin());
