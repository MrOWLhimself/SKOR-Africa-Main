create or replace function public.get_public_npfl_season_archive(p_tournament_id text) returns jsonb language plpgsql security definer set search_path=public as $$
declare v_tournament jsonb; v_season jsonb; v_standings jsonb; v_teams jsonb; v_matches jsonb; v_documents jsonb;
begin
 if p_tournament_id not like 'npfl-%' then raise exception 'Invalid NPFL tournament'; end if;
 select to_jsonb(t) into v_tournament from (select id,name,slug,status,start_date,end_date,competition_id,season_id from tournaments where id=p_tournament_id and competition_id='npfl' limit 1)t;
 if v_tournament is null then raise exception 'NPFL season not found'; end if;
 select to_jsonb(s) into v_season from (select id,name,status,start_date,end_date,champion_team_name,top_scorer_name,top_scorer_goals,year,tournament_id from seasons where tournament_id=p_tournament_id limit 1)s;
 select coalesce(jsonb_agg(to_jsonb(x) order by x.points desc,x.goal_difference desc,x.goals_for desc,x.team_name),'[]'::jsonb) into v_standings from (select team_id,team_name,played,won,drawn,lost,goals_for,goals_against,goal_difference,points from standings where tournament_id=p_tournament_id)x;
 select coalesce(jsonb_agg(to_jsonb(x) order by x.name),'[]'::jsonb) into v_teams from (select id,name,club_id,logo_url from teams where tournament_id=p_tournament_id)x;
 select coalesce(jsonb_agg(to_jsonb(x) order by x.match_date,x.match_time),'[]'::jsonb) into v_matches from (select id,home_team_id,away_team_id,home_team_name,away_team_name,home_score,away_score,status,match_date,match_time,venue,round_name,series_id from matches where tournament_id=p_tournament_id limit 500)x;
 select coalesce(jsonb_agg(to_jsonb(x) order by x.discovered_at desc),'[]'::jsonb) into v_documents from (select id,document_type,source_url,source_label,status,metadata,discovered_at,last_checked_at,imported_at from competition_source_documents where tournament_id=p_tournament_id)x;
 return jsonb_build_object('tournament',v_tournament,'season',v_season,'standings',v_standings,'teams',v_teams,'matches',v_matches,'documents',v_documents);
end $$;
grant execute on function public.get_public_npfl_season_archive(text) to anon, authenticated;
