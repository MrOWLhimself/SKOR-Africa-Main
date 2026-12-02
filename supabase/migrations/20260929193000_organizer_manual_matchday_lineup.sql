-- Organizers may transcribe a physical team sheet through the same
-- canonical draft/submission RPC used by a club manager. The RPC records
-- auth.uid() as submitted_by and the canonical players as lineup rows.
create or replace function private.phase3_can_prepare_lineup(p_match_id text,p_team_id text)
returns boolean language sql stable security definer set search_path='' as $$
  select private.phase2_has_club_permission(coalesce(t.club_id,t.id),'lineups.prepare')
      or private.phase2_has_club_permission(t.id,'lineups.prepare')
      or private.can_manage_team(p_team_id)
      or private.phase3_can_review_lineup(p_match_id)
  from public.matches m join public.teams t on t.id=p_team_id
  where m.id=p_match_id and p_team_id in (m.home_team_id,m.away_team_id)
$$;

-- A registered player from another tournament must never be copied into
-- this fixture's official lineup, even if they have the same club/team id.
create or replace function private.phase3_validate_players(p_match_id text,p_team_id text,p_players jsonb)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare v_errors jsonb:='[]'::jsonb; v_total int; v_starters int; v_captains int; v_goalkeepers int;
begin
 if jsonb_typeof(p_players)<>'array' then return jsonb_build_object('valid',false,'errors',jsonb_build_array('Players must be an array.'),'warnings','[]'::jsonb); end if;
 select count(*),count(*) filter(where coalesce((x->>'is_starting')::boolean,false)),count(*) filter(where coalesce((x->>'is_captain')::boolean,false)),count(*) filter(where coalesce((x->>'is_goalkeeper')::boolean,false))
 into v_total,v_starters,v_captains,v_goalkeepers from jsonb_array_elements(p_players)x;
 if v_total<11 or v_total>23 then v_errors:=v_errors||jsonb_build_array(format('Matchday squad requires between 11 and 23 players. You selected %s.',v_total)); end if;
 if v_starters<>11 then v_errors:=v_errors||jsonb_build_array(format('Starting XI requires 11 players. You currently have %s.',v_starters)); end if;
 if v_captains<>1 then v_errors:=v_errors||jsonb_build_array('Select exactly one captain.'); end if;
 if v_goalkeepers<1 then v_errors:=v_errors||jsonb_build_array('Select at least one goalkeeper in the Starting XI.'); end if;
 if exists(select 1 from jsonb_array_elements(p_players)x group by x->>'tournament_player_id' having count(*)>1) then v_errors:=v_errors||jsonb_build_array('The same player cannot be selected twice.'); end if;
 if exists(select 1 from jsonb_array_elements(p_players)x where nullif(x->>'jersey_number','') is not null group by x->>'jersey_number' having count(*)>1) then v_errors:=v_errors||jsonb_build_array('Duplicate shirt numbers are not allowed.'); end if;
 if exists(select 1 from jsonb_array_elements(p_players)x
   join public.matches m on m.id=p_match_id
   left join public.tournament_players tp on tp.id=x->>'tournament_player_id'
   where tp.id is null or tp.team_id<>p_team_id or tp.tournament_id is distinct from m.tournament_id
      or (tp.profile_id is null and tp.sport_person_id is null))
 then v_errors:=v_errors||jsonb_build_array('Every player must have a canonical identity and be registered for this team and tournament.'); end if;
 return jsonb_build_object('valid',jsonb_array_length(v_errors)=0,'errors',v_errors,'warnings','[]'::jsonb);
end$$;
