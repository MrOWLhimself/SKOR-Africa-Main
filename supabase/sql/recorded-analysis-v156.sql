-- Separate partial paper observations from verified statistics and appearance records.
create or replace function private.recorded_match_analysis_v156(p_match_id text) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare allowed boolean; result jsonb;
begin
 select private.phase4_can_generate_document(m.tournament_id,m.id) into allowed from public.matches m where m.id=p_match_id;
 if auth.uid() is null or not coalesce(allowed,false) then return '[]'::jsonb; end if;
 select coalesce(jsonb_agg(jsonb_build_object(
  'id',r.id,'team_id',r.team_id,'player_name',r.player_name,
  'coverage',jsonb_build_object('post_match_analysis',true,'paper_sheet_import',jsonb_build_object('document_reference',r.coverage#>>'{paper_sheet_import,document_reference}')),
  'shots',r.shots,'shots_on_target',r.shots_on_target,'key_passes',r.key_passes,'big_chances_created',r.big_chances_created,
  'dribbles_completed',r.dribbles_completed,'tackles_won',r.tackles_won,'interceptions',r.interceptions,'clearances',r.clearances,'blocks',r.blocks,'goalkeeper_saves',r.goalkeeper_saves,'offsides',r.offsides,
  'crosses_completed',r.crosses_completed,'through_balls',r.through_balls,'recoveries',r.recoveries,'ground_duels_won',r.ground_duels_won,'aerial_duels_won',r.aerial_duels_won
 ) order by r.team_id,r.player_name),'[]'::jsonb) into result
 from public.player_match_records r
 where r.match_id=p_match_id and r.coverage->>'post_match_analysis'='true'
;
 return result;
end $$;
revoke all on function private.recorded_match_analysis_v156(text) from public,anon;
grant execute on function private.recorded_match_analysis_v156(text) to authenticated;
create or replace function public.recorded_match_analysis_v156(p_match_id text) returns jsonb
language sql stable security invoker set search_path='' as $$select private.recorded_match_analysis_v156(p_match_id)$$;
revoke all on function public.recorded_match_analysis_v156(text) from public,anon;
grant execute on function public.recorded_match_analysis_v156(text) to authenticated;
