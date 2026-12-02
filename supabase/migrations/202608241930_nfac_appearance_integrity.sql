-- A submitted lineup is evidence of selection, not proof of an appearance.
-- Only live or completed matches may confirm a player-match appearance.

create or replace function private.match_status_confirms_appearance(p_match_id text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(lower(trim(m.status)) in (
    'live', 'in progress', 'in_progress', 'ongoing',
    'completed', 'complete', 'finished', 'full time', 'full_time', 'ended'
  ), false)
  from public.matches m
  where m.id = p_match_id;
$$;

create or replace function private.enforce_player_appearance_match_status()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.evidence_source <> 'organizer_confirmation'
     and not coalesce(private.match_status_confirms_appearance(new.match_id), false) then
    new.appearance_confirmed := false;
  end if;
  return new;
end;
$$;

drop trigger if exists enforce_player_appearance_match_status on public.player_match_records;
create trigger enforce_player_appearance_match_status
before insert or update of match_id, appearance_confirmed, evidence_source
on public.player_match_records
for each row execute function private.enforce_player_appearance_match_status();

create or replace function private.refresh_player_appearance_totals()
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.tournament_players tp
  set appearances = coalesce((
    select count(distinct r.match_id)::integer
    from public.player_match_records r
    join public.matches m on m.id = r.match_id
    where r.tournament_player_id = tp.id
      and r.appearance_confirmed = true
      and r.verification_status <> 'disputed'
      and lower(trim(m.status)) in (
        'live', 'in progress', 'in_progress', 'ongoing',
        'completed', 'complete', 'finished', 'full time', 'full_time', 'ended'
      )
  ), 0);

  update public.player_profiles pp
  set career_appearances = coalesce((
      select count(distinct r.match_id)::integer
      from public.player_match_records r
      join public.matches m on m.id = r.match_id
      where r.profile_id = pp.id
        and r.appearance_confirmed = true
        and r.verification_status <> 'disputed'
        and lower(trim(m.status)) in (
          'live', 'in progress', 'in_progress', 'ongoing',
          'completed', 'complete', 'finished', 'full time', 'full_time', 'ended'
        )
    ), 0),
    updated_at = now();
end;
$$;

create or replace function private.sync_player_records_from_match_status()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.status is distinct from new.status then
    perform private.rebuild_player_match_records(new.id);
    perform private.refresh_player_appearance_totals();
  end if;
  return new;
end;
$$;

drop trigger if exists sync_player_records_from_match_status on public.matches;
create trigger sync_player_records_from_match_status
after update of status on public.matches
for each row execute function private.sync_player_records_from_match_status();

-- The live sync uses `confirmed`; older organizer tools use `approved`.
-- Both are verified evidence. Rejected and pending events never qualify.
do $$
declare
  v_definition text;
begin
  select pg_get_functiondef('private.rebuild_player_match_records(text)'::regprocedure)
  into v_definition;

  v_definition := replace(
    v_definition,
    '(e.status is null or e.status = ''approved'')',
    '(e.status is null or e.status in (''approved'',''confirmed'',''verified'',''published''))'
  );

  execute v_definition;
end;
$$;

-- Repair records already created from future NFAC lineups, then rebuild totals.
update public.player_match_records r
set appearance_confirmed = false,
    updated_at = now()
from public.matches m
where m.id = r.match_id
  and r.evidence_source <> 'organizer_confirmation'
  and lower(trim(m.status)) not in (
    'live', 'in progress', 'in_progress', 'ongoing',
    'completed', 'complete', 'finished', 'full time', 'full_time', 'ended'
  );

-- Rebuild every NFAC match once so event-only appearances and statistics are repaired.
do $$
declare
  r record;
begin
  for r in select id from public.matches where tournament_id = 'nfac-super-cup-2026'
  loop
    perform private.rebuild_player_match_records(r.id);
  end loop;
end;
$$;

select private.refresh_player_appearance_totals();

grant execute on function private.match_status_confirms_appearance(text) to authenticated, service_role;
