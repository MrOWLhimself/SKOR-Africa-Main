create or replace function public.get_public_competition_sync_status(p_tournament_id text)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(
    (
      select jsonb_build_object(
        'name', s.name,
        'status', s.status,
        'source_type', s.source_type,
        'last_sync_at', s.last_sync_at,
        'last_success_at', s.last_success_at,
        'next_sync_at', s.next_sync_at,
        'healthy', (s.status = 'ACTIVE' and s.last_error is null),
        'data_mode', 'SOURCE_DERIVED',
        'partnership_status', 'UNOFFICIAL'
      )
      from public.competition_sync_sources s
      where s.local_tournament_id = p_tournament_id
        and s.status in ('ACTIVE','PAUSED','ERROR')
      order by case when s.status='ACTIVE' then 0 else 1 end, s.updated_at desc
      limit 1
    ),
    jsonb_build_object(
      'status','UNCONFIGURED',
      'healthy',false,
      'data_mode','SOURCE_DERIVED',
      'partnership_status','UNOFFICIAL'
    )
  );
$$;
revoke all on function public.get_public_competition_sync_status(text) from public;
grant execute on function public.get_public_competition_sync_status(text) to anon, authenticated;
