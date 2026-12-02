create or replace function public.get_official_locked_lineup(p_match_id text)
returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object(
   'match_id',p_match_id,
   'teams',coalesce(jsonb_agg(jsonb_build_object(
     'team_id',s.team_id,
     'status',s.status,
     'version',s.current_version,
     'players',(select jsonb_agg(to_jsonb(lp) order by lp.order_index) from public.match_lineup_players lp where lp.lineup_id=s.id::text)
   )),'[]'::jsonb)
 )
 from public.match_lineup_submissions s
 where s.match_id=p_match_id
   and upper(s.status) in('APPROVED','LOCKED','MATCH_STARTED','FINALIZED')
   and (
     private.phase3_can_review_lineup(p_match_id)
     or private.phase2_has_match_permission(p_match_id,'lineups.read_approved')
     or private.phase5_can_operate_match(p_match_id)
   );
$$;
revoke all on function public.get_official_locked_lineup(text) from public,anon;
grant execute on function public.get_official_locked_lineup(text) to authenticated;
