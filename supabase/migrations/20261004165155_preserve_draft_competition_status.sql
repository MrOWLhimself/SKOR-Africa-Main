create or replace function private.sync_competition_status_from_tournaments(p_competition_id text)
returns void language plpgsql set search_path='' as $$
begin
update public.competitions c set status=case
when exists(select 1 from public.tournaments t where t.competition_id=p_competition_id)
and not exists(select 1 from public.tournaments t where t.competition_id=p_competition_id and lower(coalesce(t.status,''))<>'draft') then 'Draft'
when exists(select 1 from public.tournaments t where t.competition_id=p_competition_id and t.status in('Draft','Open','Live')) then 'Active'
when exists(select 1 from public.tournaments t where t.competition_id=p_competition_id) then 'Completed'
else c.status end,updated_at=now() where c.id=p_competition_id;
end; $$;
