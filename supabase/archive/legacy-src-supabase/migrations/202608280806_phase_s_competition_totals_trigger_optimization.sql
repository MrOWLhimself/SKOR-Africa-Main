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
