-- Full time is the approval: when a match reaches full time its result is confirmed and verified automatically,
-- so final documents, reports and records no longer wait for a separate verification step.
-- Competitions that have explicitly switched on sign-offs (tournament_verification_settings with a required
-- analyst/referee/commissioner/organiser sign-off) keep the manual review. WAUG Games results are untouched.

create or replace function private.is_full_time_status(p_status text)
returns boolean language sql immutable set search_path to '' as $$
  select lower(coalesce(p_status, '')) in ('completed','finished','full time','full-time','full_time','ft','ended','closed')
$$;

create or replace function private.requires_manual_verification(p_tournament_id text)
returns boolean language sql stable security definer set search_path to '' as $$
  select exists (
    select 1 from public.tournament_verification_settings s
    where s.tournament_id = p_tournament_id
      and (s.require_analyst_signoff or s.require_referee_signoff or s.require_commissioner_signoff or s.require_organizer_signoff)
  )
$$;

-- BEFORE: confirm the final score on the row itself.
create or replace function private.confirm_score_at_full_time()
returns trigger language plpgsql security definer set search_path to '' as $$
begin
  if new.waug_event_id is not null then return new; end if;
  if private.is_full_time_status(new.status)
     and (tg_op = 'INSERT' or not private.is_full_time_status(old.status)
          or new.home_score is distinct from old.home_score or new.away_score is distinct from old.away_score)
     and upper(coalesce(new.final_score_confirmation_status, '')) not in ('CONFIRMED', 'PUBLISHED')
     and not private.requires_manual_verification(new.tournament_id) then
    new.final_score_confirmation_status := 'CONFIRMED';
    new.final_score_confirmed_at := coalesce(new.final_score_confirmed_at, now());
    new.final_score_confirmed_by := coalesce(new.final_score_confirmed_by, auth.uid());
  end if;
  return new;
end $$;

drop trigger if exists trg_zz_confirm_score_at_full_time on public.matches;
create trigger trg_zz_confirm_score_at_full_time before insert or update of status, home_score, away_score on public.matches
  for each row execute function private.confirm_score_at_full_time();

-- AFTER: mark the match verified.
create or replace function private.auto_verify_full_time()
returns trigger language plpgsql security definer set search_path to '' as $$
begin
  if new.waug_event_id is not null or not private.is_full_time_status(new.status) then return null; end if;
  if tg_op = 'UPDATE' and private.is_full_time_status(old.status)
     and new.home_score is not distinct from old.home_score and new.away_score is not distinct from old.away_score then
    return null;
  end if;
  if private.requires_manual_verification(new.tournament_id) then return null; end if;
  insert into public.match_verifications as v (match_id, tournament_id, competition_id, verification_status, organizer_review_status,
      official_events_verified, verification_started_at, verified_at, verified_by, notes)
  values (new.id, new.tournament_id, new.competition_id, 'VERIFIED', 'APPROVED', true, now(), now(), auth.uid(), 'Approved automatically at full time')
  on conflict (match_id) do update set
    verification_status = 'VERIFIED', organizer_review_status = 'APPROVED', official_events_verified = true,
    verified_at = now(), verified_by = coalesce(auth.uid(), v.verified_by),
    notes = 'Approved automatically at full time', updated_at = now()
  where v.verification_status not in ('PUBLISHED', 'VERIFIED');
  return null;
end $$;

drop trigger if exists trg_zz_auto_verify_full_time on public.matches;
create trigger trg_zz_auto_verify_full_time after insert or update of status, home_score, away_score on public.matches
  for each row execute function private.auto_verify_full_time();

-- Backfill: every finished match without a verification record (inserts only; match rows are not touched).
insert into public.match_verifications (match_id, tournament_id, competition_id, verification_status, organizer_review_status,
    official_events_verified, verification_started_at, verified_at, notes)
select m.id, m.tournament_id, m.competition_id, 'VERIFIED', 'APPROVED', true, now(), now(), 'Approved automatically at full time (backfill)'
from public.matches m
where m.waug_event_id is null
  and private.is_full_time_status(m.status)
  and not private.requires_manual_verification(m.tournament_id)
on conflict (match_id) do nothing;

-- Check: finished matches still without verification (expect only the manual-sign-off competitions).
select t.name, count(*) unverified
from public.matches m join public.tournaments t on t.id = m.tournament_id
where m.waug_event_id is null and private.is_full_time_status(m.status)
  and not exists (select 1 from public.match_verifications v where v.match_id = m.id and v.verification_status in ('VERIFIED','PUBLISHED'))
group by 1 order by 2 desc;
