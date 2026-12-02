create or replace function private.guard_prepared_knockout_v155() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if exists(select 1 from public.competition_stages k where k.tournament_id=new.tournament_id and k.stage_type='knockout' and new.stage_id in(k.id,'stage-projection-'||k.id)
   and lower(k.status) in('draft','prepared') and exists(select 1 from public.competition_stages g where g.season_id=k.season_id and g.stage_type='group' and g.order_index<k.order_index and lower(g.status) not in('completed','finished','ended')))
   and lower(coalesce(new.status,'')) in('scheduled','upcoming','pending','draft') then new.publication_status:='DRAFT';end if;
 return new;
end $$;
revoke all on function private.guard_prepared_knockout_v155() from public,anon,authenticated;
create trigger guard_prepared_knockout_v155 before insert or update on public.matches for each row execute function private.guard_prepared_knockout_v155();
update public.matches set publication_status='DRAFT' where tournament_id='74e77cd2-57cb-4b07-9934-6cf2ae9f7681' and stage_id='stage-projection-54fac161-7b3b-479a-8639-07ce30df20f0' and lower(status) in('scheduled','upcoming','pending');
