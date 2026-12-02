-- Shared competitions may contain multiple category tournaments.
-- Live DDL applied as shared_competition_category_tournaments.
alter table public.game_sport_competitions drop constraint if exists game_sport_competitions_competition_id_key;
create index if not exists game_sport_competitions_competition_idx on public.game_sport_competitions(competition_id);
alter table public.competitions add column if not exists superseded_by_competition_id text references public.competitions(id);
do $$ begin
if not exists(select 1 from pg_constraint where conname='competition_not_self_superseded' and conrelid='public.competitions'::regclass) then
alter table public.competitions add constraint competition_not_self_superseded check(superseded_by_competition_id is null or superseded_by_competition_id<>id);
end if; end $$;
create index if not exists competitions_superseded_idx on public.competitions(superseded_by_competition_id) where superseded_by_competition_id is not null;
