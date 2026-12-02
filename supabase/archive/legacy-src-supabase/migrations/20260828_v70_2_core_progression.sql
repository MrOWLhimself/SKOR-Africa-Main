create or replace function public.advance_validated_knockout_result(p_match_id text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  m public.matches%rowtype;
  s public.knockout_slots%rowtype;
  n public.knockout_slots%rowtype;
  winner_id text;
  winner_name text;
  loser_id text;
  loser_name text;
  hpen integer;
  apen integer;
  advanced boolean := false;
  next_side text;
begin
  select * into m from public.matches where id=p_match_id for update;
  if not found then return jsonb_build_object('advanced',false,'reason','match_not_found'); end if;
  if upper(coalesce(m.publication_status,'')) <> 'PUBLISHED' then
    return jsonb_build_object('advanced',false,'reason','result_not_published','match_id',m.id);
  end if;
  if lower(coalesce(m.stage,'')) not like '%knock%'
     and lower(coalesce(m.round_name,'')) not like '%final%'
     and lower(coalesce(m.round_name,'')) not like '%quarter%'
     and lower(coalesce(m.round_name,'')) not like '%round of%'
  then
    return jsonb_build_object('advanced',false,'reason','not_knockout','match_id',m.id);
  end if;

  hpen:=coalesce(m.home_score_pens,m.home_penalty_score);
  apen:=coalesce(m.away_score_pens,m.away_penalty_score);
  if coalesce(m.home_score,0)>coalesce(m.away_score,0) then
    winner_id:=m.home_team_id; winner_name:=m.home_team_name;
    loser_id:=m.away_team_id; loser_name:=m.away_team_name;
  elsif coalesce(m.away_score,0)>coalesce(m.home_score,0) then
    winner_id:=m.away_team_id; winner_name:=m.away_team_name;
    loser_id:=m.home_team_id; loser_name:=m.home_team_name;
  elsif coalesce(m.went_to_pens,false) and hpen is not null and apen is not null and hpen<>apen then
    if hpen>apen then
      winner_id:=m.home_team_id; winner_name:=m.home_team_name;
      loser_id:=m.away_team_id; loser_name:=m.away_team_name;
    else
      winner_id:=m.away_team_id; winner_name:=m.away_team_name;
      loser_id:=m.home_team_id; loser_name:=m.home_team_name;
    end if;
  else
    return jsonb_build_object('advanced',false,'reason','winner_unresolved','match_id',m.id);
  end if;

  select * into s
  from public.knockout_slots
  where match_id=p_match_id
  order by round_number,slot_number
  limit 1;

  if not found then
    return jsonb_build_object('advanced',false,'reason','no_managed_knockout_slot','match_id',m.id,'winner_team_id',winner_id,'winner_team_name',winner_name);
  end if;

  update public.knockout_slots
  set winner_team_id=winner_id,
      home_score_90=m.home_score,
      away_score_90=m.away_score,
      home_score_pens=hpen,
      away_score_pens=apen,
      went_to_pens=coalesce(m.went_to_pens,false),
      status='Completed'
  where id=s.id;

  if not coalesce(s.is_final,false) and lower(coalesce(s.round_name,'')) not like '%3rd%' then
    select * into n
    from public.knockout_slots
    where tournament_id=s.tournament_id
      and round_number=s.round_number+1
      and slot_number=ceil(s.slot_number::numeric/2)::integer
      and lower(coalesce(round_name,'')) not like '%3rd%'
    order by is_final desc, slot_number
    limit 1;

    if found then
      next_side:=case when mod(s.slot_number,2)=1 then 'home' else 'away' end;
      if next_side='home' then
        update public.knockout_slots
        set home_team_id=winner_id,home_team_name=winner_name
        where id=n.id;
        if n.match_id is not null then
          update public.matches
          set home_team_id=winner_id,home_team_name=winner_name,updated_at=now()
          where id=n.match_id;
        end if;
      else
        update public.knockout_slots
        set away_team_id=winner_id,away_team_name=winner_name
        where id=n.id;
        if n.match_id is not null then
          update public.matches
          set away_team_id=winner_id,away_team_name=winner_name,updated_at=now()
          where id=n.match_id;
        end if;
      end if;
      advanced:=true;
    end if;
  end if;

  -- Populate a configured third-place playoff from semi-final losers.
  if lower(coalesce(s.round_name,'')) like '%semi%' then
    select * into n
    from public.knockout_slots
    where tournament_id=s.tournament_id
      and lower(coalesce(round_name,'')) like '%3rd%'
    order by slot_number
    limit 1;
    if found then
      if s.slot_number=1 then
        update public.knockout_slots set home_team_id=loser_id,home_team_name=loser_name where id=n.id;
        if n.match_id is not null then update public.matches set home_team_id=loser_id,home_team_name=loser_name,updated_at=now() where id=n.match_id; end if;
      elsif s.slot_number=2 then
        update public.knockout_slots set away_team_id=loser_id,away_team_name=loser_name where id=n.id;
        if n.match_id is not null then update public.matches set away_team_id=loser_id,away_team_name=loser_name,updated_at=now() where id=n.match_id; end if;
      end if;
    end if;
  end if;

  return jsonb_build_object(
    'advanced',advanced,'match_id',m.id,'slot_id',s.id,
    'winner_team_id',winner_id,'winner_team_name',winner_name,
    'loser_team_id',loser_id,'loser_team_name',loser_name,
    'next_slot_id',n.id
  );
end;
$$;

create or replace function public.v70_full_time_and_publish(p_match_id text, p_mutation_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_full_time jsonb;
  v_publish jsonb;
  v_progression jsonb;
  v_completion jsonb := null;
  v_checklist jsonb := null;
  v_match public.matches%rowtype;
begin
  if not private.can_manage_match(p_match_id) and not private.current_user_is_admin() then
    raise exception 'Organizer permission required';
  end if;

  select * into v_match from public.matches where id=p_match_id for update;
  if not found then raise exception 'Match not found'; end if;

  if lower(coalesce(v_match.status,'')) not in ('completed','finished','full time','full-time','ft','ended','closed') then
    v_full_time:=public.phase5_mark_full_time(p_match_id,p_mutation_id);
  else
    v_full_time:=jsonb_build_object('already_full_time',true);
  end if;

  v_publish:=public.close_match_and_publish_result(p_match_id,false,null);
  v_progression:=public.advance_validated_knockout_result(p_match_id);

  select * into v_match from public.matches where id=p_match_id;
  if lower(coalesce(v_match.round_name,'')) like '%final%'
     and lower(coalesce(v_match.round_name,'')) not like '%semi%'
  then
    begin
      v_checklist:=public.get_competition_completion_checklist_v68_3(v_match.tournament_id);
      if coalesce((v_checklist->>'ready_to_complete')::boolean,false) then
        v_completion:=public.complete_competition_v68_3(v_match.tournament_id);
      end if;
    exception when others then
      v_completion:=jsonb_build_object('completed',false,'reason',sqlerrm);
    end;
  end if;

  return jsonb_build_object(
    'ok',true,
    'match_id',p_match_id,
    'status','Completed',
    'publication_status','PUBLISHED',
    'full_time',v_full_time,
    'publication',v_publish,
    'progression',v_progression,
    'completion_checklist',v_checklist,
    'competition_completion',v_completion
  );
end;
$$;
