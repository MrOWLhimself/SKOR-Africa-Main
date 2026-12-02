alter table public.tournaments
  add column if not exists attachments jsonb not null default '[]'::jsonb;
