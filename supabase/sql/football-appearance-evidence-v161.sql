set lock_timeout='5s';set statement_timeout='30s';
create function private.football_appearance_v161(r public.player_match_records) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.matches m where m.id=r.match_id and lower(coalesce(m.result_type,''))<>'walkover' and (m.actual_kickoff_at is not null or lower(m.status) in('live','completed','finished','ended','closed')) and
 (r.is_starter or r.evidence_source='organizer_confirmation'
 or exists(select 1 from public.match_lineup_players lp where lp.match_id=r.match_id and coalesce(r.tournament_player_id,r.profile_id) in(lp.tournament_player_id,lp.player_id) and (lp.is_starting or lp.subbed_in_minute is not null))
 or exists(select 1 from public.match_events e where e.match_id=r.match_id and e.player_id in(r.tournament_player_id,r.profile_id) and private.event_is_verified(e.status) and e.event_type in('goal','penalty_goal','penalty_miss','own_goal','assist','goalkeeper_save','penalty_saved','shot','shot_on_target','shot_off_target','foul','foul_won','offside','sub_on') and upper(coalesce(e.period,'')) not in('PENALTY_SHOOTOUT','PENALTIES'))));
$$;
revoke all on function private.football_appearance_v161(public.player_match_records) from public,anon,authenticated;
do $patch$ declare b text; fn text;begin
 select pg_get_functiondef('private.rebuild_player_match_records(text)'::regprocedure) into b;
 b:=replace(b,'  -- Aggregate totals, but write only when values differ.', $new$  update public.player_match_records r set appearance=private.football_appearance_v161(r),appearance_confirmed=private.football_appearance_v161(r),minutes_played=case when private.football_appearance_v161(r) then r.minutes_played else 0 end where match_id=p_match_id and evidence_source<>'organizer_confirmation';
  -- Aggregate totals, but write only when values differ.$new$);execute b;
 foreach fn in array array['public.core_record_match_event_v1(text,text,text,text,text,text,text,integer,integer,jsonb,uuid)','public.core_full_time_publish_v1(text,uuid)'] loop
  select pg_get_functiondef(fn::regprocedure) into b;
  b:=replace(b,$old$and evidence_source='match_event';$old$,$new$and evidence_source='match_event' and private.football_appearance_v161(player_match_records);$new$);execute b;
 end loop;
end $patch$;
