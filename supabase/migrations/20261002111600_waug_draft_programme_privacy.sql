-- All public Games sections share the same draft-programme boundary.
do $$ declare definition text; begin
 definition:=pg_get_viewdef('private.waug_public_events'::regclass,true);
 if definition not ilike '%s.status%' then
  execute 'create or replace view private.waug_public_events with(security_invoker=true) as '||regexp_replace(definition,';\s*$','')||' where s.status not in (''draft'',''cancelled'')';
 end if;
end $$;
