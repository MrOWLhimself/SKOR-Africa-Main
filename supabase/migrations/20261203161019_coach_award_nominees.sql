create or replace function public.skor_coach_award_nominees(p_tournament_id text)
returns jsonb
language plpgsql stable security definer set search_path to ''
as $$
begin
  if auth.uid() is null or not (
    coalesce(public.is_admin(), false)
    or coalesce(public.skor_can_manage_tournament(p_tournament_id), false)
  ) then
    raise exception 'Competition organiser access required' using errcode = '42501';
  end if;

  return (
    select coalesce(jsonb_agg(jsonb_build_object(
      'id', l.id,
      'coach_id', c.id,
      'display_name', c.display_name,
      'team_id', t.id,
      'team', t.name,
      'role', l.role,
      'photo_url', case when c.is_public is true then c.photo_url end
    ) order by c.display_name, t.name, l.id), '[]'::jsonb)
    from public.coach_team_links l
    join public.coach_profiles c on c.id = l.coach_id
    join public.teams t on t.id = l.team_id
    where t.tournament_id = p_tournament_id
      and l.status = 'approved'
      and nullif(btrim(c.display_name), '') is not null
  );
end;
$$;

revoke all on function public.skor_coach_award_nominees(text) from public, anon;
grant execute on function public.skor_coach_award_nominees(text) to authenticated;
