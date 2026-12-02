-- SKOR Africa v71.12.2: restore compatibility for active match and athletics paths.

alter table public.player_match_records
  add column if not exists player_id text;

update public.player_match_records pmr
   set player_id = p.id
  from public.players p
 where pmr.player_id is null
   and pmr.profile_id is not null
   and p.profile_id = pmr.profile_id;

update public.player_match_records pmr
   set player_id = p.id
  from public.tournament_players tp
  join public.players p on p.profile_id = tp.profile_id
 where pmr.player_id is null
   and pmr.tournament_player_id = tp.id;

create index if not exists player_match_records_player_id_idx
  on public.player_match_records (player_id, match_id);

alter table public.championship_points_logs
  add column if not exists competition_id text;

update public.championship_points_logs cpl
   set competition_id = t.competition_id
  from public.tournaments t
 where cpl.competition_id is null
   and cpl.tournament_id = t.id;

create index if not exists championship_points_logs_competition_idx
  on public.championship_points_logs (competition_id, created_at desc);

grant execute on function private.current_user_is_admin() to authenticated;
grant select, insert, update on public.match_result_queries to authenticated;

comment on column public.player_match_records.player_id is
  'Compatibility link to public.players.id. Canonical match identity remains profile_id and tournament_player_id.';

comment on column public.championship_points_logs.competition_id is
  'Competition projection derived from tournament_id for competition-level reporting.';
