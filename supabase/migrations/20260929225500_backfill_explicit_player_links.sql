-- Idempotent backfill of exact IDs. Never assign by name.
update public.match_events e set profile_id=tp.profile_id
from public.tournament_players tp
where e.profile_id is null and e.player_id=tp.id and tp.profile_id is not null
  and e.team_id=tp.team_id and e.tournament_id=tp.tournament_id;

update public.match_events e set profile_id=p.id
from public.player_profiles p
where e.profile_id is null and e.player_id=p.id;

update public.player_match_records r set profile_id=tp.profile_id,updated_at=now()
from public.tournament_players tp
where r.profile_id is null and r.tournament_player_id=tp.id and tp.profile_id is not null
  and r.team_id=tp.team_id;
