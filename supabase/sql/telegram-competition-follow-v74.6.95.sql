-- Persistent competition and Games follows. Existing tournament/team/club/player follows remain valid.
alter table public.telegram_subscribers add column if not exists competition_id text references public.competitions(id) on delete cascade;
alter table public.telegram_subscribers add column if not exists game_id uuid references public.multi_sport_games(id) on delete cascade;
create unique index if not exists telegram_sub_unique_competition on public.telegram_subscribers(chat_id,competition_id) where competition_id is not null;
create unique index if not exists telegram_sub_unique_game on public.telegram_subscribers(chat_id,game_id) where game_id is not null;
create index if not exists telegram_subscribers_competition_idx on public.telegram_subscribers(competition_id) where competition_id is not null;
create index if not exists telegram_subscribers_game_idx on public.telegram_subscribers(game_id) where game_id is not null;
-- Telegram identity can only be established by the validated bot webhook, not a browser insert.
create unique index if not exists game_notification_global_chat_unique on public.game_notification_subscribers(game_id,chat_id) where sport_id is null and institution_id is null and athlete_id is null;
