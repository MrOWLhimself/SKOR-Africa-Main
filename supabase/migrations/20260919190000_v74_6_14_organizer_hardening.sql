-- V74.6.14: organizer hardening and canonical discipline projection.
-- Additive only. Existing match/event engines remain authoritative.
create table if not exists public.player_discipline_status (
  id uuid primary key default gen_random_uuid(),
  tournament_id text not null,
  player_id text not null,
  team_id text,
  yellow_cards integer not null default 0,
  red_cards integer not null default 0,
  suspension_matches integer not null default 0,
  suspension_served integer not null default 0,
  reason text,
  updated_at timestamptz not null default now(),
  unique (tournament_id, player_id)
);
create index if not exists idx_player_discipline_tournament on public.player_discipline_status(tournament_id);
create index if not exists idx_player_discipline_team on public.player_discipline_status(team_id);

create or replace function public.refresh_player_discipline_status(p_tournament_id text)
returns integer language plpgsql security definer set search_path=public as $$
declare affected integer := 0;
begin
  delete from public.player_discipline_status where tournament_id=p_tournament_id;
  insert into public.player_discipline_status(tournament_id,player_id,team_id,yellow_cards,red_cards,suspension_matches,reason)
  select p_tournament_id,
         coalesce(nullif(e.player_id,''), nullif(e.profile_id,''), lower(trim(e.player_name))) as player_id,
         max(e.team_id),
         count(*) filter (where lower(e.event_type) in ('yellow_card','yellow')),
         count(*) filter (where lower(e.event_type) in ('red_card','red','second_yellow_red')),
         case
           when count(*) filter (where lower(e.event_type) in ('red_card','red','second_yellow_red')) > 0 then 1
           when count(*) filter (where lower(e.event_type) in ('yellow_card','yellow')) >= 2 then 1
           else 0
         end,
         case
           when count(*) filter (where lower(e.event_type) in ('red_card','red','second_yellow_red')) > 0 then 'Red card'
           when count(*) filter (where lower(e.event_type) in ('yellow_card','yellow')) >= 2 then 'Yellow-card accumulation'
           else null
         end
  from public.match_events e
  where e.tournament_id=p_tournament_id
    and lower(e.event_type) in ('yellow_card','yellow','red_card','red','second_yellow_red')
    and coalesce(nullif(e.player_id,''), nullif(e.profile_id,''), nullif(lower(trim(e.player_name)),'')) is not null
  group by coalesce(nullif(e.player_id,''), nullif(e.profile_id,''), lower(trim(e.player_name)));
  get diagnostics affected = row_count;
  return affected;
end $$;

grant execute on function public.refresh_player_discipline_status(text) to authenticated;
notify pgrst, 'reload schema';
