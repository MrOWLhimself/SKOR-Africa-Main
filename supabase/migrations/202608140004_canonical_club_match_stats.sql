-- Keep permanent club aggregates derived from the match ledger.
create or replace function public.recount_club_match_stats(p_club_id text)
returns void
language plpgsql
security definer
set search_path to 'public'
as $function$
begin
  if p_club_id is null then return; end if;
  with club_teams as (
    select id,tournament_id from public.teams where club_id=p_club_id
  ), club_matches as (
    select m.*,case when ht.id is not null then true else false end as is_home,
      coalesce(t.victory_points,3) win_pts,coalesce(t.draw_points,1) draw_pts,coalesce(t.defeat_points,0) loss_pts
    from public.matches m
    left join club_teams ht on ht.id=m.home_team_id
    left join club_teams at on at.id=m.away_team_id
    left join public.tournaments t on t.id=m.tournament_id
    where (ht.id is not null or at.id is not null)
      and lower(trim(coalesce(m.status,''))) in ('completed','finished','ended','full time','full-time','ft')
  ), calc as (
    select count(*)::int matches,
      coalesce(sum(case when (case when is_home then home_score else away_score end)>(case when is_home then away_score else home_score end) then 1 when (case when is_home then home_score else away_score end)=(case when is_home then away_score else home_score end) and coalesce(went_to_pens,false) and coalesce(home_score_pens,-1)<>coalesce(away_score_pens,-1) and (case when is_home then coalesce(home_score_pens,0) else coalesce(away_score_pens,0) end)>(case when is_home then coalesce(away_score_pens,0) else coalesce(home_score_pens,0) end) then 1 else 0 end),0)::int wins,
      coalesce(sum(case when (case when is_home then home_score else away_score end)<(case when is_home then away_score else home_score end) then 1 when (case when is_home then home_score else away_score end)=(case when is_home then away_score else home_score end) and coalesce(went_to_pens,false) and coalesce(home_score_pens,-1)<>coalesce(away_score_pens,-1) and (case when is_home then coalesce(home_score_pens,0) else coalesce(away_score_pens,0) end)<(case when is_home then coalesce(away_score_pens,0) else coalesce(home_score_pens,0) end) then 1 else 0 end),0)::int losses,
      coalesce(sum(case when (case when is_home then home_score else away_score end)=(case when is_home then away_score else home_score end) and not (coalesce(went_to_pens,false) and coalesce(home_score_pens,-1)<>coalesce(away_score_pens,-1)) then 1 else 0 end),0)::int draws,
      coalesce(sum(case when is_home then coalesce(home_score,0) else coalesce(away_score,0) end),0)::int gf,
      coalesce(sum(case when is_home then coalesce(away_score,0) else coalesce(home_score,0) end),0)::int ga,
      coalesce(sum(case when (case when is_home then home_score else away_score end)>(case when is_home then away_score else home_score end) then win_pts when (case when is_home then home_score else away_score end)<(case when is_home then away_score else home_score end) then loss_pts when coalesce(went_to_pens,false) and coalesce(home_score_pens,-1)<>coalesce(away_score_pens,-1) then case when (case when is_home then coalesce(home_score_pens,0) else coalesce(away_score_pens,0) end)>(case when is_home then coalesce(away_score_pens,0) else coalesce(home_score_pens,0) end) then win_pts else loss_pts end else draw_pts end),0)::int pts
    from club_matches
  ), seasons_calc as (
    select count(distinct tournament_id)::int seasons from public.teams where club_id=p_club_id and tournament_id is not null
  )
  update public.clubs c set total_matches=calc.matches,total_wins=calc.wins,total_draws=calc.draws,total_losses=calc.losses,total_goals_scored=calc.gf,total_goals_conceded=calc.ga,all_time_points=calc.pts,total_seasons=seasons_calc.seasons,last_history_sync_at=now()
  from calc,seasons_calc where c.id=p_club_id;
end;
$function$;

create or replace function public.match_recount_club_stats_trigger()
returns trigger language plpgsql security definer set search_path to 'public' as $function$
declare v_club text;
begin
  if tg_op in ('UPDATE','DELETE') then for v_club in select distinct club_id from public.teams where id in (old.home_team_id,old.away_team_id) and club_id is not null loop perform public.recount_club_match_stats(v_club); end loop; end if;
  if tg_op in ('INSERT','UPDATE') then for v_club in select distinct club_id from public.teams where id in (new.home_team_id,new.away_team_id) and club_id is not null loop perform public.recount_club_match_stats(v_club); end loop; end if;
  return coalesce(new,old);
end;$function$;

drop trigger if exists trg_match_recount_club_stats on public.matches;
create trigger trg_match_recount_club_stats after insert or update or delete on public.matches for each row execute function public.match_recount_club_stats_trigger();

create or replace function public.team_recount_club_stats_trigger()
returns trigger language plpgsql security definer set search_path to 'public' as $function$
begin
  if tg_op in ('UPDATE','DELETE') and old.club_id is not null then perform public.recount_club_match_stats(old.club_id); end if;
  if tg_op in ('INSERT','UPDATE') and new.club_id is not null then perform public.recount_club_match_stats(new.club_id); end if;
  return coalesce(new,old);
end;$function$;

drop trigger if exists trg_team_recount_club_stats on public.teams;
create trigger trg_team_recount_club_stats after insert or update of club_id,tournament_id or delete on public.teams for each row execute function public.team_recount_club_stats_trigger();
