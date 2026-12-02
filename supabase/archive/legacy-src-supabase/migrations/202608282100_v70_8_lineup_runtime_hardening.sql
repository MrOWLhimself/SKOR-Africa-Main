-- SKOR V70.8 lineup runtime hardening
-- Production migration name: v70_8_lineup_runtime_hardening

create or replace function private.phase3_validate_players(p_match_id text, p_team_id text, p_players jsonb)
returns jsonb
language plpgsql
stable security definer
set search_path to ''
as $function$
declare
  v_errors jsonb := '[]'::jsonb;
  v_warnings jsonb := '[]'::jsonb;
  v_total int;
  v_starters int;
  v_captains int;
  v_starting_goalkeepers int;
  v_match public.matches%rowtype;
begin
  if jsonb_typeof(p_players) <> 'array' then
    return jsonb_build_object('valid',false,'errors',jsonb_build_array('Players must be an array.'),'warnings',v_warnings);
  end if;
  select * into v_match from public.matches where id = p_match_id;
  if not found or p_team_id not in (v_match.home_team_id, v_match.away_team_id) then
    return jsonb_build_object('valid',false,'errors',jsonb_build_array('Team is not playing in this fixture.'),'warnings',v_warnings);
  end if;
  select count(*),
         count(*) filter (where coalesce((x->>'is_starting')::boolean,false)),
         count(*) filter (where coalesce((x->>'is_captain')::boolean,false)),
         count(*) filter (where coalesce((x->>'is_starting')::boolean,false) and coalesce((x->>'is_goalkeeper')::boolean,false))
    into v_total,v_starters,v_captains,v_starting_goalkeepers
  from jsonb_array_elements(p_players) x;
  if v_total<11 or v_total>23 then v_errors:=v_errors||jsonb_build_array(format('Matchday squad requires between 11 and 23 players. You selected %s.',v_total)); end if;
  if v_starters<>11 then v_errors:=v_errors||jsonb_build_array(format('Starting XI requires 11 players. You currently have %s.',v_starters)); end if;
  if v_captains<>1 then v_errors:=v_errors||jsonb_build_array('Select exactly one captain.'); end if;
  if v_starting_goalkeepers<1 then v_errors:=v_errors||jsonb_build_array('Select a goalkeeper in the Starting XI.'); end if;
  if exists(select 1 from jsonb_array_elements(p_players)x group by x->>'tournament_player_id' having count(*)>1) then v_errors:=v_errors||jsonb_build_array('The same player cannot be selected twice.'); end if;
  if exists(select 1 from jsonb_array_elements(p_players)x where nullif(x->>'jersey_number','') is not null group by x->>'jersey_number' having count(*)>1) then v_errors:=v_errors||jsonb_build_array('Duplicate shirt numbers are not allowed.'); end if;
  if exists(
    select 1
    from jsonb_array_elements(p_players) x
    left join public.tournament_players tp on tp.id=x->>'tournament_player_id'
    where tp.id is null
       or tp.team_id<>p_team_id
       or (coalesce(tp.tournament_id,'')<>'' and tp.tournament_id<>coalesce(v_match.tournament_id,''))
       or lower(coalesce(nullif(tp.status,''),nullif(tp.registration_status,''),'legacy')) in ('pending','pending_approval','submitted','rejected','declined','suspended','inactive','released')
  ) then v_errors:=v_errors||jsonb_build_array('One or more players are not approved for this competition squad.'); end if;
  return jsonb_build_object('valid',jsonb_array_length(v_errors)=0,'errors',v_errors,'warnings',v_warnings);
end
$function$;

create or replace function public.review_lineup(p_submission_id uuid, p_action text, p_note text default null::text)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $function$
declare s public.match_lineup_submissions%rowtype; a text:=upper(p_action); v_status text;
begin
  select * into s from public.match_lineup_submissions where id=p_submission_id for update;
  if not found then raise exception 'Lineup not found'; end if;
  if not private.phase3_can_review_lineup(s.match_id) then raise exception 'You cannot review this competition lineup'; end if;
  if a not in('APPROVE','APPROVE_AND_LOCK','REQUEST_CHANGES','REJECT','LOCK') then raise exception 'Unsupported review action'; end if;
  if a in('APPROVE','APPROVE_AND_LOCK') and upper(s.status) not in('SUBMITTED','UNDER_REVIEW') then raise exception 'Only submitted lineups can be approved'; end if;
  if a in('REQUEST_CHANGES','REJECT') and coalesce(length(trim(p_note)),0)<3 then raise exception 'Enter a reason or change note'; end if;
  if a='LOCK' and upper(s.status)<>'APPROVED' then raise exception 'Only approved lineups can be locked'; end if;
  v_status:=case a when 'APPROVE' then 'APPROVED' when 'APPROVE_AND_LOCK' then 'LOCKED' when 'REQUEST_CHANGES' then 'CHANGES_REQUESTED' when 'REJECT' then 'REJECTED' else 'LOCKED' end;
  update public.match_lineup_submissions set status=v_status,reviewed_by=auth.uid(),reviewed_at=now(),approved_by=case when a in('APPROVE','APPROVE_AND_LOCK') then auth.uid() else approved_by end,approved_at=case when a in('APPROVE','APPROVE_AND_LOCK') then now() else approved_at end,locked_by=case when a in('LOCK','APPROVE_AND_LOCK') then auth.uid() else locked_by end,locked_at=case when a in('LOCK','APPROVE_AND_LOCK') then now() else locked_at end,change_request_notes=case when a='REQUEST_CHANGES' then p_note else null end,rejection_reason=case when a='REJECT' then p_note else null end,updated_at=now() where id=s.id;
  insert into public.match_lineup_audit(submission_id,match_id,team_id,action,actor_id,version_number,details) values(s.id,s.match_id,s.team_id,a,auth.uid(),s.current_version,jsonb_build_object('note',p_note));
  return jsonb_build_object('success',true,'status',v_status);
end
$function$;

revoke execute on function public.review_lineup(uuid,text,text) from public, anon;
grant execute on function public.review_lineup(uuid,text,text) to authenticated;
