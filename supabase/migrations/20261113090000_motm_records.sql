-- Man of the Match was chosen on the Match Desk (matches.man_of_match_player_id / name, match_player_awards)
-- but never copied to player_match_records.player_of_match, which player pages, rankings, fantasy and Team of the Week read.
-- private.apply_motm(match) flags the winner's record (and clears others) whenever a MOTM is known for the match.
create or replace function private.apply_motm(p_match text) returns int
language plpgsql security definer set search_path to '' as $$
declare m public.matches; win uuid; nm text; n int;
begin
  select * into m from public.matches where id = p_match;
  if m.id is null then return 0; end if;
  -- 1) Match Desk player id (tournament player, player or profile id)
  if nullif(m.man_of_match_player_id, '') is not null then
    select r.id into win from public.player_match_records r
     where r.match_id = m.id and m.man_of_match_player_id in (r.tournament_player_id, r.player_id, r.profile_id)
     order by (r.tournament_player_id = m.man_of_match_player_id) desc nulls last limit 1;
  end if;
  -- 2) official MOTM award row
  if win is null then
    select r.id into win from public.match_player_awards a
      join public.player_match_records r on r.match_id = a.match_id
       and (r.tournament_player_id = a.tournament_player_id or r.profile_id = a.profile_id)
     where a.match_id = m.id and a.award_type in ('motm', 'man_of_the_match', 'player_of_match')
     order by a.updated_at desc nulls last limit 1;
  end if;
  -- 3) name, only when exactly one record in the match has it
  if win is null then
    nm := lower(trim(coalesce(nullif(m.man_of_match_name, ''),
            (select a.player_name from public.match_player_awards a where a.match_id = m.id and a.award_type in ('motm', 'man_of_the_match', 'player_of_match') order by a.updated_at desc nulls last limit 1))));
    if nm is not null and nm <> '' then
      select min(r.id::text)::uuid into win from public.player_match_records r
       where r.match_id = m.id and lower(trim(r.player_name)) = nm
      having count(*) = 1;
    end if;
  end if;
  if win is null then return 0; end if;  -- no MOTM known: leave records as they are
  update public.player_match_records r set player_of_match = (r.id = win)
   where r.match_id = m.id and r.player_of_match is distinct from (r.id = win);
  get diagnostics n = row_count;
  return n;
exception when others then
  raise warning 'apply_motm %: %', p_match, sqlerrm;
  return 0;
end $$;

-- Keep it in sync: at the end of every stats rebuild, when the Match Desk MOTM changes, and when an award is saved.
do $$ declare d text; begin
  d := pg_get_functiondef('private.rebuild_player_match_records(text)'::regprocedure);
  if position('apply_motm' in d) = 0 then
    d := regexp_replace(d, 'end;\s*\$function\$\s*$', E'  perform private.apply_motm($1);\nend;\n$function$\n');
    if position('apply_motm' in d) = 0 then raise exception 'rebuild patch did not apply'; end if;
    execute d;
  end if;
end $$;

create or replace function private.trg_motm_sync() returns trigger
language plpgsql security definer set search_path to '' as $$
begin
  if tg_table_name = 'matches' then perform private.apply_motm(new.id);
  else perform private.apply_motm(coalesce(new.match_id, old.match_id)); end if;
  return null;
end $$;

drop trigger if exists skor_motm_sync on public.matches;
create trigger skor_motm_sync after update of man_of_match_player_id, man_of_match_name on public.matches
  for each row when (old.man_of_match_player_id is distinct from new.man_of_match_player_id or old.man_of_match_name is distinct from new.man_of_match_name)
  execute function private.trg_motm_sync();
drop trigger if exists skor_motm_sync on public.match_player_awards;
create trigger skor_motm_sync after insert or update on public.match_player_awards
  for each row when (new.award_type in ('motm', 'man_of_the_match', 'player_of_match'))
  execute function private.trg_motm_sync();

-- Player page honours: one "Man of the Match" line counted per match (was split into "Motm" and "Man Of The Match").
do $$ declare d text; o text; begin
  d := pg_get_functiondef('public.skor_player_page(text)'::regprocedure);
  o := $o$select jsonb_build_object('type', 'award', 'label', initcap(replace(a.award_type, '_', ' ')), 'count', count(*), 'tournament', max(t.name)) h
        from public.match_player_awards a left join public.tournaments t on t.id = a.tournament_id
        where a.profile_id::text = p.id::text group by a.award_type$o$;
  if position(o in d) = 0 then
    if position('Man of the Match' in d) > 0 then return; end if;  -- already applied
    raise exception 'honours block not found';
  end if;
  d := replace(d, o, $n$select jsonb_build_object('type', 'award', 'label', lbl, 'count', count(distinct coalesce(a.match_id, a.id::text)), 'tournament', max(t.name)) h
        from (select a0.*, case when a0.award_type in ('motm', 'man_of_the_match', 'player_of_match') then 'Man of the Match' else initcap(replace(a0.award_type, '_', ' ')) end lbl
              from public.match_player_awards a0) a left join public.tournaments t on t.id = a.tournament_id
        where a.profile_id::text = p.id::text group by a.lbl$n$);
  execute d;
end $$;

-- Player page MOTM total also counts MOTM awards where the winner has no match record (scorer-only matches without a lineup).
do $$ declare d text; o text := $o$'totals', (select to_jsonb(tot) from tot),$o$; begin
  d := pg_get_functiondef('public.skor_player_page(text)'::regprocedure);
  if position(o in d) = 0 then return; end if;
  d := replace(d, o, $n$'totals', (select to_jsonb(tot) || jsonb_build_object('motm', greatest(tot.motm, (select count(distinct a.match_id) from public.match_player_awards a
        where (a.profile_id = p.id::text or a.tournament_player_id in (select tp.id::text from public.tournament_players tp where tp.profile_id::text = p.id::text))
          and a.award_type in ('motm', 'man_of_the_match', 'player_of_match')))) from tot),$n$);
  execute d;
end $$;

-- Backfill every match with a MOTM.
select count(*) filter (where private.apply_motm(id) > 0) matches_updated from public.matches m
where coalesce(m.man_of_match_name, '') <> '' or nullif(m.man_of_match_player_id, '') is not null
   or exists (select 1 from public.match_player_awards a where a.match_id = m.id);
