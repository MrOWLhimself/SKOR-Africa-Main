create index if not exists idx_match_data_integrity_confirmed_by
  on public.match_data_integrity(confirmed_by)
  where confirmed_by is not null;

comment on function public.confirm_historical_match_data(text,text,text) is
  'Intentional authenticated SECURITY DEFINER RPC. It verifies tournament ownership or platform admin access before changing integrity status and never creates player statistics.';
