-- The 4 empty "PRE-SEMESTER CUP" competitions (created the same minute, no seasons or tournaments) and corrected totals.
do $$
declare ids text[]; r record;
begin
  select array_agg(c.id) into ids from public.competitions c
  where c.name ilike 'PRE-SEMESTER CUP%'
    and not exists (select 1 from public.seasons s where s.competition_id = c.id)
    and not exists (select 1 from public.tournaments t where t.competition_id = c.id);
  if ids is null then return; end if;
  for r in select c.table_name from information_schema.columns c
           join information_schema.tables tb on tb.table_schema = 'public' and tb.table_name = c.table_name and tb.table_type = 'BASE TABLE'
           where c.table_schema = 'public' and c.column_name = 'competition_id' and c.table_name not in ('competitions','seasons','tournaments')
  loop
    execute format('delete from public.%I where competition_id::text = any($1)', r.table_name) using ids;
  end loop;
  delete from public.competitions where id = any(ids);
end $$;

-- Competition totals shown on the competition page = sum of its editions.
update public.competitions c set total_goals = x.goals
from (select tr.competition_id, coalesce(sum(coalesce(m.home_score,0) + coalesce(m.away_score,0)), 0) goals
      from public.matches m join public.tournaments tr on tr.id = m.tournament_id
      where lower(coalesce(m.status,'')) in ('completed','finished','ended','full_time')
      group by tr.competition_id) x
where x.competition_id = c.id and c.total_goals is distinct from x.goals;
