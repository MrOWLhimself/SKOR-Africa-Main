alter view public.fan_xp_totals set (security_invoker = true);
alter view public.club_fan_xp_totals set (security_invoker = true);
revoke all on public.fan_xp_totals, public.club_fan_xp_totals from anon;
grant select on public.fan_xp_totals, public.club_fan_xp_totals to authenticated;
