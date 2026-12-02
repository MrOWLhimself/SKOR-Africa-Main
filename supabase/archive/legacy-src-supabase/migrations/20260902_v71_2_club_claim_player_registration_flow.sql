alter table public.club_claims
  add column if not exists source_tournament_id text,
  add column if not exists source_competition_id text,
  add column if not exists approval_route text not null default 'skor_admin',
  add column if not exists reviewed_by text,
  add column if not exists reviewed_at timestamptz,
  add column if not exists review_source text;

create index if not exists club_claims_source_tournament_status_idx
  on public.club_claims (source_tournament_id, status, created_at desc)
  where source_tournament_id is not null;

create index if not exists club_claims_source_competition_status_idx
  on public.club_claims (source_competition_id, status, created_at desc)
  where source_competition_id is not null;

-- Tournament organizers can review only claims routed through tournaments/competitions they manage.
drop policy if exists club_claims_tournament_organizer_read on public.club_claims;
create policy club_claims_tournament_organizer_read
on public.club_claims for select
to authenticated
using (
  (source_tournament_id is not null and private.can_manage_tournament(source_tournament_id))
  or (source_competition_id is not null and private.can_manage_competition(source_competition_id))
  or claimant_user_id = (select auth.uid())::text
  or claimant_email = (select auth.jwt() ->> 'email')
  or (select private.current_user_is_admin())
);

drop policy if exists club_claims_tournament_organizer_update on public.club_claims;
create policy club_claims_tournament_organizer_update
on public.club_claims for update
to authenticated
using (
  (source_tournament_id is not null and private.can_manage_tournament(source_tournament_id))
  or (source_competition_id is not null and private.can_manage_competition(source_competition_id))
  or (select private.current_user_is_admin())
)
with check (
  (source_tournament_id is not null and private.can_manage_tournament(source_tournament_id))
  or (source_competition_id is not null and private.can_manage_competition(source_competition_id))
  or (select private.current_user_is_admin())
);

-- Enforce one active club representation per permanent profile in the same tournament.
-- A trigger is used instead of a new unique index so historical duplicate rows do not make this migration fail.
create or replace function private.guard_tournament_player_single_club()
returns trigger
language plpgsql
as $$
begin
  if new.profile_id is null then
    return new;
  end if;

  if coalesce(new.status, '') in ('rejected','declined','released') then
    return new;
  end if;

  if new.tournament_id is not null and new.tournament_id <> '' then
    if exists (
      select 1
      from public.tournament_players tp
      where tp.id <> coalesce(new.id, '')
        and tp.tournament_id = new.tournament_id
        and tp.profile_id = new.profile_id
        and coalesce(tp.status, '') not in ('rejected','declined','released')
        and coalesce(tp.club_id, '') <> coalesce(new.club_id, '')
    ) then
      raise exception 'Player is already registered to another club in this tournament';
    end if;
  elsif new.competition_id is not null and new.competition_id <> '' then
    if exists (
      select 1
      from public.tournament_players tp
      where tp.id <> coalesce(new.id, '')
        and (tp.tournament_id is null or tp.tournament_id = '')
        and tp.competition_id = new.competition_id
        and tp.profile_id = new.profile_id
        and coalesce(tp.status, '') not in ('rejected','declined','released')
        and coalesce(tp.club_id, '') <> coalesce(new.club_id, '')
    ) then
      raise exception 'Player is already registered to another club in this competition';
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists trg_tournament_player_single_club on public.tournament_players;
create trigger trg_tournament_player_single_club
before insert or update of tournament_id, competition_id, profile_id, club_id, status
on public.tournament_players
for each row execute function private.guard_tournament_player_single_club();
