begin;
create temp table matches(like public.matches including defaults);
create temp table player_match_records(like public.player_match_records including defaults);
create function pg_temp.phase4_can_generate_document(text,text) returns boolean language sql as $$select auth.uid()='11111111-1111-4111-8111-111111111111'::uuid$$;
do $test$
declare definition text; result jsonb;
begin
 definition:=pg_get_functiondef('private.recorded_match_analysis_v156(text)'::regprocedure);
 definition:=replace(replace(replace(definition,'private.recorded_match_analysis_v156','pg_temp.recorded_match_analysis_v156'),'private.phase4_can_generate_document','pg_temp.phase4_can_generate_document'),'public.','pg_temp.');execute definition;
 insert into pg_temp.matches(id,tournament_id) values('m','t');
 insert into pg_temp.player_match_records(record_key,match_id,player_name,team_id,coverage,shots,evidence_source) values('test','m','Example Player','h','{"post_match_analysis":true,"paper_sheet_import":{"document_reference":"TEST"}}',2,'team_sheet');
 perform set_config('request.jwt.claims','{"sub":"11111111-1111-4111-8111-111111111111"}',true);
 result:=pg_temp.recorded_match_analysis_v156('m');
 if jsonb_array_length(result)<>1 or result#>>'{0,shots}'<>'2' then raise exception 'Organizer must see saved observations';end if;
 if result->0 ? 'notes' or result->0 ? 'profile_id' then raise exception 'Projection exposes extra fields';end if;
 perform set_config('request.jwt.claims','{"sub":"22222222-2222-4222-8222-222222222222"}',true);
 if pg_temp.recorded_match_analysis_v156('m')<>'[]'::jsonb then raise exception 'Unrelated user must not see provisional observations';end if;
 perform set_config('request.jwt.claims','{}',true);
 if pg_temp.recorded_match_analysis_v156('m')<>'[]'::jsonb then raise exception 'Anonymous must not see provisional observations';end if;
end $test$;
rollback;
select 'PASS: organizer sees analysis, unrelated and anonymous denied, projection excludes private fields' result;
