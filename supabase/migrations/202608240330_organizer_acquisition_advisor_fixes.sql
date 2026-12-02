drop function if exists public.track_organizer_campaign_click(text);

create or replace function public.increment_organizer_campaign_click(p_link_id uuid)
returns void language sql security invoker set search_path='' as $$
  update public.organizer_campaign_links set clicks=clicks+1,updated_at=now() where id=p_link_id and is_active=true;
$$;
revoke all on function public.increment_organizer_campaign_click(uuid) from public, anon, authenticated;
grant execute on function public.increment_organizer_campaign_click(uuid) to service_role;

alter function public.submit_match_lineup(text,text,jsonb) security invoker;

create index if not exists organizer_demo_requests_assigned_to_idx on public.organizer_demo_requests(assigned_to);
create index if not exists match_lineup_submissions_team_idx on public.match_lineup_submissions(team_id);
create index if not exists match_lineup_submissions_submitted_by_idx on public.match_lineup_submissions(submitted_by);
