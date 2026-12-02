create or replace function private.direct_player_squad_submit_v182() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.source='player_self_registration' then
  update public.team_registrations r set squad_submission_status='submitted',submitted_players_count=(select count(*) from public.tournament_players p where p.team_id=new.team_id and p.tournament_id=new.tournament_id and lower(coalesce(p.registration_status,''))<>'rejected'),players_submitted_at=now()
  where r.team_id=new.team_id and r.tournament_id=new.tournament_id and lower(coalesce(r.squad_submission_status,''))<>'approved';
 end if;
 return new;
end $$;
create trigger direct_player_squad_submit_v182 after insert on public.tournament_players for each row execute function private.direct_player_squad_submit_v182();
create or replace function private.approved_squad_guard_v182() returns trigger language plpgsql security definer set search_path='' as $$
declare tid text; tour text;
begin
 tid:=case when tg_op='DELETE' then old.team_id else new.team_id end;
 tour:=case when tg_op='DELETE' then old.tournament_id else new.tournament_id end;
 if auth.uid() is not null and not private.can_manage_tournament(tour) and (
 exists(select 1 from public.team_registrations r where r.team_id=tid and r.tournament_id=tour and lower(r.squad_submission_status)='approved') or
 (tg_op='UPDATE' and exists(select 1 from public.team_registrations r where r.team_id=old.team_id and r.tournament_id=old.tournament_id and lower(r.squad_submission_status)='approved'))
 ) then
  if tg_op<>'UPDATE' then raise exception 'This squad is approved and locked. Contact the organiser.'; end if;
  if (to_jsonb(new)-array['goals','assists','yellow_cards','red_cards','appearances','updated_at']) is distinct from (to_jsonb(old)-array['goals','assists','yellow_cards','red_cards','appearances','updated_at']) then raise exception 'This squad is approved and locked. Contact the organiser.'; end if;
 end if;
 if tg_op='DELETE' then return old; end if; return new;
end $$;
create trigger approved_squad_guard_v182 before insert or update or delete on public.tournament_players for each row execute function private.approved_squad_guard_v182();
create or replace function private.squad_review_guard_v182() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is not null and not private.can_manage_tournament(new.tournament_id) and (lower(coalesce(new.squad_submission_status,''))='approved' or lower(coalesce(old.squad_submission_status,''))='approved') and (new.squad_submission_status is distinct from old.squad_submission_status or new.squad_reviewed_by is distinct from old.squad_reviewed_by or new.squad_reviewed_at is distinct from old.squad_reviewed_at) then raise exception 'Only the organiser can approve or reopen this squad'; end if;
 return new;
end $$;
create trigger squad_review_guard_v182 before update on public.team_registrations for each row execute function private.squad_review_guard_v182();
create or replace function public.review_competition_squad_v182(p_registration_id text,p_decision text) returns jsonb language plpgsql security invoker set search_path='' as $$
declare r public.team_registrations; n int;
begin
 select * into r from public.team_registrations where id::text=p_registration_id for update;
 if r.id is null then raise exception 'Registration not found'; end if;
 if auth.uid() is null or not private.can_manage_tournament(r.tournament_id) then raise exception 'Organiser access required' using errcode='42501'; end if;
 if p_decision not in ('approved','rejected') then raise exception 'Invalid decision'; end if;
 select count(*) into n from public.tournament_players where team_id=r.team_id and tournament_id=r.tournament_id;
 if n=0 then raise exception 'No registered players to review'; end if;
 update public.tournament_players set status=case when p_decision='approved' then 'active' else 'rejected' end,registration_status=p_decision where team_id=r.team_id and tournament_id=r.tournament_id and lower(coalesce(status,'')) not in ('released','transferred_out','withdrawn','suspended');
 update public.team_registrations set squad_submission_status=p_decision,squad_reviewed_at=now(),squad_reviewed_by=auth.uid(),submitted_players_count=n where id=r.id;
 return jsonb_build_object('status',p_decision,'players',n);
end $$;
revoke all on function public.review_competition_squad_v182(text,text) from public,anon;
grant execute on function public.review_competition_squad_v182(text,text) to authenticated;
update public.team_registrations r set squad_submission_status='submitted',submitted_players_count=(select count(*) from public.tournament_players p where p.team_id=r.team_id and p.tournament_id=r.tournament_id),players_submitted_at=coalesce(r.players_submitted_at,now()::text) where lower(coalesce(r.squad_submission_status,'')) in ('','not_submitted') and exists(select 1 from public.tournament_players p where p.team_id=r.team_id and p.tournament_id=r.tournament_id and p.source='player_self_registration');
