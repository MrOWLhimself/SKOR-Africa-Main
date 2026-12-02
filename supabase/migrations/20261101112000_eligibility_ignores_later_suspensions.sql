-- season_player_eligibility_check counted every active suspension, including ones created by a card in a
-- LATER match. When matches are imported or corrected after the fact, that wrongly blocked players from
-- earlier lineups (109 1xCup lineup rows on 2026-11-01). When a match is given, only suspensions from
-- matches played before it now count. Checks without a match are unchanged.
CREATE OR REPLACE FUNCTION public.season_player_eligibility_check(p_season_id text, p_team_id text, p_player_profile_id text, p_match_id text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_registered boolean:=false; v_elig text; v_susp integer:=0; v_other_team boolean:=false;
begin
 if exists(select 1 from public.tournament_players tp where tp.season_id::text=p_season_id and tp.team_id::text=p_team_id
 and (tp.profile_id::text=p_player_profile_id or tp.sport_person_id::text=p_player_profile_id or tp.id::text=p_player_profile_id)
 and (lower(coalesce(tp.status,'')) in ('pending','pending_approval','submitted','rejected','declined','suspended','inactive','released','transferred','transferred_out')
 or lower(coalesce(tp.registration_status,'')) in ('pending','pending_approval','submitted','rejected','declined','suspended','inactive','released','transferred_out')))
 then return jsonb_build_object('eligible',false,'code','REGISTRATION_NOT_ELIGIBLE','reason','Competition registration is pending or blocked'); end if;
 select exists(select 1 from public.season_players sp where sp.season_id::text=p_season_id and sp.team_id::text=p_team_id and sp.player_profile_id::text=p_player_profile_id) into v_registered;
 if not v_registered then
   select exists(select 1 from public.tournament_players tp where tp.season_id::text=p_season_id and tp.team_id::text=p_team_id and (tp.profile_id::text=p_player_profile_id or tp.sport_person_id::text=p_player_profile_id or tp.id::text=p_player_profile_id) and lower(coalesce(tp.status,'active')) not in ('inactive','transferred','released')) into v_registered;
 end if;
 if not v_registered then
   select exists(select 1 from public.season_players sp where sp.season_id::text=p_season_id and sp.player_profile_id::text=p_player_profile_id and sp.team_id::text<>p_team_id) or exists(select 1 from public.tournament_players tp where tp.season_id::text=p_season_id and (tp.profile_id::text=p_player_profile_id or tp.sport_person_id::text=p_player_profile_id or tp.id::text=p_player_profile_id) and tp.team_id::text<>p_team_id and lower(coalesce(tp.status,'active')) not in ('inactive','released')) into v_other_team;
   return jsonb_build_object('eligible',false,'code',case when v_other_team then 'WRONG_TEAM' else 'NOT_REGISTERED' end,'reason',case when v_other_team then 'Player is registered to another team in this Season' else 'Player is not registered for this Season' end);
 end if;
 select per.status into v_elig from public.player_eligibility_records per where per.season_id::text=p_season_id and per.player_profile_id::text=p_player_profile_id and (per.valid_from is null or per.valid_from<=current_date) and (per.valid_until is null or per.valid_until>=current_date) order by per.verified_at desc nulls last,per.created_at desc limit 1;
 if v_elig is not null and lower(v_elig) not in ('approved','eligible','verified','active') then return jsonb_build_object('eligible',false,'code','ELIGIBILITY_'||upper(v_elig),'reason','Player eligibility is '||v_elig); end if;
 select coalesce(sum(greatest(d.matches_suspended-d.matches_served,0)),0)::int into v_susp from public.season_player_discipline d where d.season_id=p_season_id and d.player_profile_id=p_player_profile_id and (p_match_id is null or d.source_match_id is distinct from p_match_id) and lower(d.status)='active' and (d.ends_at is null or d.ends_at>now())
   -- Only suspensions from matches played before the match being checked.
   and (p_match_id is null or not exists(select 1 from public.matches sm, public.matches cm where sm.id::text=d.source_match_id and cm.id::text=p_match_id and sm.match_date is not null and cm.match_date is not null and (sm.match_date::date, coalesce(sm.match_time::text,'')) >= (cm.match_date::date, coalesce(cm.match_time::text,''))));
 if v_susp>0 then return jsonb_build_object('eligible',false,'code','SUSPENDED','reason','Player is suspended','matches_remaining',v_susp); end if;
 return jsonb_build_object('eligible',true,'code','ELIGIBLE','reason','Player is eligible for selection');
end $function$;
