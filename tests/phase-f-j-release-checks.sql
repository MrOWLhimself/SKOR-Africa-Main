-- SKOR Africa V67.0 read-only production checks.
-- Run after applying 202608280700_v67_phase_f_j_production_hardening.sql.

-- F: no canonical player should appear more than once per match.
select match_id,coalesce(tournament_player_id,profile_id,player_name) player_key,count(*) rows
from public.canonical_player_match_records
group by 1,2 having count(*)>1;

-- F: detect matches where legacy + Phase 8 duplicates coexist. These are allowed historically,
-- but canonical projection must collapse them.
select match_id,tournament_player_id,count(*) raw_rows,
       count(*) filter(where evidence_source='phase8_derived') phase8_rows
from public.player_match_records
where tournament_player_id is not null
group by 1,2 having count(*)>1
order by raw_rows desc;

-- G: official rating summary should contain only players with at least one verified/published source match.
select s.tournament_id,s.tournament_player_id,s.rated_appearances
from public.competition_player_rating_summary s
where s.rated_appearances<0;

-- H: statistics marked CURRENT but source counts changed. Expected zero rows.
select s.match_id,s.official_event_count_used,s.analysis_event_count_used,
  (select count(*) from public.match_events e where e.match_id=s.match_id and private.event_is_verified(e.status)) current_official,
  (select count(*) from public.match_analysis_events a where a.match_id=s.match_id and a.deleted_at is null) current_analysis
from public.match_statistics_state s
where s.calculation_status='CURRENT' and (
  s.official_event_count_used is distinct from (select count(*) from public.match_events e where e.match_id=s.match_id and private.event_is_verified(e.status))
  or s.analysis_event_count_used is distinct from (select count(*) from public.match_analysis_events a where a.match_id=s.match_id and a.deleted_at is null)
);

-- G/H: current ratings whose exact Phase 8 dependency no longer matches. Expected zero rows on a reconciled system.
select r.match_id,r.tournament_player_id,r.status,r.stats_calculation_version,r.stats_calculated_at,
       p.calculation_version canonical_version,p.last_calculated_at canonical_calculated_at
from public.player_match_ratings r
join public.canonical_player_match_records p on p.match_id=r.match_id and p.tournament_player_id=r.tournament_player_id
where r.status='CURRENT' and (
  r.stats_calculation_version is distinct from p.calculation_version
  or r.stats_calculated_at is distinct from p.last_calculated_at
);

-- I: current documents that are not actually finalized. Expected zero rows after migration cleanup/finalization.
select id,match_id,document_type,version,storage_path,status,storage_ready
from public.official_documents
where status='CURRENT' and not storage_ready;

-- I: published documents must be storage-ready. Expected zero rows.
select id,match_id,document_type,version,publication_status,storage_ready
from public.official_documents
where publication_status='PUBLIC' and not storage_ready;
