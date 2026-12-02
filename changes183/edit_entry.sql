create or replace function private.edit_competition_player_v183(p_player_id text,p_changes jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare p public.tournament_players; cid text; shirt integer;
begin
 if auth.uid() is null then raise exception 'Sign in to edit your entry'; end if;
 select * into p from public.tournament_players where id=p_player_id;
 if p.id is null then raise exception 'Player entry not found'; end if;
 select club_id into cid from public.teams where id=p.team_id;
 if not coalesce((p.claimed_by_user_id=auth.uid() or p.user_id=auth.uid()::text or private.can_manage_team(p.team_id) or private.can_manage_club(cid) or private.phase2_has_club_permission(cid,'lineups.prepare')),false) then raise exception 'You cannot edit this player entry' using errcode='42501'; end if;
 perform 1 from public.team_registrations where team_id=p.team_id and tournament_id=p.tournament_id for update;
 if exists(select 1 from public.team_registrations where team_id=p.team_id and tournament_id=p.tournament_id and lower(squad_submission_status)='approved') then raise exception 'This squad is approved and locked. Contact the organiser.'; end if;
 if exists(select 1 from jsonb_object_keys(p_changes) k where k not in ('display_name','position','jersey_number','photo_url','player_phone')) then raise exception 'Unsupported player field'; end if;
 if p_changes ? 'display_name' and length(trim(coalesce(p_changes->>'display_name','')))<2 then raise exception 'Enter the player full name'; end if;
 if p_changes ? 'jersey_number' then shirt:=nullif(p_changes->>'jersey_number','')::integer; if shirt<1 or shirt>999 then raise exception 'Shirt number must be between 1 and 999'; end if; end if;
 update public.tournament_players set display_name=case when p_changes ? 'display_name' then trim(p_changes->>'display_name') else display_name end, position=case when p_changes ? 'position' then p_changes->>'position' else position end,jersey_number=case when p_changes ? 'jersey_number' then shirt else jersey_number end,photo_url=case when p_changes ? 'photo_url' then p_changes->>'photo_url' else photo_url end,player_phone=case when p_changes ? 'player_phone' then p_changes->>'player_phone' else player_phone end where id=p.id;
 return jsonb_build_object('success',true,'player_id',p.id);
end $$;
revoke all on function private.edit_competition_player_v183(text,jsonb) from public,anon;
grant execute on function private.edit_competition_player_v183(text,jsonb) to authenticated;
create or replace function public.edit_competition_player_v183(p_player_id text,p_changes jsonb) returns jsonb language sql security invoker set search_path='' as $$ select private.edit_competition_player_v183(p_player_id,p_changes) $$;
revoke all on function public.edit_competition_player_v183(text,jsonb) from public,anon;
grant execute on function public.edit_competition_player_v183(text,jsonb) to authenticated;
