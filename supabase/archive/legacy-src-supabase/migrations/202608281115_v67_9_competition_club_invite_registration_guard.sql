-- V67.9 Competition -> Club invitation onboarding guard.
-- The invitation URL is a discovery/onboarding link, not an authorization token.
-- Authorization remains authenticated club management + organizer review.
create unique index if not exists team_registrations_one_club_per_competition_idx
  on public.team_registrations (competition_id, club_id)
  where competition_id is not null and club_id is not null;

create index if not exists team_registrations_pending_competition_idx
  on public.team_registrations (competition_id, registration_status, created_at desc)
  where competition_id is not null;
