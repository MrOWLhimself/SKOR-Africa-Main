-- Shared detailed match events. WAUG publication remains the approval boundary.
alter table public.match_events add column waug_athlete_id uuid references public.game_athletes(id);
alter table public.match_events add column waug_related_athlete_id uuid references public.game_athletes(id);
create index waug_match_events_athlete_idx on public.match_events(waug_athlete_id,match_id) where waug_athlete_id is not null;
create unique index waug_match_events_mutation_uq on public.match_events(match_id,mutation_id) where source_system='waug_operations';

create function private.waug_match_feed_readable(p_match text) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.matches m join public.game_events e on e.id=m.waug_event_id where m.id=p_match and private.waug_match_readable(e.id) and (private.waug_can(e.game_id,'view',e.sport_id) or e.status='live' or (e.verification_status='official' and e.published_at is not null)));
$$;
create policy waug_event_feed_boundary on public.match_events as restrictive for select to anon,authenticated using(not exists(select 1 from public.matches m where m.id=match_id and m.waug_event_id is not null) or private.waug_match_feed_readable(match_id));
create function private.waug_match_event_guard() returns trigger language plpgsql security definer set search_path='' as $$
declare j jsonb; protected boolean;begin
 j:=case when tg_op='DELETE' then to_jsonb(old) else to_jsonb(new) end;
 protected:=exists(select 1 from public.matches where id=j->>'match_id' and waug_event_id is not null);
 if tg_op='UPDATE' then protected:=protected or exists(select 1 from public.matches where id=old.match_id and waug_event_id is not null);end if;
 if protected and coalesce(current_setting('skor.waug_match_event_operation',true),'')<>'enabled' then raise exception 'Use WAUG event operations' using errcode='42501';end if;
 if not protected and j->>'waug_athlete_id' is not null then raise exception 'Games identity requires a WAUG match';end if;
 if tg_op='DELETE' then return old;else return new;end if;
end$$;
create trigger zz_waug_match_event_guard before insert or update or delete on public.match_events for each row execute function private.waug_match_event_guard();
-- Preserve legacy discipline, verification, notification and statistics behavior elsewhere.
do $$declare f record;definition text;begin
 for f in select distinct p.oid from pg_trigger t join pg_proc p on p.oid=t.tgfoid where t.tgrelid='public.match_events'::regclass and not t.tgisinternal and t.tgname in ('trg_capture_discipline_communication_event','trg_match_event_advanced_player','trg_match_event_discipline','trg_phase10_invalidate_official_events','z_phase8_stats_official','z_queue_match_integrity_from_events') loop
 definition:=pg_get_functiondef(f.oid);
 definition:=regexp_replace(definition,'\mBEGIN\M',E'begin\n  -- WAUG event statistics use the verified Games record.\n  if tg_table_schema=\'public\' and tg_table_name=\'match_events\' and exists(select 1 from public.matches where id=(case when tg_op=\'DELETE\' then to_jsonb(old) else to_jsonb(new) end)->>\'match_id\' and waug_event_id is not null) then if tg_op=\'DELETE\' then return old;else return new;end if;end if;', 'i');
 execute definition;
 end loop;
end$$;

create function private.waug_event_types(p_sport uuid) returns jsonb language sql stable security definer set search_path='' as $$
 select coalesce(c.event_types,'[]'::jsonb)||case when p.slug='football' then '["goal","own_goal","penalty_goal","assist","yellow_card","red_card","second_yellow","goalkeeper_save"]'::jsonb when p.slug='volleyball' then '["kill","ace","block","dig","assist","reception_error"]'::jsonb else '[]'::jsonb end||'["appearance","minutes_played"]'::jsonb
 from public.game_sports s join public.platform_sports p on p.id=s.platform_sport_id left join public.sport_engine_runtime_contracts c on c.platform_sport_id=p.id where s.id=p_sport;
$$;
create function public.waug_timeline_v1(p_match text,p_operations boolean default false,p_offset integer default 0) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare m public.matches%rowtype;e public.game_events%rowtype;op boolean;begin
 select * into m from public.matches where id=p_match and waug_event_id is not null;select * into e from public.game_events where id=m.waug_event_id;
 if e.id is null or not private.waug_match_readable(e.id) then raise exception 'Fixture unavailable' using errcode='42501';end if;
 op:=p_operations and private.waug_can(e.game_id,'view',e.sport_id);
 return jsonb_build_object('revision',e.result_revision,'can_write',op and private.waug_can(e.game_id,'result',e.sport_id) and e.verification_status in ('draft','corrected') and e.status in ('live','suspended','completed'),
 'types',case when op then private.waug_event_types(e.sport_id) else '[]'::jsonb end,'rows',coalesce((select jsonb_agg(to_jsonb(q)) from (select t.id,t.event_type,t.minute,t.event_second,t.period,t.player_name,t.related_player_name,t.event_value,t.waug_athlete_id as athlete_id,t.waug_related_athlete_id as related_athlete_id,t.team_id from public.match_events t where t.match_id=m.id and t.status='approved' and (op or e.status='live' or (e.verification_status='official' and e.published_at is not null)) order by t.minute,t.event_second,t.created_at,t.id limit 100 offset greatest(0,least(coalesce(p_offset,0),100000)))q),'[]'::jsonb));
end$$;
create function public.waug_record_match_event_v1(p_match text,p_data jsonb,p_revision integer,p_mutation uuid,p_id text default null,p_reason text default null) returns jsonb language plpgsql security definer set search_path='' as $$
declare m public.matches%rowtype;e public.game_events%rowtype;l public.match_lineups%rowtype;rel public.match_lineups%rowtype;previous public.match_events%rowtype;outrow public.match_events%rowtype;k text;idvalue text;kind text;val numeric;prior text;begin
 select * into m from public.matches where id=p_match and waug_event_id is not null;select * into e from public.game_events where id=m.waug_event_id for update;
 if e.id is null or not private.waug_can(e.game_id,'result',e.sport_id) then raise exception 'Event permission required' using errcode='42501';end if;
 if p_mutation is null then raise exception 'Request identity is required';end if;
 select * into outrow from public.match_events where match_id=m.id and mutation_id=p_mutation and source_system='waug_operations';if found then return jsonb_build_object('id',outrow.id,'revision',e.result_revision,'existing',true);end if;
 if e.result_revision is distinct from p_revision then raise exception 'Fixture changed. Reload before saving' using errcode='40001';end if;
 if e.verification_status not in ('draft','corrected') or e.status not in ('live','suspended','completed') then raise exception 'Result is locked. Open a correction to change submitted or official events';end if;
 if p_id is not null and nullif(trim(p_reason),'') is null then raise exception 'A correction reason is required';end if;
 if jsonb_typeof(p_data) is distinct from 'object' or octet_length(p_data::text)>4000 then raise exception 'Invalid event data';end if;
 if exists(select 1 from jsonb_object_keys(p_data) x where x not in ('event_type','athlete_id','related_athlete_id','minute','event_second','period','value','void')) then raise exception 'Unsupported event field';end if;
 kind:=p_data->>'event_type';
 if p_id is not null then select * into previous from public.match_events where id=p_id and match_id=m.id for update;if not found then raise exception 'Event not found';end if;end if;
 prior:=current_setting('skor.waug_match_event_operation',true);perform set_config('skor.waug_match_event_operation','enabled',true);
 if coalesce((p_data->>'void')::boolean,false) then
 if p_id is null then raise exception 'Choose an event to void';end if;
 update public.match_events set status='void',mutation_id=p_mutation,correction_reason=p_reason,updated_by=auth.uid(),updated_at=now() where id=p_id returning * into outrow;
 else
 if not coalesce(private.waug_event_types(e.sport_id)?kind,false) then raise exception 'Event type not supported by this sport';end if;
 select * into l from public.match_lineups where match_id=m.id and waug_athlete_id=(p_data->>'athlete_id')::uuid;
 if not found or not exists(select 1 from public.waug_lineup_submissions where match_id=m.id and institution_id=case when l.team_id=m.home_team_id then e.home_institution_id else e.away_institution_id end and state='submitted') then raise exception 'Select an athlete in a submitted lineup';end if;
 if kind='substitution' then
 select * into rel from public.match_lineups where match_id=m.id and team_id=l.team_id and waug_athlete_id=(p_data->>'related_athlete_id')::uuid and waug_athlete_id<>l.waug_athlete_id;
 if not found then raise exception 'Substitution needs an incoming and outgoing athlete from the same lineup';end if;
 end if;
 if (p_data->>'minute')::integer is null or (p_data->>'minute')::integer not between 0 and 1000 or coalesce((p_data->>'event_second')::integer,0) not between 0 and 59 then raise exception 'Invalid event clock';end if;
 val:=coalesce(nullif(p_data->>'value','')::numeric,case kind when 'three_point' then 3 when 'two_point' then 2 else 1 end);
 if val::text in ('NaN','Infinity','-Infinity') or val<0 or val>10000 then raise exception 'Invalid event value';end if;
 if kind in ('goal','own_goal','penalty_goal','assist','yellow_card','red_card','second_yellow','appearance','substitution','kill','ace','block','rebound','steal','dig','goalkeeper_save') and val<>1 then raise exception 'A discrete event must have a value of one';end if;
 if kind='minutes_played' and (val>1000 or trunc(val)<>val) then raise exception 'Provide confirmed whole minutes';end if;
 if kind in ('one_point','free_throw') and val<>1 or kind='two_point' and val<>2 or kind='three_point' and val<>3 then raise exception 'Point value disagrees with event type';end if;
 if p_id is null then
 insert into public.match_events(id,match_id,tournament_id,season_id,competition_id,team_id,player_id,profile_id,player_name,event_type,minute,event_second,period,related_player_id,related_player_name,event_value,status,created_by,source_system,waug_athlete_id,waug_related_athlete_id,mutation_id)
 values(gen_random_uuid()::text,m.id,m.tournament_id,m.season_id,m.competition_id,l.team_id,l.player_id,(select profile_id from public.players where id=l.player_id),l.player_name,kind,(p_data->>'minute')::integer,coalesce((p_data->>'event_second')::integer,0),left(p_data->>'period',50),rel.player_id,rel.player_name,val,'approved',auth.uid(),'waug_operations',l.waug_athlete_id,rel.waug_athlete_id,p_mutation) returning * into outrow;
 else
 update public.match_events set team_id=l.team_id,player_id=l.player_id,profile_id=(select profile_id from public.players where id=l.player_id),player_name=l.player_name,event_type=kind,minute=(p_data->>'minute')::integer,event_second=coalesce((p_data->>'event_second')::integer,0),period=left(p_data->>'period',50),related_player_id=rel.player_id,related_player_name=rel.player_name,event_value=val,waug_athlete_id=l.waug_athlete_id,waug_related_athlete_id=rel.waug_athlete_id,mutation_id=p_mutation,status='approved',updated_by=auth.uid(),updated_at=now(),correction_reason=p_reason where id=p_id returning * into outrow;
 end if;
 end if;
 perform set_config('skor.waug_operation','enabled',true);update public.game_events set result_revision=result_revision+1,updated_at=now() where id=e.id returning result_revision into e.result_revision;perform set_config('skor.waug_operation','',true);
 perform private.waug_audit(e.game_id,'match_event',e.id,case when p_id is null then 'record_match_event' else 'correct_match_event' end,to_jsonb(previous),to_jsonb(outrow),p_reason);
 perform set_config('skor.waug_match_event_operation',coalesce(prior,''),true);
 return jsonb_build_object('id',outrow.id,'revision',e.result_revision);
end$$;

-- One derived official statistics projection; no manually maintained career counters.
create view private.waug_athlete_event_statistics with(security_invoker=true) as
select e.game_id,e.sport_id,e.id event_id,l.waug_athlete_id athlete_id,a.sport_person_id,l.team_id,a.institution_id,
 (exists(select 1 from public.match_events outgoing where outgoing.match_id=m.id and outgoing.waug_related_athlete_id=a.id and outgoing.event_type='substitution' and outgoing.status='approved') or count(t.id) filter(where t.event_type in ('appearance','substitution','goal','penalty_goal','one_point','two_point','three_point','free_throw','point','kill','ace','block','assist','rebound','steal','dig','goalkeeper_save'))>0) appearance_confirmed,
 max(t.event_value) filter(where t.event_type='minutes_played') minutes_played,
 count(t.id) filter(where t.event_type in ('goal','penalty_goal')) goals,count(t.id) filter(where t.event_type='assist') assists,
 count(t.id) filter(where t.event_type='yellow_card') yellow_cards,count(t.id) filter(where t.event_type in ('red_card','second_yellow')) red_cards,
 coalesce(sum(t.event_value) filter(where t.event_type in ('one_point','two_point','three_point','free_throw','point')),0) points,
 count(t.id) filter(where t.event_type='rebound') rebounds,count(t.id) filter(where t.event_type='kill') kills,count(t.id) filter(where t.event_type='ace') aces,count(t.id) filter(where t.event_type='block') blocks
from public.game_events e join public.matches m on m.waug_event_id=e.id join public.match_lineups l on l.match_id=m.id join public.game_athletes a on a.id=l.waug_athlete_id
left join public.match_events t on t.match_id=m.id and t.waug_athlete_id=a.id and t.status='approved'
where private.is_waug_game(e.game_id) and e.verification_status='official' and e.published_at is not null and e.status='completed'
group by e.game_id,e.sport_id,e.id,m.id,a.id,l.waug_athlete_id,a.sport_person_id,l.team_id,a.institution_id;
create function public.waug_athlete_statistics_v1(p_athlete uuid default null,p_person uuid default null,p_sport uuid default null) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare rows jsonb;begin
 if p_athlete is null and p_person is null then raise exception 'Athlete identity required';end if;
 select coalesce(jsonb_agg(to_jsonb(q)),'[]') into rows from (
 select s.id sport_id,s.name sport_name,s.slug sport_slug,a.id athlete_id,
 (select count(*) from private.waug_athlete_event_statistics r where r.athlete_id=a.id and r.sport_id=s.id and r.appearance_confirmed) appearances,
 (select sum(minutes_played) from private.waug_athlete_event_statistics r where r.athlete_id=a.id and r.sport_id=s.id) confirmed_minutes,
 (select coalesce(jsonb_agg(jsonb_build_object('event_id',r.event_id,'goals',r.goals,'assists',r.assists,'yellow_cards',r.yellow_cards,'red_cards',r.red_cards,'points',r.points,'rebounds',r.rebounds,'kills',r.kills,'aces',r.aces,'blocks',r.blocks,'appearance_confirmed',r.appearance_confirmed,'minutes_played',r.minutes_played)),'[]') from private.waug_athlete_event_statistics r where r.athlete_id=a.id and r.sport_id=s.id) match_statistics,
 (select coalesce(jsonb_agg(jsonb_build_object('event_id',e.id,'title',e.title,'event_date',e.event_date,'position',perf->>'position','mark',perf->>'mark','unit',perf->>'unit','status_code',perf->>'status_code','record',perf->>'record')),'[]') from public.game_events e cross join lateral jsonb_array_elements(coalesce(e.score_detail->'performances','[]')) perf where e.sport_id=s.id and e.verification_status='official' and e.published_at is not null and perf->>'athlete_id'=a.id::text) performances,
 (select coalesce(jsonb_agg(jsonb_build_object('event_id',m.event_id,'medal',m.medal)),'[]') from public.game_medals m join public.game_events e on e.id=m.event_id and e.verification_status='official' and e.published_at is not null where m.athlete_id=a.id and m.sport_id=s.id) medals
 from public.game_athletes a join public.game_sports s on s.game_id=a.game_id and s.status not in ('draft','cancelled')
 join public.multi_sport_games g on g.id=a.game_id and g.is_public
 where private.is_waug_game(a.game_id) and a.registration_status='approved' and (p_athlete is null or a.id=p_athlete) and (p_person is null or a.sport_person_id=p_person) and (p_sport is null or s.id=p_sport)
 and (exists(select 1 from public.game_athlete_sport_entries r where r.athlete_id=a.id and r.sport_id=s.id) or exists(select 1 from public.game_event_participants r join public.game_events e on e.id=r.event_id where r.athlete_id=a.id and e.sport_id=s.id)) order by s.name,a.id
 )q;
 return jsonb_build_object('rows',rows);
end$$;
revoke all on function private.waug_match_feed_readable(text),private.waug_match_event_guard(),private.waug_event_types(uuid) from public,anon,authenticated;
grant execute on function private.waug_match_feed_readable(text) to anon,authenticated;
revoke all on function public.waug_timeline_v1(text,boolean,integer),public.waug_record_match_event_v1(text,jsonb,integer,uuid,text,text),public.waug_athlete_statistics_v1(uuid,uuid,uuid) from public,anon,authenticated;
grant execute on function public.waug_timeline_v1(text,boolean,integer),public.waug_athlete_statistics_v1(uuid,uuid,uuid) to anon,authenticated;
grant execute on function public.waug_record_match_event_v1(text,jsonb,integer,uuid,text,text) to authenticated;
