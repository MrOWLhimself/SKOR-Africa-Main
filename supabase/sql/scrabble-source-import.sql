create or replace function public.import_waug_scrabble_snapshot(p_source_id uuid,p_payload jsonb)
returns jsonb language plpgsql security invoker set search_path='' as $body$
declare src public.competition_sync_sources%rowtype; sport public.game_sports%rowtype; player jsonb; pairing jsonb; inst uuid; athlete uuid; person uuid; tp text; link public.competition_sync_entity_links%rowtype; home uuid; away uuid; home_tp text; away_tp text; evt public.game_events%rowtype; engine uuid; binding uuid; identity_map jsonb:='{}'; added integer:=0; changed integer:=0; run uuid; detail jsonb; v_gender text;
begin
if not pg_try_advisory_xact_lock(hashtextextended('waug-scrabble:'||p_source_id::text,0)) then return jsonb_build_object('skipped',true,'reason','sync_running');end if;
select * into strict src from public.competition_sync_sources where id=p_source_id and adapter_key='waug-scrabble-tsh-v1' and status='ACTIVE';
if jsonb_typeof(p_payload->'players')<>'array' or jsonb_array_length(p_payload->'players') not between 1 and 500 or jsonb_typeof(p_payload->'matches')<>'array' or jsonb_array_length(p_payload->'matches')>12500 then raise exception 'Invalid snapshot';end if;
select * into strict sport from public.game_sports where competition_id=src.local_competition_id and slug='scrabble';
select id into strict binding from public.sport_engine_bindings where context_type='tournament' and context_id=src.local_tournament_id and status='active';
v_gender:=src.request_config->>'category';
perform set_config('skor.waug_operation','enabled',true);
insert into public.competition_sync_runs(source_id,run_type,trigger_source,status,fetched_count,summary) values(src.id,'SCHEDULED_SYNC','CRON','RUNNING',jsonb_array_length(p_payload->'matches'),jsonb_build_object('source_snapshot',p_payload,'provisional',true)) returning id into run;
for player in select value from jsonb_array_elements(p_payload->'players') loop
select * into link from public.competition_sync_entity_links where source_id=src.id and entity_type='PLAYER' and external_id=player->>'external_id';
athlete:=null;person:=null;tp:=null;inst:=null;
select id into strict inst from public.game_institutions where game_id=sport.game_id and upper(short_name)=case upper(player->>'team') when 'UNIBADAN' then 'UI' else upper(player->>'team') end;
if link.id is not null then
select id,sport_person_id into strict athlete,person from public.game_athletes where id=link.local_id::uuid and game_id=sport.game_id and institution_id=inst and lower(trim(full_name))=lower(trim(player->>'name'));
tp:=link.metadata->>'tournament_player_id';
else
select id,sport_person_id into athlete,person from public.game_athletes where game_id=sport.game_id and institution_id=inst and lower(trim(full_name))=lower(trim(player->>'name'));
if athlete is null then
person:=public.resolve_or_create_sport_person(player->>'name',null,null,null,null,null,case v_gender when 'men' then 'male' else 'female' end);
insert into public.game_athletes(game_id,institution_id,full_name,gender,sport_person_id,registration_status,verification_notes) values(sport.game_id,inst,player->>'name',case v_gender when 'men' then 'male' else 'female' end,person,'approved','Nigerian Scrabble WAUG scoreboard entry. Eligibility awaits verification.') returning id into athlete;
end if;
select id into tp from public.tournament_players where tournament_id=src.local_tournament_id and sport_person_id=person;
if tp is null then insert into public.tournament_players(tournament_id,season_id,competition_id,display_name,sport_person_id,identity_status,identity_resolution_method,identity_resolved_at,source,registration_status,status) values(src.local_tournament_id,src.local_season_id,src.local_competition_id,player->>'name',person,'linked','source_reference',now(),src.base_url||'entrants.html','approved','active') returning id into tp;end if;
end if;
if tp is null then raise exception 'Player identity link is incomplete';end if;
insert into public.game_athlete_sport_entries(game_id,institution_id,athlete_id,sport_id,event_category,status,bib_number) values(sport.game_id,inst,athlete,sport.id,v_gender||'_singles','approved',player->>'external_id') on conflict(game_id,athlete_id,sport_id,event_category) do nothing;
insert into public.competition_sync_entity_links(source_id,entity_type,external_id,local_id,metadata) values(src.id,'PLAYER',player->>'external_id',athlete::text,jsonb_build_object('tournament_player_id',tp,'sport_person_id',person,'institution_id',inst,'standings',player->'standings','source_url',src.base_url||'entrants.html','checked_at',now())) on conflict(source_id,entity_type,external_id) do update set metadata=excluded.metadata;
identity_map:=identity_map||jsonb_build_object(player->>'external_id',jsonb_build_object('athlete',athlete,'player',tp));
end loop;
-- Retain withdrawn, unplayed pairings as cancelled history. Scored games require review.
for evt in select e.* from public.competition_sync_entity_links l join public.game_events e on e.id=l.local_id::uuid where l.source_id=src.id and l.entity_type='MATCH' and e.status<>'cancelled' and not exists(select 1 from jsonb_array_elements(p_payload->'matches') x where x->>'external_id'=l.external_id) loop
if evt.status not in('scheduled','upcoming') or evt.verification_status<>'draft' or evt.home_score is not null or evt.away_score is not null then raise exception 'Source removed a played or reviewed pairing. Administrator review required';end if;
perform private.waug_audit(sport.game_id,'event',evt.id,'source_pairing_withdrawn',to_jsonb(evt),null,'Source replaced an unplayed pairing; previous pairing retained as cancelled');
update public.game_events set status='cancelled',schedule_notes=coalesce(schedule_notes,'')||' Pairing withdrawn by the source scoreboard.' where id=evt.id;
update public.sport_engine_events set status='cancelled' where mirror_game_event_id=evt.id;
end loop;
for pairing in select value from jsonb_array_elements(p_payload->'matches') loop
home:=(identity_map->(pairing->>'home')->>'athlete')::uuid;away:=(identity_map->(pairing->>'away')->>'athlete')::uuid;
home_tp:=identity_map->(pairing->>'home')->>'player';away_tp:=identity_map->(pairing->>'away')->>'player';
if home is null or away is null or home=away or (pairing->>'round')::integer not between 1 and 50 then raise exception 'Invalid pairing';end if;
select * into link from public.competition_sync_entity_links where source_id=src.id and entity_type='MATCH' and external_id=pairing->>'external_id';
evt:=null;
if link.id is null then
if exists(select 1 from public.game_events where sport_id=sport.id and gender=v_gender and status<>'cancelled' and round_number=(pairing->>'round')::integer and (home_athlete_id in(home,away) or away_athlete_id in(home,away))) then raise exception 'Pairing changed. Administrator review required';end if;
insert into public.game_events(game_id,sport_id,title,stage,category,gender,event_type,status,verification_status,home_athlete_id,away_athlete_id,round_number,bracket_order,winner_advances,scoring_mode,schedule_source,schedule_notes)
values(sport.game_id,sport.id,(select i.short_name||' · '||a.full_name from public.game_athletes a join public.game_institutions i on i.id=a.institution_id where a.id=home)||' vs '||(select i.short_name||' · '||a.full_name from public.game_athletes a join public.game_institutions i on i.id=a.institution_id where a.id=away)||' · Round '||(pairing->>'round'),'Round '||(pairing->>'round'),'singles',v_gender,'individual','scheduled','draft',home,away,(pairing->>'round')::integer,(pairing->>'board')::integer,false,'wins_spread',src.base_url||'A-matchups-'||lpad(pairing->>'round',3,'0')||'.html','Exact date, time and venue not provided by the round pairing.') returning * into evt;
added:=added+1;
else select * into strict evt from public.game_events where id=link.local_id::uuid for update;
if evt.home_athlete_id<>home or evt.away_athlete_id<>away then raise exception 'Existing pairing identity disagrees';end if;
end if;
if pairing->>'status'='completed' then
if pairing->>'home_score' is null or pairing->>'away_score' is null then raise exception 'Incomplete result';end if;
detail:=jsonb_build_object('source_url',src.base_url||'tourney.js','source_timestamp',pairing->>'source_timestamp','spread',(pairing->>'home_score')::numeric-(pairing->>'away_score')::numeric,'board',pairing->'board','provisional',true);
if evt.verification_status in('official','verified','under_review','corrected') and (evt.home_score is distinct from (pairing->>'home_score')::numeric or evt.away_score is distinct from (pairing->>'away_score')::numeric) then raise exception 'Source correction conflicts with verified result. Administrator review required';end if;
if evt.verification_status in('draft','submitted') and (evt.status<>'completed' or evt.home_score is distinct from (pairing->>'home_score')::numeric or evt.away_score is distinct from (pairing->>'away_score')::numeric) then
perform private.waug_audit(sport.game_id,'event',evt.id,'source_result_import',to_jsonb(evt),pairing,'Nigerian Scrabble scoreboard update; retained as provisional');
update public.game_events set status='completed',verification_status='submitted',home_score=(pairing->>'home_score')::numeric,away_score=(pairing->>'away_score')::numeric,winner_athlete_id=case when (pairing->>'home_score')::numeric>(pairing->>'away_score')::numeric then home when (pairing->>'home_score')::numeric<(pairing->>'away_score')::numeric then away end,score_detail=detail,result_source=src.base_url||'tourney.js',submitted_at=coalesce(submitted_at,now()),actual_end_at=nullif(pairing->>'source_timestamp','')::timestamptz,event_date=case when pairing->>'source_timestamp' is not null then (nullif(pairing->>'source_timestamp','')::timestamptz at time zone 'Africa/Lagos')::date else event_date end,result_revision=result_revision+1 where id=evt.id returning * into evt;
changed:=changed+1;
end if;
elsif evt.status='completed' then raise exception 'Source result disappeared. Review required';end if;
select id into engine from public.sport_engine_events where mirror_game_event_id=evt.id;
if engine is null then
insert into public.sport_engine_events(binding_id,platform_sport_id,rule_profile_id,title,stage,category,gender,round_number,home_participant_id,away_participant_id,home_name,away_name,home_score,away_score,winner_participant_id,scoring_mode,status,verification_status,score_detail,mirror_game_event_id,match_id,event_date)
values(binding,sport.platform_sport_id,sport.rule_profile_id,evt.title,evt.stage,evt.category,evt.gender,evt.round_number,home_tp,away_tp,evt.home_name,evt.away_name,evt.home_score,evt.away_score,case evt.winner_athlete_id when home then home_tp when away then away_tp end,'wins_spread',evt.status,evt.verification_status,evt.score_detail,evt.id,evt.source_match_id,evt.event_date) returning id into engine;
else update public.sport_engine_events set home_score=evt.home_score,away_score=evt.away_score,status=evt.status,verification_status=evt.verification_status,score_detail=evt.score_detail,event_date=evt.event_date,winner_participant_id=case evt.winner_athlete_id when home then home_tp when away then away_tp end where id=engine;end if;
if evt.sport_engine_event_id is null then update public.game_events set sport_engine_event_id=engine where id=evt.id;end if;
update public.matches set round_number=evt.round_number,round_name=evt.stage where id=evt.source_match_id;
insert into public.competition_sync_entity_links(source_id,entity_type,external_id,local_id,metadata) values(src.id,'MATCH',pairing->>'external_id',evt.id::text,jsonb_build_object('match_id',evt.source_match_id,'engine_event_id',engine,'snapshot',pairing,'source_url',src.base_url||'tourney.js')) on conflict(source_id,entity_type,external_id) do update set metadata=excluded.metadata;
engine:=null;
end loop;
update public.competitions set total_matches=(select count(*) from public.matches where competition_id=src.local_competition_id and lower(status)<>'cancelled'),updated_at=now() where id=src.local_competition_id;
update public.competition_registry set data_status='connected',competition_type='tournament',template_key='tournament',module_config=module_config||'{"teams":false}'::jsonb,updated_at=now() where source_type='competition' and source_id=src.local_competition_id;
update public.competition_sync_runs set status='SUCCESS',finished_at=now(),created_count=added,updated_count=changed where id=run;
update public.competition_sync_sources set last_attempt_at=now(),last_sync_at=now(),last_success_at=now(),next_sync_at=now()+interval '5 minutes',last_error=null,consecutive_failures=0,health_status='HEALTHY' where id=src.id;
return jsonb_build_object('success',true,'players',jsonb_array_length(p_payload->'players'),'matches',jsonb_array_length(p_payload->'matches'),'created',added,'updated',changed,'run_id',run);
end $body$;
revoke all on function public.import_waug_scrabble_snapshot(uuid,jsonb) from public,anon,authenticated;
grant execute on function public.import_waug_scrabble_snapshot(uuid,jsonb) to service_role;

-- Deliberately narrow, public projection: no contact, eligibility or source-admin fields.
create or replace function public.scrabble_standings_public(p_competition_id text)
returns jsonb language sql stable security definer set search_path='' as $body$
select coalesce(jsonb_agg(jsonb_build_object('category',s.request_config->>'category','tournament_id',s.local_tournament_id,'athlete_id',a.id,'sport_person_id',a.sport_person_id,'name',a.full_name,'institution',i.name,'abbreviation',i.short_name,'standings',l.metadata->'standings','checked_at',s.last_success_at) order by s.request_config->>'category',coalesce((l.metadata->'standings'->>'rank')::integer,9999),a.full_name),'[]'::jsonb)
from public.competition_sync_sources s join public.competitions c on c.id=s.local_competition_id join public.tournaments t on t.id=s.local_tournament_id join public.competition_sync_entity_links l on l.source_id=s.id and l.entity_type='PLAYER' join public.game_athletes a on a.id=l.local_id::uuid join public.game_institutions i on i.id=a.institution_id
where c.id=p_competition_id and c.is_public and t.is_public and coalesce(c.status,'Draft')<>'Draft' and s.adapter_key='waug-scrabble-tsh-v1';
$body$;
revoke all on function public.scrabble_standings_public(text) from public;
grant execute on function public.scrabble_standings_public(text) to anon,authenticated,service_role;

grant execute on function private.waug_audit(uuid,text,uuid,text,jsonb,jsonb,text) to service_role;
grant execute on function private.is_waug_game(uuid) to service_role;
