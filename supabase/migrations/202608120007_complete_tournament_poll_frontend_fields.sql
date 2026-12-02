alter table public.tournament_polls
  add column if not exists show_results boolean not null default true,
  add column if not exists player_selection text,
  add column if not exists selected_player_ids jsonb not null default '[]'::jsonb;
