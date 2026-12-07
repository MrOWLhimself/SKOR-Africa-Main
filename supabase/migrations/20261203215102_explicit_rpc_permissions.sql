alter function private.cert_code() set search_path=public,private,pg_temp;
alter function private.card_kind(text) set search_path=public,private,pg_temp;
alter function private.tp_is_transferable(text,text) set search_path=public,private,pg_temp;
alter function private.yellow_suspension_off(text) set search_path=public,private,pg_temp;
-- These routines already reject missing auth.uid(). Preserve signed-in callers while removing unnecessary anonymous grants.
do $$
declare r record;
begin
 for r in select p.oid::regprocedure signature from pg_proc p join pg_namespace n on n.oid=p.pronamespace
 where n.nspname='public' and p.prosecdef and has_function_privilege('anon',p.oid,'EXECUTE')
 and p.prosrc ~* 'if\s+auth.uid\(\)\s+is\s+null\s+then\s+raise'
 loop
  execute format('grant execute on function %s to authenticated,service_role',r.signature);
  execute format('revoke execute on function %s from public,anon',r.signature);
 end loop;
end $$;
-- Public ratings derive publication from the public match, without exposing internal verification rows.
create or replace view public.competition_player_rating_summary with(security_invoker=true) as
select r.tournament_id,max(r.competition_id) competition_id,r.tournament_player_id,
 max(p.player_name) player_name,max(p.team_id) team_id,
 count(*) filter(where r.eligible)::integer rated_appearances,
 coalesce(sum(r.minutes_played) filter(where r.eligible),0)::integer rated_minutes,
 round(avg(r.final_rating) filter(where r.eligible),2) average_rating,
 max(r.final_rating) filter(where r.eligible) highest_rating,
 count(distinct a.id) filter(where a.award_type='motm' and a.is_verified)::integer motm_awards,
 max(r.rating_version) rating_version
from public.player_match_ratings r join public.matches m on m.id=r.match_id
join public.player_match_records p on p.match_id=r.match_id and p.tournament_player_id=r.tournament_player_id
left join public.match_player_awards a on a.match_id=r.match_id and a.tournament_player_id=r.tournament_player_id
where upper(coalesce(m.publication_status,''))='PUBLISHED' and not coalesce(m.result_under_review,false)
group by r.tournament_id,r.tournament_player_id;
-- Public referee view can read only safe assignment columns. Internal staff retain existing access.
revoke select on public.match_assignments from anon;
grant select(id,match_id,referee_profile_id,role,status,completed_at) on public.match_assignments to anon;
create policy published_referee_assignments_read on public.match_assignments for select to anon,authenticated using (
 referee_profile_id is not null and role in('referee','centre_referee','assistant_referee_1','assistant_referee_2','fourth_official','reserve_official','match_commissioner')
 and lower(coalesce(status,'active')) in('active','accepted','completed')
 and exists(select 1 from public.matches m where m.id=match_id and upper(coalesce(m.publication_status,''))='PUBLISHED' and not coalesce(m.result_under_review,false))
);
notify pgrst,'reload schema';
