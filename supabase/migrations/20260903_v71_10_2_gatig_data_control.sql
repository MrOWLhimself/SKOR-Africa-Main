-- V71.10.2 GATIG Data Control
-- Adds organizer-visible integrity diagnostics and safe derived-data reconciliation.

create or replace function public.gatig_data_control_status_v1(p_game_slug text default 'gatig-2026')
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_game public.multi_sport_games%rowtype;
  v_rows jsonb;
  v_summary jsonb;
begin
  select * into v_game from public.multi_sport_games where slug = p_game_slug limit 1;
  if not found then raise exception 'Games edition not found'; end if;
  if not (private.current_user_is_admin() or private.can_manage_game(v_game.id)) then
    raise exception 'Not authorized';
  end if;

  with link_rows as (
    select
      gs.id as game_sport_id,
      gs.name as sport_name,
      gs.slug as sport_slug,
      l.gender,
      l.tournament_id,
      t.name as tournament_name,
      t.status as tournament_status,
      t.tournament_type,
      t.champion_team_name,
      t.runner_up_team_name,
      t.top_scorer_name,
      t.top_scorer_goals,
      count(m.id)::int as total_matches,
      count(m.id) filter (where lower(coalesce(m.status,'')) in ('completed','finished','ended','closed','full time','full-time','full_time','ft'))::int as completed_matches,
      count(m.id) filter (where lower(coalesce(m.status,'')) in ('completed','finished','ended','closed','full time','full-time','full_time','ft') and upper(coalesce(m.publication_status,''))='PUBLISHED')::int as published_completed,
      count(m.id) filter (where lower(coalesce(m.status,'')) in ('completed','finished','ended','closed','full time','full-time','full_time','ft') and upper(coalesce(m.publication_status,''))<>'PUBLISHED')::int as unpublished_completed,
      count(m.id) filter (where lower(coalesce(m.stage,m.round_name,'')) in ('final','finals') or lower(coalesce(m.round_name,''))='final')::int as final_fixtures,
      count(m.id) filter (where (lower(coalesce(m.stage,m.round_name,'')) in ('final','finals') or lower(coalesce(m.round_name,''))='final') and lower(coalesce(m.status,'')) in ('completed','finished','ended','closed','full time','full-time','full_time','ft'))::int as completed_finals,
      count(m.id) filter (where (lower(coalesce(m.stage,m.round_name,'')) in ('semi_final','semifinal','semi-final') or lower(coalesce(m.round_name,'')) like 'semi%') and lower(coalesce(m.status,'')) in ('completed','finished','ended','closed','full time','full-time','full_time','ft'))::int as completed_semifinals,
      count(m.id) filter (where lower(coalesce(m.status,'')) in ('completed','finished','ended','closed','full time','full-time','full_time','ft') and nullif(trim(coalesce(m.man_of_match_name,'')),'') is not null and nullif(trim(coalesce(m.man_of_match_player_id,'')),'') is null)::int as unresolved_motm,
      count(m.id) filter (where ge.id is null)::int as unsynced_game_events
    from public.game_sports gs
    join public.game_sport_competition_links l on l.game_sport_id=gs.id and l.status='active'
    left join public.tournaments t on t.id=l.tournament_id
    left join public.matches m on m.tournament_id=l.tournament_id
    left join public.game_events ge on ge.source_match_id=m.id and ge.game_id=v_game.id
    where gs.game_id=v_game.id
    group by gs.id,gs.name,gs.slug,l.gender,l.tournament_id,t.name,t.status,t.tournament_type,t.champion_team_name,t.runner_up_team_name,t.top_scorer_name,t.top_scorer_goals
  ), enriched as (
    select lr.*,
      case
        when lr.sport_slug='football' then (select count(*) from public.match_events me where me.tournament_id=lr.tournament_id and lower(me.event_type)='goal')
        when lr.sport_slug='basketball' then (select count(*) from public.basketball_player_stats bps where bps.tournament_id=lr.tournament_id)
        when lr.sport_slug='athletics' then (select count(*) from public.game_athletics_performances gap where gap.game_id=v_game.id and gap.sport_id=lr.game_sport_id)
        else 0
      end::int as native_player_stat_rows,
      case
        when lr.sport_slug='football' then 'goals_potm'
        when lr.sport_slug='basketball' then 'points_rebounds_assists'
        when lr.sport_slug='volleyball' then 'kills_aces_blocks_digs'
        when lr.sport_slug='athletics' then 'times_marks_records'
        when lr.sport_slug='taekwondo' then 'wins_points_medals'
        when lr.sport_slug in ('tennis','table-tennis','badminton') then 'matches_sets_points'
        else 'sport_results'
      end as expected_leader_model
    from link_rows lr
  ), final_rows as (
    select e.*,
      case
        when e.sport_slug='football' and e.completed_matches>0 and e.native_player_stat_rows>0 then 'ready'
        when e.sport_slug='athletics' and e.native_player_stat_rows>0 then 'ready'
        when e.sport_slug='basketball' and e.completed_matches>0 and e.native_player_stat_rows=0 then 'data_incomplete'
        when e.sport_slug='volleyball' and e.completed_matches>0 then 'data_incomplete'
        when e.completed_matches=0 then 'not_started'
        else 'partial'
      end as leader_status,
      jsonb_strip_nulls(jsonb_build_array(
        case when e.unpublished_completed>0 then jsonb_build_object('code','completed_unpublished','severity','warning','count',e.unpublished_completed,'message',e.unpublished_completed||' completed result(s) still need official publication') end,
        case when e.unsynced_game_events>0 then jsonb_build_object('code','games_sync_missing','severity','warning','count',e.unsynced_game_events,'message',e.unsynced_game_events||' fixture(s) are not mirrored into the Games event layer') end,
        case when e.completed_finals>0 and nullif(trim(coalesce(e.champion_team_name,'')),'') is null then jsonb_build_object('code','completed_final_missing_champion','severity','critical','message','Completed final exists but champion is not stored') end,
        case when e.completed_finals=0 and nullif(trim(coalesce(e.champion_team_name,'')),'') is not null then jsonb_build_object('code','premature_champion','severity','critical','message','Champion is stored before a final has been completed') end,
        case when e.completed_semifinals>=2 and e.final_fixtures=0 and e.sport_slug in ('football','basketball') then jsonb_build_object('code','missing_final_fixture','severity','critical','message','Semifinals are complete but no final fixture exists') end,
        case when e.unresolved_motm>0 then jsonb_build_object('code','motm_identity_unresolved','severity','warning','count',e.unresolved_motm,'message',e.unresolved_motm||' POTM selection(s) have no canonical player id') end,
        case when e.sport_slug='basketball' and e.completed_matches>0 and e.native_player_stat_rows=0 then jsonb_build_object('code','basketball_player_stats_missing','severity','critical','message','Completed basketball results have no player-stat feed, so leaders cannot be calculated') end,
        case when e.sport_slug='volleyball' and e.completed_matches>0 then jsonb_build_object('code','volleyball_player_stats_missing','severity','warning','message','Volleyball player leaders require kills/aces/blocks/digs event data') end
      )) as issues
    from enriched e
  )
  select coalesce(jsonb_agg(to_jsonb(fr) order by fr.sport_name,fr.gender),'[]'::jsonb) into v_rows from final_rows fr;

  with x as (
    select jsonb_array_elements(v_rows) row
  ), issues as (
    select jsonb_array_elements(coalesce(row->'issues','[]'::jsonb)) issue from x
  )
  select jsonb_build_object(
    'sports', (select count(*) from public.game_sports where game_id=v_game.id),
    'competition_tracks', jsonb_array_length(v_rows),
    'critical_issues', coalesce((select count(*) from issues where issue->>'severity'='critical'),0),
    'warnings', coalesce((select count(*) from issues where issue->>'severity'='warning'),0),
    'completed_unpublished', coalesce((select sum((row->>'unpublished_completed')::int) from x),0),
    'unsynced_game_events', coalesce((select sum((row->>'unsynced_game_events')::int) from x),0)
  ) into v_summary;

  return jsonb_build_object('game',jsonb_build_object('id',v_game.id,'name',v_game.name,'slug',v_game.slug,'edition',v_game.edition),'summary',v_summary,'tracks',v_rows,'generated_at',now());
end;
$$;

grant execute on function public.gatig_data_control_status_v1(text) to authenticated;

create or replace function public.gatig_reconcile_derived_data_v1(p_game_slug text default 'gatig-2026')
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_game public.multi_sport_games%rowtype;
  r record;
  v_synced int := 0;
  v_football_tracks int := 0;
  v_top record;
begin
  select * into v_game from public.multi_sport_games where slug=p_game_slug limit 1;
  if not found then raise exception 'Games edition not found'; end if;
  if not (private.current_user_is_admin() or private.can_manage_game(v_game.id)) then raise exception 'Not authorized'; end if;

  for r in
    select distinct m.id
    from public.game_sports gs
    join public.game_sport_competition_links l on l.game_sport_id=gs.id and l.status='active'
    join public.matches m on m.tournament_id=l.tournament_id
    where gs.game_id=v_game.id
  loop
    perform public.sync_gatig_match_to_game_event(r.id);
    v_synced := v_synced + 1;
  end loop;

  for r in
    select l.tournament_id
    from public.game_sports gs
    join public.game_sport_competition_links l on l.game_sport_id=gs.id and l.status='active'
    where gs.game_id=v_game.id and gs.slug='football'
  loop
    update public.tournament_players tp
       set goals = coalesce(g.cnt,0),
           motm_awards = coalesce(a.cnt,0)
      from (
        select me.player_id, count(*)::int cnt
        from public.match_events me
        where me.tournament_id=r.tournament_id and lower(me.event_type)='goal' and me.player_id is not null
        group by me.player_id
      ) g
      full join (
        select mpa.tournament_player_id as player_id, count(*)::int cnt
        from public.match_player_awards mpa
        where mpa.tournament_id=r.tournament_id and lower(mpa.award_type)='motm' and mpa.is_verified=true and mpa.tournament_player_id is not null
        group by mpa.tournament_player_id
      ) a on a.player_id=g.player_id
     where tp.tournament_id=r.tournament_id and tp.id=coalesce(g.player_id,a.player_id);

    update public.tournament_players tp
       set goals=0
     where tp.tournament_id=r.tournament_id
       and not exists (select 1 from public.match_events me where me.tournament_id=r.tournament_id and lower(me.event_type)='goal' and me.player_id=tp.id);

    update public.tournament_players tp
       set motm_awards=0
     where tp.tournament_id=r.tournament_id
       and not exists (select 1 from public.match_player_awards mpa where mpa.tournament_id=r.tournament_id and lower(mpa.award_type)='motm' and mpa.is_verified=true and mpa.tournament_player_id=tp.id);

    select max(goals) as max_goals into v_top from public.tournament_players where tournament_id=r.tournament_id;
    if coalesce(v_top.max_goals,0)>0 then
      update public.tournaments t set
        top_scorer_goals=v_top.max_goals,
        top_scorer_name=(select string_agg(display_name,' / ' order by display_name) from public.tournament_players where tournament_id=r.tournament_id and goals=v_top.max_goals),
        updated_at=now()
      where t.id=r.tournament_id;
    else
      update public.tournaments set top_scorer_name=null,top_scorer_goals=null,updated_at=now() where id=r.tournament_id;
    end if;
    v_football_tracks := v_football_tracks + 1;
  end loop;

  return jsonb_build_object('success',true,'game_id',v_game.id,'synced_matches',v_synced,'football_tracks_recalculated',v_football_tracks,'completed_at',now());
end;
$$;

grant execute on function public.gatig_reconcile_derived_data_v1(text) to authenticated;
