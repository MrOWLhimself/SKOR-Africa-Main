-- Finalize Area Stage after legacy match triggers have completed.
update public.standings
set stage_id='1xcup-2026-qualifying', stage_type='area'
where tournament_id='1xcup-2026-tournament' and stage_id is null;

insert into public.competition_standings_snapshots(tournament_id,competition_id,season_id,stage_id,team_id,club_id,snapshot,source)
select s.tournament_id,s.competition_id,s.season_id,s.stage_id,s.team_id,t.club_id,to_jsonb(s),'v72.9_area_stage_final_snapshot'
from public.standings s left join public.teams t on t.id=s.team_id
where s.tournament_id='1xcup-2026-tournament' and s.stage_id='1xcup-2026-qualifying'
on conflict(stage_id,team_id) do update set snapshot=excluded.snapshot,frozen_at=now(),source=excluded.source;

insert into public.competition_team_progression(tournament_id,competition_id,season_id,team_id,club_id,stage_id,stage_status,entered_at,exited_at,metadata)
select s.tournament_id,s.competition_id,s.season_id,s.team_id,t.club_id,s.stage_id,'active',now(),now(),jsonb_build_object('source','v72.9_area_stage_history')
from public.standings s left join public.teams t on t.id=s.team_id
where s.tournament_id='1xcup-2026-tournament' and s.stage_id='1xcup-2026-qualifying'
on conflict(tournament_id,team_id,stage_id) do update set updated_at=now();
