-- Phase 5 idempotency and post-match correction hardening.

create or replace function public.phase5_record_goal(p_match_id text,p_team_id text,p_player_id text,p_assist_player_id text default null,p_goal_type text default 'OPEN_PLAY',p_minute integer default null,p_second integer default null,p_period text default null,p_mutation_id uuid default gen_random_uuid(),p_source text default 'REFEREE_LIVE',p_correction_reason text default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare m public.matches%rowtype; scorer public.match_player_participation%rowtype; assister public.match_player_participation%rowtype; ev public.match_events%rowtype; aid text; gt text:=upper(coalesce(p_goal_type,'OPEN_PLAY')); et text:='goal'; benefit_team text:=p_team_id; event_player_team text:=p_team_id; evmin int; evsec int; evperiod text; correction_mode boolean:=upper(coalesce(p_source,''))='ORGANIZER_CORRECTION';
begin
 if not private.phase5_can_referee_write(p_match_id) then raise exception 'Referee permission required'; end if;
 if p_mutation_id is not null then select * into ev from public.match_events where match_id=p_match_id and mutation_id=p_mutation_id limit 1; if found then return jsonb_build_object('event',to_jsonb(ev),'score',private.phase5_recalculate_score(p_match_id),'idempotent_replay',true); end if; end if;
 select * into m from public.matches where id=p_match_id for update; if not found then raise exception 'Match not found'; end if;
 if m.official_verified_lock then raise exception 'Match is verification locked'; end if;
 if correction_mode and (p_correction_reason is null or length(trim(p_correction_reason))<3) then raise exception 'Correction reason is required'; end if;
 evmin=coalesce(p_minute,m.match_minute); evsec=coalesce(p_second,m.match_clock_second,0); evperiod=coalesce(p_period,m.match_period);
 if correction_mode then
   select * into scorer from public.match_player_participation where match_id=p_match_id and team_id=p_team_id and (tournament_player_id=p_player_id or player_id=p_player_id or lineup_player_id=p_player_id) limit 1;
   if not found then raise exception 'Player is not in the locked lineup'; end if;
 else scorer=private.phase5_assert_live_event(p_match_id,p_team_id,p_player_id,false); end if;
 if gt='OWN_GOAL' then et='own_goal'; benefit_team=case when p_team_id=m.home_team_id then m.away_team_id else m.home_team_id end; if p_assist_player_id is not null then raise exception 'Own goal cannot have a canonical assist'; end if;
 elsif gt='PENALTY' then et='penalty_goal'; end if;
 if p_assist_player_id is not null then
   if correction_mode then select * into assister from public.match_player_participation where match_id=p_match_id and team_id=p_team_id and (tournament_player_id=p_assist_player_id or player_id=p_assist_player_id or lineup_player_id=p_assist_player_id) limit 1; if not found then raise exception 'Assist player is not in the locked lineup'; end if;
   else assister=private.phase5_assert_live_event(p_match_id,p_team_id,p_assist_player_id,false); end if;
   if assister.lineup_player_id=scorer.lineup_player_id then raise exception 'Scorer cannot assist own goal'; end if;
 end if;
 insert into public.match_events(id,match_id,tournament_id,season_id,competition_id,team_id,player_id,player_name,event_type,minute,event_second,period,status,created_by,source_system,event_outcome,metadata,mutation_id,correction_reason)
 values(gen_random_uuid()::text,p_match_id,m.tournament_id,m.season_id,m.competition_id,event_player_team,coalesce(scorer.tournament_player_id,scorer.player_id,scorer.lineup_player_id),scorer.display_name,et,evmin,evsec,evperiod,'approved',auth.uid(),p_source,gt,jsonb_build_object('benefiting_team_id',benefit_team,'goal_type',gt),p_mutation_id,p_correction_reason) returning * into ev;
 if p_assist_player_id is not null and et<>'own_goal' then
   aid=gen_random_uuid()::text;
   insert into public.match_events(id,match_id,tournament_id,season_id,competition_id,team_id,player_id,player_name,event_type,minute,event_second,period,status,created_by,source_system,source_event_id,metadata)
   values(aid,p_match_id,m.tournament_id,m.season_id,m.competition_id,p_team_id,coalesce(assister.tournament_player_id,assister.player_id,assister.lineup_player_id),assister.display_name,'assist',evmin,evsec,evperiod,'approved',auth.uid(),p_source,ev.id,jsonb_build_object('goal_event_id',ev.id));
   update public.match_events set related_player_id=coalesce(assister.tournament_player_id,assister.player_id,assister.lineup_player_id),related_player_name=assister.display_name,updated_by=auth.uid(),updated_at=now() where id=ev.id;
 end if;
 perform private.phase5_recalculate_score(p_match_id); perform private.rebuild_player_match_records(p_match_id);
 perform private.phase5_audit(p_match_id,case when correction_mode then 'GOAL_CORRECTION_ADDED' else 'GOAL_ADDED' end,ev.id,null,to_jsonb(ev),jsonb_build_object('goal_type',gt,'assist_player_id',p_assist_player_id,'reason',p_correction_reason));
 return jsonb_build_object('event',(select to_jsonb(e) from public.match_events e where e.id=ev.id),'score',private.phase5_recalculate_score(p_match_id),'idempotent_replay',false);
end$$;

create or replace function public.phase5_update_goal_assist(p_goal_event_id text,p_assist_player_id text default null,p_reason text default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare g public.match_events%rowtype; p public.match_player_participation%rowtype; old jsonb; aid text;
begin
 select * into g from public.match_events where id=p_goal_event_id for update; if not found or g.event_type not in ('goal','penalty_goal') then raise exception 'Canonical goal event not found'; end if;
 if not private.phase5_can_referee_write(g.match_id) then raise exception 'Referee permission required'; end if;
 if (select official_verified_lock from public.matches where id=g.match_id) then raise exception 'Match is verification locked'; end if;
 if p_reason is null or length(trim(p_reason))<3 then raise exception 'Correction reason is required'; end if;
 old=to_jsonb(g); delete from public.match_events where match_id=g.match_id and event_type='assist' and source_event_id=g.id;
 if p_assist_player_id is null then update public.match_events set related_player_id=null,related_player_name=null,updated_by=auth.uid(),updated_at=now(),correction_reason=p_reason where id=g.id;
 else
  select * into p from public.match_player_participation where match_id=g.match_id and team_id=g.team_id and (tournament_player_id=p_assist_player_id or player_id=p_assist_player_id or lineup_player_id=p_assist_player_id) limit 1;
  if not found then raise exception 'Assist player is not in the locked lineup'; end if;
  if coalesce(p.tournament_player_id,p.player_id,p.lineup_player_id)=g.player_id then raise exception 'Scorer cannot assist own goal'; end if;
  aid=gen_random_uuid()::text;
  insert into public.match_events(id,match_id,tournament_id,season_id,competition_id,team_id,player_id,player_name,event_type,minute,event_second,period,status,created_by,source_system,source_event_id,metadata)
  values(aid,g.match_id,g.tournament_id,g.season_id,g.competition_id,g.team_id,coalesce(p.tournament_player_id,p.player_id,p.lineup_player_id),p.display_name,'assist',g.minute,g.event_second,g.period,'approved',auth.uid(),'ORGANIZER_CORRECTION',g.id,jsonb_build_object('goal_event_id',g.id));
  update public.match_events set related_player_id=coalesce(p.tournament_player_id,p.player_id,p.lineup_player_id),related_player_name=p.display_name,updated_by=auth.uid(),updated_at=now(),correction_reason=p_reason where id=g.id;
 end if;
 perform private.rebuild_player_match_records(g.match_id); perform private.phase5_audit(g.match_id,'ASSIST_CHANGED',g.id,old,(select to_jsonb(e) from public.match_events e where e.id=g.id),jsonb_build_object('reason',p_reason));
 return (select to_jsonb(e) from public.match_events e where e.id=g.id);
end$$;

create or replace function public.phase5_record_card(p_match_id text,p_team_id text,p_player_id text,p_card_type text,p_reason text default null,p_minute integer default null,p_second integer default null,p_period text default null,p_mutation_id uuid default gen_random_uuid())
returns jsonb language plpgsql security definer set search_path='' as $$
declare m public.matches%rowtype; p public.match_player_participation%rowtype; ev public.match_events%rowtype; ct text:=upper(p_card_type); et text; yc int;
begin
 if not private.phase5_can_referee_write(p_match_id) then raise exception 'Referee permission required'; end if;
 if p_mutation_id is not null then select * into ev from public.match_events where match_id=p_match_id and mutation_id=p_mutation_id limit 1; if found then return to_jsonb(ev)||jsonb_build_object('idempotent_replay',true); end if; end if;
 select * into m from public.matches where id=p_match_id for update; p=private.phase5_assert_live_event(p_match_id,p_team_id,p_player_id,false);
 et=case ct when 'YELLOW' then 'yellow_card' when 'SECOND_YELLOW' then 'second_yellow_red' when 'RED' then 'red_card' else null end; if et is null then raise exception 'Unsupported card type'; end if;
 if ct='SECOND_YELLOW' then select count(*) into yc from public.match_events where match_id=p_match_id and team_id=p_team_id and player_id in (p.tournament_player_id,p.player_id,p.lineup_player_id) and event_type='yellow_card' and (status is null or lower(status) in ('approved','confirmed','verified','published')); if yc<1 then raise exception 'Second yellow requires an existing yellow card'; end if; end if;
 insert into public.match_events(id,match_id,tournament_id,season_id,competition_id,team_id,player_id,player_name,event_type,minute,event_second,period,status,created_by,source_system,event_outcome,metadata,mutation_id)
 values(gen_random_uuid()::text,p_match_id,m.tournament_id,m.season_id,m.competition_id,p_team_id,coalesce(p.tournament_player_id,p.player_id,p.lineup_player_id),p.display_name,et,coalesce(p_minute,m.match_minute),coalesce(p_second,m.match_clock_second),coalesce(p_period,m.match_period),'approved',auth.uid(),'REFEREE_LIVE',ct,jsonb_build_object('reason',p_reason),p_mutation_id) returning * into ev;
 if ct in ('SECOND_YELLOW','RED') then update public.match_player_participation set state='SENT_OFF',sent_off_minute=coalesce(p_minute,m.match_minute),exited_minute=coalesce(p_minute,m.match_minute),exited_second=coalesce(p_second,m.match_clock_second),updated_by=auth.uid(),updated_at=now() where id=p.id; end if;
 perform private.rebuild_player_match_records(p_match_id); perform private.phase5_audit(p_match_id,case ct when 'YELLOW' then 'YELLOW_CARD_ADDED' when 'SECOND_YELLOW' then 'SECOND_YELLOW_ADDED' else 'RED_CARD_ADDED' end,ev.id,null,to_jsonb(ev),jsonb_build_object('reason',p_reason)); return to_jsonb(ev)||jsonb_build_object('idempotent_replay',false);
end$$;

create or replace function public.phase5_record_substitution(p_match_id text,p_team_id text,p_player_off_id text,p_player_on_id text,p_minute integer default null,p_second integer default null,p_period text default null,p_mutation_id uuid default gen_random_uuid())
returns jsonb language plpgsql security definer set search_path='' as $$
declare m public.matches%rowtype; offp public.match_player_participation%rowtype; onp public.match_player_participation%rowtype; ev public.match_events%rowtype; allow_return boolean:=false; mn int; sc int;
begin
 if not private.phase5_can_referee_write(p_match_id) then raise exception 'Referee permission required'; end if;
 if p_mutation_id is not null then select * into ev from public.match_events where match_id=p_match_id and mutation_id=p_mutation_id limit 1; if found then return to_jsonb(ev)||jsonb_build_object('idempotent_replay',true); end if; end if;
 select * into m from public.matches where id=p_match_id for update; if not found then raise exception 'Match not found'; end if;
 offp=private.phase5_assert_live_event(p_match_id,p_team_id,p_player_off_id,false);
 select * into onp from public.match_player_participation where match_id=p_match_id and team_id=p_team_id and (tournament_player_id=p_player_on_id or player_id=p_player_on_id or lineup_player_id=p_player_on_id) limit 1 for update; if not found then raise exception 'Player on is not in locked lineup'; end if;
 begin select coalesce((settings->>'allow_return_substitutions')::boolean,false) into allow_return from public.tournaments where id=m.tournament_id; exception when undefined_column then allow_return=false; end;
 if onp.state<>'AVAILABLE_SUBSTITUTE' and not (allow_return and onp.state='SUBSTITUTED_OFF') then raise exception 'Player on is not an available substitute'; end if; if onp.state='SENT_OFF' then raise exception 'Sent-off player cannot enter'; end if;
 mn=coalesce(p_minute,m.match_minute); sc=coalesce(p_second,m.match_clock_second);
 insert into public.match_events(id,match_id,tournament_id,season_id,competition_id,team_id,player_id,player_name,related_player_id,related_player_name,event_type,minute,event_second,period,status,created_by,source_system,metadata,mutation_id)
 values(gen_random_uuid()::text,p_match_id,m.tournament_id,m.season_id,m.competition_id,p_team_id,coalesce(offp.tournament_player_id,offp.player_id,offp.lineup_player_id),offp.display_name,coalesce(onp.tournament_player_id,onp.player_id,onp.lineup_player_id),onp.display_name,'substitution',mn,sc,coalesce(p_period,m.match_period),'approved',auth.uid(),'REFEREE_LIVE',jsonb_build_object('player_off_id',coalesce(offp.tournament_player_id,offp.player_id,offp.lineup_player_id),'player_on_id',coalesce(onp.tournament_player_id,onp.player_id,onp.lineup_player_id)),p_mutation_id) returning * into ev;
 update public.match_player_participation set state='SUBSTITUTED_OFF',exited_minute=mn,exited_second=sc,updated_by=auth.uid(),updated_at=now() where id=offp.id;
 update public.match_player_participation set state='ACTIVE',appearance_confirmed=true,entered_minute=coalesce(entered_minute,mn),entered_second=coalesce(entered_second,sc),return_count=return_count+case when onp.state='SUBSTITUTED_OFF' then 1 else 0 end,updated_by=auth.uid(),updated_at=now() where id=onp.id;
 update public.match_lineup_players set subbed_out_minute=mn where id=offp.lineup_player_id; update public.match_lineup_players set subbed_in_minute=mn where id=onp.lineup_player_id;
 perform private.rebuild_player_match_records(p_match_id); perform private.phase5_audit(p_match_id,'SUBSTITUTION_ADDED',ev.id,null,to_jsonb(ev),'{}'::jsonb); return to_jsonb(ev)||jsonb_build_object('idempotent_replay',false);
end$$;

create or replace function public.phase5_record_penalty(p_match_id text,p_team_id text,p_player_id text,p_result text default 'AWARDED',p_goalkeeper_player_id text default null,p_minute integer default null,p_second integer default null,p_period text default null,p_mutation_id uuid default gen_random_uuid(),p_parent_event_id text default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare m public.matches%rowtype; p public.match_player_participation%rowtype; ev public.match_events%rowtype; rs text:=upper(p_result); et text;
begin
 if not private.phase5_can_referee_write(p_match_id) then raise exception 'Referee permission required'; end if;
 if p_mutation_id is not null then select * into ev from public.match_events where match_id=p_match_id and mutation_id=p_mutation_id limit 1; if found then return to_jsonb(ev)||jsonb_build_object('idempotent_replay',true); end if; end if;
 select * into m from public.matches where id=p_match_id for update; if not found then raise exception 'Match not found'; end if;
 if rs='SCORED' then return public.phase5_record_goal(p_match_id,p_team_id,p_player_id,null,'PENALTY',coalesce(p_minute,m.match_minute),coalesce(p_second,m.match_clock_second),coalesce(p_period,m.match_period),p_mutation_id,'REFEREE_LIVE',null); end if;
 p=private.phase5_assert_live_event(p_match_id,p_team_id,p_player_id,rs='AWARDED'); et=case rs when 'AWARDED' then 'penalty_awarded' when 'MISSED' then 'penalty_miss' when 'SAVED' then 'penalty_saved' else null end; if et is null then raise exception 'Unsupported penalty result'; end if;
 insert into public.match_events(id,match_id,tournament_id,season_id,competition_id,team_id,player_id,player_name,event_type,minute,event_second,period,status,created_by,source_system,event_outcome,source_event_id,metadata,mutation_id)
 values(gen_random_uuid()::text,p_match_id,m.tournament_id,m.season_id,m.competition_id,p_team_id,coalesce(p.tournament_player_id,p.player_id,p.lineup_player_id),p.display_name,et,coalesce(p_minute,m.match_minute),coalesce(p_second,m.match_clock_second),coalesce(p_period,m.match_period),'approved',auth.uid(),'REFEREE_LIVE',rs,p_parent_event_id,jsonb_build_object('goalkeeper_player_id',p_goalkeeper_player_id),p_mutation_id) returning * into ev;
 perform private.phase5_audit(p_match_id,'PENALTY_EVENT',ev.id,null,to_jsonb(ev),jsonb_build_object('result',rs)); return to_jsonb(ev)||jsonb_build_object('idempotent_replay',false);
end$$;
