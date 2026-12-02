-- Compatibility fields used by the deployed RegisterTeamDialog, club conversion and invite approval.
-- Additive only: no registration, ownership, payment or RLS data is rewritten.
set lock_timeout='5s';
alter table public.teams add column if not exists registration_kind text default 'tournament_registration';
alter table public.clubs
 add column if not exists registration_kind text default 'club',
 add column if not exists manager_user_id text,
 add column if not exists captain_whatsapp text;
alter table public.season_clubs
 add column if not exists season_manager_id text,
 add column if not exists season_manager_email text,
 add column if not exists season_coach_name text,
 add column if not exists payment_status text default 'pending',
 add column if not exists amount_due_kobo integer default 0,
 add column if not exists amount_paid_kobo integer default 0;
alter table public.standings add column if not exists club_id text;
notify pgrst,'reload schema';
