set lock_timeout='5s';set statement_timeout='30s';
do $patch$ declare b text; begin select pg_get_functiondef('private.football_event_rules_v161()'::regprocedure) into b;
b:=replace(b,'    select count(distinct metadata', $new$    if exists(select 1 from public.match_events where match_id=m.id and team_id=new.team_id and metadata->>'substitution_window_id'=wid and (minute is distinct from new.minute or period is distinct from new.period)) then raise exception 'A substitution opportunity can only be shared at the same official minute and period';end if;
    select count(distinct metadata$new$);execute b;end $patch$;
