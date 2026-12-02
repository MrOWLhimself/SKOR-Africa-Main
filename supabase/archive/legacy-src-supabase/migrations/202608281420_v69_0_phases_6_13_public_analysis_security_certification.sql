-- V69.0 Phases 6-13 consolidated production layer.
create index if not exists match_result_queries_match_status_idx on public.match_result_queries(match_id,status,created_at desc);
create index if not exists match_analysis_events_match_active_idx on public.match_analysis_events(match_id,created_at) where deleted_at is null;
create index if not exists player_match_records_match_player_idx on public.player_match_records(match_id,tournament_player_id);

create or replace function public.save_post_match_analysis_v69(p_match_id text,p_updates jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare m public.matches%rowtype; item jsonb; rid uuid; changed integer:=0;
begin
 if auth.uid() is null then raise exception 'Authentication required'; end if;
 select * into m from public.matches where id=p_match_id; if not found then raise exception 'Match not found'; end if;
 if not private.can_manage_match(p_match_id) and not private.current_user_is_admin() then raise exception 'Organizer permission required'; end if;
 if lower(coalesce(m.status,'')) not in ('completed','finished','ended','closed') then raise exception 'Post-match analysis can only be entered after full time'; end if;
 if jsonb_typeof(coalesce(p_updates,'[]'::jsonb))<>'array' then raise exception 'Updates must be an array'; end if;
 for item in select value from jsonb_array_elements(coalesce(p_updates,'[]'::jsonb)) loop
  begin rid := (item->>'record_id')::uuid; exception when others then raise exception 'Invalid player match record id'; end;
  if not exists(select 1 from public.player_match_records r where r.id=rid and r.match_id=p_match_id) then raise exception 'Player record does not belong to this match'; end if;
  update public.player_match_records r set
   shots=greatest(0,coalesce((item#>>'{stats,shots}')::integer,r.shots,0)), shots_on_target=greatest(0,coalesce((item#>>'{stats,shots_on_target}')::integer,r.shots_on_target,0)),
   passes_attempted=greatest(0,coalesce((item#>>'{stats,passes_attempted}')::integer,r.passes_attempted,0)), passes_completed=greatest(0,coalesce((item#>>'{stats,passes_completed}')::integer,r.passes_completed,0)),
   key_passes=greatest(0,coalesce((item#>>'{stats,key_passes}')::integer,r.key_passes,0)), tackles_won=greatest(0,coalesce((item#>>'{stats,tackles_won}')::integer,r.tackles_won,0)),
   interceptions=greatest(0,coalesce((item#>>'{stats,interceptions}')::integer,r.interceptions,0)), fouls_committed=greatest(0,coalesce((item#>>'{stats,fouls_committed}')::integer,r.fouls_committed,0)),
   goalkeeper_saves=greatest(0,coalesce((item#>>'{stats,goalkeeper_saves}')::integer,r.goalkeeper_saves,0)), evidence_source='POST_MATCH_MANUAL_ANALYSIS',verification_status='PROVISIONAL',updated_at=now()
  where r.id=rid and r.match_id=p_match_id; changed:=changed+1;
 end loop;
 perform public.recalculate_match_stats(p_match_id);
 insert into public.audit_logs(id,action_type,entity_type,entity_id,tournament_id,competition_id,match_id,performed_by,performed_by_role,new_value,summary,created_at)
 values(gen_random_uuid()::text,'POST_MATCH_ANALYSIS_SAVED','match',p_match_id,m.tournament_id,m.competition_id,p_match_id,auth.uid(),'ORGANIZER',jsonb_build_object('records_updated',changed),'Post-match manual analysis entered and statistics recalculated',now());
 return jsonb_build_object('saved',true,'records_updated',changed,'match_id',p_match_id);
end; $$;
revoke all on function public.save_post_match_analysis_v69(text,jsonb) from public,anon;
grant execute on function public.save_post_match_analysis_v69(text,jsonb) to authenticated;

create or replace function public.get_competition_release_readiness_v69(p_tournament_id text)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare t public.tournaments%rowtype; open_matches integer; unresolved integer; bad_scores integer;
begin
 select * into t from public.tournaments where id=p_tournament_id and coalesce(is_public,true)=true; if not found then raise exception 'Public competition not found'; end if;
 select count(*) into open_matches from public.matches where tournament_id=p_tournament_id and lower(coalesce(status,'')) not in ('completed','finished','ended','closed','cancelled','canceled','void');
 select count(*) into unresolved from public.match_result_queries where tournament_id=p_tournament_id and status in ('OPEN','UNDER_REVIEW','CORRECTION_APPROVED');
 select count(*) into bad_scores from public.matches where tournament_id=p_tournament_id and lower(coalesce(status,'')) in ('completed','finished','ended','closed') and upper(coalesce(publication_status,''))<>'PUBLISHED';
 return jsonb_build_object('tournament_id',p_tournament_id,'sport',t.sport,'status',t.status,'open_matches',open_matches,'unresolved_queries',unresolved,'completed_unpublished',bad_scores,'public_ready',bad_scores=0);
end; $$;
revoke all on function public.get_competition_release_readiness_v69(text) from public;
grant execute on function public.get_competition_release_readiness_v69(text) to anon,authenticated;
