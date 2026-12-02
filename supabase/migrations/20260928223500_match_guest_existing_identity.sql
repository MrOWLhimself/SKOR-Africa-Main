-- Explicit, authorized guest creation for a match. The profile remains the shared identity.
create or replace function public.resolve_match_guest_player(p_match_id text,p_team_id text,p_name text,p_jersey integer default null)
returns jsonb language plpgsql security definer set search_path='' as $function$
declare v_match public.matches%rowtype; v_team public.teams%rowtype; v_name text; v_player public.tournament_players%rowtype; v_profile text; v_player_id text;
begin
 if auth.uid() is null or not private.can_manage_match(p_match_id) then raise exception 'Not authorized to manage this match'; end if;
 select * into v_match from public.matches where id=p_match_id;
 if not found or p_team_id not in (v_match.home_team_id,v_match.away_team_id) then raise exception 'Team is not playing this match'; end if;
 v_name:=regexp_replace(trim(coalesce(p_name,'')),'[[:space:]]+',' ','g');
 if length(v_name)<3 or length(v_name)>120 then raise exception 'Enter the player full name (3 to 120 characters)'; end if;
 if p_jersey is not null and (p_jersey<1 or p_jersey>99) then raise exception 'Jersey number must be between 1 and 99'; end if;
 select * into v_player from public.tournament_players
 where tournament_id=v_match.tournament_id and team_id=p_team_id and lower(trim(display_name))=lower(v_name)
 order by created_at limit 1;
 if found then
   if v_player.profile_id is null then
     v_profile:=gen_random_uuid()::text; v_player_id:=gen_random_uuid()::text;
     insert into public.player_profiles(id,full_name,jersey_number,is_public,created_by)
       values(v_profile,v_player.display_name,coalesce(v_player.jersey_number,p_jersey),true,auth.uid());
     insert into public.players(id,display_name,profile_id,jersey_number)
       values(v_player_id,v_player.display_name,v_profile,coalesce(v_player.jersey_number,p_jersey));
     update public.tournament_players set profile_id=v_profile,identity_status='provisional',
       claim_status=case when claim_status='claimed' then claim_status else 'linked' end
       where id=v_player.id returning * into v_player;
   end if;
   return jsonb_build_object('player_id',v_player.profile_id,'profile_id',v_player.profile_id,'tournament_player_id',v_player.id,'display_name',v_player.display_name,'created',false);
 end if;
 select * into v_team from public.teams where id=p_team_id;
 v_profile:=gen_random_uuid()::text; v_player_id:=gen_random_uuid()::text;
 insert into public.player_profiles(id,full_name,jersey_number,is_public,created_by)
 values(v_profile,v_name,p_jersey,true,auth.uid());
 insert into public.players(id,display_name,profile_id,jersey_number)
 values(v_player_id,v_name,v_profile,p_jersey);
 insert into public.tournament_players(id,tournament_id,season_id,competition_id,team_id,club_id,profile_id,display_name,jersey_number,status,registration_status,identity_status)
 values(gen_random_uuid()::text,v_match.tournament_id,v_match.season_id,v_match.competition_id,p_team_id,v_team.club_id,v_profile,v_name,p_jersey,'active','approved','provisional') returning * into v_player;
 return jsonb_build_object('player_id',v_profile,'profile_id',v_profile,'tournament_player_id',v_player.id,'display_name',v_name,'created',true);
end $function$;
revoke all on function public.resolve_match_guest_player(text,text,text,integer) from public,anon;
grant execute on function public.resolve_match_guest_player(text,text,text,integer) to authenticated;
