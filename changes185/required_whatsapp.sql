create or replace function private.require_competition_whatsapp_v185() returns trigger language plpgsql set search_path='' as $$
begin
 new.organizer_whatsapp:=regexp_replace(trim(coalesce(new.organizer_whatsapp,'')),'[[:space:]().-]','','g');
 if new.organizer_whatsapp !~ '^\+[1-9][0-9]{7,14}$' then raise exception 'Enter an organiser WhatsApp number with country code, for example +2348012345678.' using errcode='23514'; end if;
 return new;
end $$;
create trigger require_competition_whatsapp_v185 before insert or update of organizer_whatsapp on public.competitions for each row execute function private.require_competition_whatsapp_v185();
do $$
declare body text;
begin
 select pg_get_functiondef(oid) into body from pg_proc where pronamespace='public'::regnamespace and proname='finalize_competition_wizard';
 body:=replace(body,'location_state,description,organizer_name)','location_state,description,organizer_name,organizer_whatsapp)');
 body:=replace(body,'w.configuration->>''organizer_name'') returning id into c_id','w.configuration->>''organizer_name'',w.configuration->>''organizer_whatsapp'') returning id into c_id');
 execute body;
end $$;
