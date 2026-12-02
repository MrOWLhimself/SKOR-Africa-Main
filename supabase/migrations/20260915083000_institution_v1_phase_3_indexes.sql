-- Cover Phase 3 source joins, recalculation lookups and public history queries.
create index if not exists institution_recognition_comp_idx on public.institution_competition_recognition(competition_id) where competition_id is not null;
create index if not exists institution_recognition_tournament_idx on public.institution_competition_recognition(tournament_id) where tournament_id is not null;
create index if not exists institution_recognition_game_idx on public.institution_competition_recognition(game_id) where game_id is not null;
create index if not exists external_rep_game_institution_idx on public.institution_external_representations(game_institution_id) where game_institution_id is not null;
create index if not exists external_rep_game_idx on public.institution_external_representations(game_id) where game_id is not null;
create index if not exists external_rep_org_idx on public.institution_external_representations(sport_organization_id);
create index if not exists identity_reconciliation_person_idx on public.institution_identity_reconciliations(candidate_sport_person_id) where candidate_sport_person_id is not null;
create index if not exists identity_reconciliation_org_idx on public.institution_identity_reconciliations(candidate_sport_organization_id) where candidate_sport_organization_id is not null;
create index if not exists history_coverage_game_idx on public.sport_history_coverage(game_id) where game_id is not null;
create index if not exists history_coverage_sport_idx on public.sport_history_coverage(platform_sport_id) where platform_sport_id is not null;
create index if not exists recalculation_institution_idx on public.sport_historical_recalculation_runs(institution_id,created_at desc);
create index if not exists record_events_record_idx on public.sport_record_events(record_id) where record_id is not null;
create index if not exists record_events_competition_idx on public.sport_record_events(competition_id) where competition_id is not null;
create index if not exists record_events_tournament_idx on public.sport_record_events(tournament_id) where tournament_id is not null;
create index if not exists record_events_game_idx on public.sport_record_events(game_id) where game_id is not null;
create index if not exists record_events_supersedes_idx on public.sport_record_events(supersedes_event_id) where supersedes_event_id is not null;
create index if not exists record_events_superseded_by_idx on public.sport_record_events(superseded_by_event_id) where superseded_by_event_id is not null;
