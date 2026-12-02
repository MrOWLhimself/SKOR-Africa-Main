create or replace function private.queue_publication_notice() returns trigger language plpgsql security definer set search_path='' as $$
declare v_email text; v_url text;
begin
  if new.created_by is null or coalesce(new.is_public,false) is not true
    or lower(coalesce(new.status,'')) in ('draft','pending','prototype')
    or (coalesce(old.is_public,false) is true and lower(coalesce(old.status,'')) not in ('draft','pending','prototype'))
    then return new; end if;
  if tg_table_name='tournaments' and nullif(to_jsonb(new)->>'competition_id','') is not null then return new; end if;
  select email into v_email from auth.users where id=new.created_by and deleted_at is null;
  if v_email is null then return new; end if;
  v_url:=case when tg_table_name='competitions' then '/competition/'||coalesce(nullif(new.slug,''),new.id)
              else '/tournament/'||coalesce(nullif(new.slug,''),new.id) end;
  insert into private.communication_jobs(event_key,kind,recipient_user_id,recipient_email,subject,body,action_url)
    values('publication:'||tg_table_name||':'||new.id,'publication',new.created_by,v_email,
      new.name||' is published on SKOR Africa',
      'Your '||case when tg_table_name='competitions' then 'competition' else 'tournament' end||' '||new.name||' is now public. View and share its page: https://skor.africa'||v_url,v_url)
    on conflict(event_key) do nothing;
  if found then
    insert into public.app_notifications(user_id,type,title,body,action_url,entity_type,entity_id)
      values(new.created_by,'publication',new.name||' is published','Your public page is ready to share.',v_url,tg_table_name,new.id);
  end if;
  return new;
end $$;
