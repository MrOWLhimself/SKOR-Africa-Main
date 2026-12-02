begin;
create function pg_temp.assert_true(ok boolean,message text) returns void language plpgsql as $$begin if ok is distinct from true then raise exception 'ASSERT: %',message;end if;end$$;
select set_config('request.jwt.claims','{"sub":"2593fc42-5ce1-47fa-a32f-4a1b588d8f5b","role":"authenticated"}',true);
do $$declare r record;payload jsonb;result jsonb;s public.game_sports%rowtype;n int:=0;begin
 for r in select p.slug,p.name,profile.id,profile.competition_format,profile.scoring_mode from public.sport_rule_profiles profile join public.platform_sports p on p.id=profile.platform_sport_id join public.sport_engines engine on engine.id=profile.engine_id where profile.slug='platform-default' and profile.status='active' and p.is_active and profile.competition_format<>'configurable' and engine.lifecycle_status in('operator_partial','staging_verified','production_verified') loop
 payload:=jsonb_build_object('name','QA Matrix '||r.name,'slug','qa-matrix-'||r.slug,'profile_id',r.id,'format',case when r.competition_format='league_or_knockout' then 'knockout' else r.competition_format end,'category','open','rules_confirmed',true);
 -- QA table points are explicit test configuration, not WAUG competition rules.
 if r.competition_format in('group_knockout','round_robin') and r.scoring_mode<>'sets' then payload:=payload||jsonb_build_object('points_win',3,'points_draw',1,'points_loss',0);end if;
 result:=public.waug_create_competition_v1(payload);select * into s from public.game_sports where id=(result->>'sport_id')::uuid;
 perform pg_temp.assert_true(s.engine_binding_id is not null and s.rule_profile_id is not null and s.competition_id is not null and s.tournament_id is not null,'Sport must have a shared Games/competition/tournament/engine chain: '||r.slug);
 perform pg_temp.assert_true(exists(select 1 from public.sport_engine_bindings where context_type='game_sport' and context_id=s.id::text and game_sport_id=s.id and competition_id=s.competition_id),'Canonical engine binding: '||r.slug);
 n:=n+1;
 end loop;
 raise notice 'PASS % available explicit programme profiles; this certifies setup linkage, not specialised scoring certification',n;
end$$;
select 'PASS: every available explicit reference profile creates a linked multi-sport programme' result;
rollback;
