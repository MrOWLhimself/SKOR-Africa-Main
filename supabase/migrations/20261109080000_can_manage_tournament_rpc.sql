-- Lets the app ask whether the signed-in user can manage a tournament (co-organisers, competition owners, staff),
-- so Tournament Settings no longer sends co-organisers back to the overview.
create or replace function public.skor_can_manage_tournament(p_tournament_id text)
returns boolean language sql stable security definer set search_path to '' as $$
  select auth.uid() is not null and coalesce(private.can_manage_tournament(p_tournament_id), false)
$$;
revoke all on function public.skor_can_manage_tournament(text) from public, anon;
grant execute on function public.skor_can_manage_tournament(text) to authenticated;
