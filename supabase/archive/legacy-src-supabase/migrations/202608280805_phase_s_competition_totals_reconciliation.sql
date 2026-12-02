create or replace function public.recalculate_competition_totals(p_competition_id text)
returns void
language plpgsql
security definer
set search_path to ''
as $$
begin
  if p_competition_id is null then return; end if;
  update public.competitions c
     set total_seasons = (select count(*)::int from public.seasons s where s.competition_id=p_competition_id),
         total_teams = (select count(distinct tm.id)::int from public.teams tm where tm.competition_id=p_competition_id),
         total_matches = (select count(*)::int from public.matches m where m.competition_id=p_competition_id),
         total_goals = (select coalesce(sum(coalesce(m.home_score,0)+coalesce(m.away_score,0)),0)::int from public.matches m where m.competition_id=p_competition_id),
         last_history_sync_at = now(),
         updated_at = now()
   where c.id=p_competition_id;
end;
$$;

revoke all on function public.recalculate_competition_totals(text) from public, anon, authenticated;
grant execute on function public.recalculate_competition_totals(text) to service_role;

create or replace function private.sync_competition_totals_from_row_change()
returns trigger
language plpgsql
security definer
set search_path to ''
as $$
begin
  if tg_op in ('UPDATE','DELETE') then
    perform public.recalculate_competition_totals(old.competition_id);
  end if;
  if tg_op in ('INSERT','UPDATE') and (tg_op <> 'UPDATE' or new.competition_id is distinct from old.competition_id) then
    perform public.recalculate_competition_totals(new.competition_id);
  elsif tg_op='INSERT' then
    perform public.recalculate_competition_totals(new.competition_id);
  end if;
  return coalesce(new,old);
end;
$$;

create or replace function private.sync_competition_totals_from_match_change()
returns trigger
language plpgsql
security definer
set search_path to ''
as $$
begin
  if tg_op='INSERT' then
    perform public.recalculate_competition_totals(new.competition_id);
  elsif tg_op='DELETE' then
    perform public.recalculate_competition_totals(old.competition_id);
  elsif tg_op='UPDATE' then
    if new.competition_id is distinct from old.competition_id then
      perform public.recalculate_competition_totals(old.competition_id);
      perform public.recalculate_competition_totals(new.competition_id);
    else
      perform public.recalculate_competition_totals(new.competition_id);
    end if;
  end if;
  return coalesce(new,old);
end;
$$;

drop trigger if exists trg_sync_competition_totals_matches on public.matches;
create trigger trg_sync_competition_totals_matches
after insert or delete or update of competition_id,status,home_score,away_score on public.matches
for each row execute function private.sync_competition_totals_from_match_change();

drop trigger if exists trg_sync_competition_totals_teams on public.teams;
create trigger trg_sync_competition_totals_teams
after insert or delete or update of competition_id on public.teams
for each row execute function private.sync_competition_totals_from_row_change();

drop trigger if exists trg_sync_competition_totals_seasons on public.seasons;
create trigger trg_sync_competition_totals_seasons
after insert or delete or update of competition_id on public.seasons
for each row execute function private.sync_competition_totals_from_row_change();

do $$ declare r record; begin
  for r in select id from public.competitions loop
    perform public.recalculate_competition_totals(r.id);
  end loop;
end $$;
