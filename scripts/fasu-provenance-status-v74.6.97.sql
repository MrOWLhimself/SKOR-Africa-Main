-- Align the FASU review lifecycle with the shared provenance lifecycle.
-- Keep base-table RLS and existing trigger authorization unchanged.
do $$
declare definition text;
begin
 select pg_get_functiondef(p.oid) into definition from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='private' and p.proname='sync_fasu_record_governance';
 if definition is null then raise exception 'FASU provenance trigger not found'; end if;
 definition:=replace(definition,
 'v_verification:=coalesce(to_jsonb(new)->>''verification_status'',''provisional'');',
 'v_verification:=case to_jsonb(new)->>''verification_status'' when ''draft'' then ''provisional'' when ''withdrawn'' then ''disputed'' else coalesce(to_jsonb(new)->>''verification_status'',''provisional'') end;');
 definition:=replace(definition,
 'if tg_table_name=''fasu_medals'' then v_verification:=''official''; end if;',
 'if tg_table_name=''fasu_medals'' and tg_op<>''DELETE'' then select case verification_status when ''draft'' then ''provisional'' when ''withdrawn'' then ''disputed'' else verification_status end into v_verification from public.fasu_results where id=new.result_id; v_verification:=coalesce(v_verification,''provisional''); end if;');
 execute definition;
end $$;
