set lock_timeout='5s';set statement_timeout='30s';
do $patch$ declare b text; begin
 select pg_get_functiondef('private.football_kickoff_rules_v161()'::regprocedure) into b;
 b:=replace(b,$old$lower(coalesce(nullif(new.sport,''),'football'))$old$,$new$lower(coalesce(nullif(new.sport,''),(select nullif(sport,'') from public.tournaments where id=new.tournament_id),'football'))$new$);
 b:=replace(b,'new.football_rule_snapshot:=r;','new.football_rule_snapshot:=r-''updated_by'';');execute b;
 select pg_get_functiondef('private.football_event_rules_v161()'::regprocedure) into b;
 b:=replace(b,$old$lower(coalesce(nullif(m.sport,''),'football'))$old$,$new$lower(coalesce(nullif(m.sport,''),(select nullif(sport,'') from public.tournaments where id=m.tournament_id),'football'))$new$);execute b;
 select pg_get_functiondef('private.football_rules_v161(text,jsonb)'::regprocedure) into b;
 b:=replace(b,' if p_rules is not null then', $new$ if exists(select 1 from public.tournaments where id=p_tournament_id and lower(coalesce(nullif(sport,''),'football'))<>'football') then raise exception 'These match controls apply to 11-a-side football';end if;
 if p_rules is not null then$new$);execute b;
 select pg_get_functiondef('private.phase8_recalculate_match_stats(text)'::regprocedure) into b;
 b:=replace(b,' if m.waug_event_id is not null then', $new$ if lower(coalesce(nullif(m.sport,''),(select nullif(sport,'') from public.tournaments where id=m.tournament_id),'football'))<>'football' then return jsonb_build_object('status','SOURCE_MANAGED');end if;
 if m.waug_event_id is not null then$new$);execute b;
end $patch$;
