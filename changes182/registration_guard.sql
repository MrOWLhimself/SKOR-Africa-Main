create or replace function private.squad_review_guard_v182() returns trigger language plpgsql security definer set search_path='' as $$
declare tour text;
begin
 tour:=case when tg_op='DELETE' then old.tournament_id else new.tournament_id end;
 if auth.uid() is not null and not private.can_manage_tournament(tour) then
  if tg_op='INSERT' then
   if lower(coalesce(new.squad_submission_status,''))='approved' then raise exception 'Only the organiser can approve this squad'; end if;
  elsif tg_op='DELETE' then
   if lower(coalesce(old.squad_submission_status,''))='approved' then raise exception 'This squad is approved and locked. Contact the organiser.'; end if;
  elsif lower(coalesce(new.squad_submission_status,''))='approved' or lower(coalesce(old.squad_submission_status,''))='approved' then
   if new.squad_submission_status is distinct from old.squad_submission_status or new.squad_reviewed_by is distinct from old.squad_reviewed_by or new.squad_reviewed_at is distinct from old.squad_reviewed_at or new.team_id is distinct from old.team_id or new.tournament_id is distinct from old.tournament_id then raise exception 'Only the organiser can approve or reopen this squad'; end if;
  end if;
 end if;
 if tg_op='DELETE' then return old; end if; return new;
end $$;
drop trigger squad_review_guard_v182 on public.team_registrations;
create trigger squad_review_guard_v182 before insert or update or delete on public.team_registrations for each row execute function private.squad_review_guard_v182();
