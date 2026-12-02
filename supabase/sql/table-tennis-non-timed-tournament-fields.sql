-- Applied to production before importing the Table Tennis entries.
-- Adds Table Tennis to the existing non-timed sport exceptions; other sports unchanged.
alter table public.tournaments drop constraint tournaments_period_duration_minutes_check;
alter table public.tournaments add constraint tournaments_period_duration_minutes_check check ((period_duration_minutes between 1 and 120) or (lower(sport) in ('tennis','scrabble','table tennis','table-tennis') and period_duration_minutes=0));
alter table public.tournaments drop constraint tournaments_regulation_periods_check;
alter table public.tournaments add constraint tournaments_regulation_periods_check check ((regulation_periods between 1 and 8) or (lower(sport) in ('tennis','scrabble','table tennis','table-tennis') and regulation_periods=0));
