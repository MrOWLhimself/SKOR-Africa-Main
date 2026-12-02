create or replace function public.organizer_team_manage_v1(p_tournament_id text,p_team_id text,p_action text,p_updates jsonb default '{}'::jsonb)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare t public.teams; result public.teams; k text; team_exists boolean;
begin
 if auth.uid() is null or not private.can_manage_tournament(p_tournament_id) then raise exception 'Organizer access required' using errcode='42501'; end if;
 select * into t from public.teams where id=p_team_id and tournament_id=p_tournament_id for update;
 team_exists:=found;
 if not team_exists then
  if p_action<>'delete' or not exists(select 1 from public.team_registrations where tournament_id=p_tournament_id and (team_id=p_team_id or (team_id is null and id::text=p_team_id))) then raise exception 'Team not found in this tournament'; end if;
  t.id:=p_team_id; t.tournament_id:=p_tournament_id;
 end if;
 if p_action='delete' then
  if coalesce(t.amount_paid,0)>0 or exists(select 1 from public.payment_records where team_id=t.id) then raise exception 'This team has payment records. Keep the team for payment history.'; end if;
  if exists(select 1 from public.matches where home_team_id=t.id or away_team_id=t.id) or exists(select 1 from public.match_events where team_id=t.id) or exists(select 1 from public.match_lineup_players where team_id=t.id) then raise exception 'This team has fixtures or match records. Resolve its fixtures before deletion; played match history must be retained.'; end if;
  if exists(select 1 from public.tournament_players where team_id=t.id) then raise exception 'This team has registered players. Resolve its competition squad before deleting the team.'; end if;
  if exists(select 1 from public.standings where team_id=t.id and coalesce(played,0)>0) then raise exception 'This team has played matches and cannot be deleted.'; end if;
  delete from public.standings where team_id=t.id and tournament_id=p_tournament_id;
  delete from public.team_registrations where (team_id=t.id or (team_id is null and id::text=p_team_id)) and tournament_id=p_tournament_id;
  if exists(select 1 from public.standings where team_id=t.id) or exists(select 1 from public.team_registrations where team_id=t.id) then raise exception 'Linked records could not be removed. Contact an administrator.'; end if;
  delete from public.teams where id=t.id;
  if team_exists and not found then raise exception 'Team deletion was not permitted'; end if;
  return jsonb_build_object('deleted',true,'team_id',t.id);
 elsif p_action='update' then
  if jsonb_typeof(p_updates)<>'object' then raise exception 'Invalid updates'; end if;
  for k in select jsonb_object_keys(p_updates) loop
   if k not in ('name','short_code','logo_url','coach_name','captain_name','captain_whatsapp','home_town','team_colours','registration_status','amount_paid','payment_status') then raise exception 'Field is not editable: %',k; end if;
  end loop;
  if p_updates ? 'name' and length(trim(coalesce(p_updates->>'name','')))=0 then raise exception 'Team name is required'; end if;
  if p_updates ? 'registration_status' and p_updates->>'registration_status' not in ('Pending','Confirmed','Rejected','Paid','Partial') then raise exception 'Invalid registration status'; end if;
  result:=jsonb_populate_record(t,p_updates);
  update public.teams set name=trim(result.name),short_code=upper(trim(result.short_code)),logo_url=result.logo_url,coach_name=result.coach_name,captain_name=result.captain_name,captain_whatsapp=result.captain_whatsapp,home_town=result.home_town,team_colours=result.team_colours,registration_status=result.registration_status,amount_paid=result.amount_paid,payment_status=result.payment_status where id=t.id returning * into result;
  if not found then raise exception 'Team update was not permitted'; end if;
  update public.team_registrations set display_name=result.name,team_name=result.name,captain_name=result.captain_name,captain_whatsapp=result.captain_whatsapp where team_id=t.id and tournament_id=p_tournament_id;
  update public.standings set team_name=result.name where team_id=t.id and tournament_id=p_tournament_id;
  return to_jsonb(result);
 end if;
 raise exception 'Unknown team action';
end $$;
revoke all on function public.organizer_team_manage_v1(text,text,text,jsonb) from public,anon;
grant execute on function public.organizer_team_manage_v1(text,text,text,jsonb) to authenticated;
