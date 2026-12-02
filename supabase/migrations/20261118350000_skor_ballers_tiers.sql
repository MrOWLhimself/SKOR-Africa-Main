-- SKOR Ballers (formerly Street Set): three levels for groups.
--   open  = Ballers        (any group, self-serve)
--   stars = Ballers Stars  (celebrity, influencer and charity games; verified by SKOR)
--   elite = Ballers Elite  (ex-pros, executives, private member groups; verified by SKOR)
-- Only SKOR admins set the level, the verified badge and featured placement.

alter table public.street_sets add column if not exists tier text not null default 'open';
alter table public.street_sets drop constraint if exists street_sets_tier_check;
alter table public.street_sets add constraint street_sets_tier_check check (tier in ('open', 'stars', 'elite'));
alter table public.street_sets add column if not exists verified boolean not null default false;
alter table public.street_sets add column if not exists featured boolean not null default false;

create or replace function public.street_list_sets(p_mine boolean default false, p_search text default null) returns jsonb
language sql stable security definer set search_path to '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'slug', s.slug, 'name', s.name, 'location', s.location_name, 'day', s.playing_day, 'time', s.start_time,
           'team_size', s.team_size, 'members', (select count(*) from public.street_set_members m where m.set_id = s.id and m.status = 'active'),
           'my_role', (select m.role from public.street_set_members m where m.set_id = s.id and m.user_id = auth.uid() and m.status = 'active'),
           'logo', s.logo_url, 'tier', s.tier, 'verified', s.verified, 'featured', s.featured,
           'matches', (select count(*) from public.street_matches mt join public.street_sessions ss on ss.id = mt.session_id where ss.set_id = s.id and mt.status = 'finalized'))
         order by s.featured desc, (s.tier <> 'open') desc, s.created_at desc), '[]'::jsonb)
  from public.street_sets s
  where s.status = 'active'
    and (case when p_mine then exists (select 1 from public.street_set_members m where m.set_id = s.id and m.user_id = auth.uid() and m.status in ('active', 'pending'))
         else s.visibility = 'public' or exists (select 1 from public.street_set_members m where m.set_id = s.id and m.user_id = auth.uid() and m.status = 'active') end)
    and (p_search is null or s.name ilike '%' || p_search || '%' or s.location_name ilike '%' || p_search || '%')
$$;

-- Level and badge for one group page (and whether the viewer is a SKOR admin who can change them).
create or replace function public.skor_ballers_badge(p_slug text) returns jsonb
language sql stable security definer set search_path to '' as $$
  select jsonb_build_object('id', s.id, 'tier', s.tier, 'verified', s.verified, 'featured', s.featured, 'is_platform_admin', coalesce(private.current_user_is_admin(), false))
  from public.street_sets s where s.slug = p_slug and s.status = 'active';
$$;

create or replace function public.skor_ballers_set_tier(p_set uuid, p_tier text, p_verified boolean default null, p_featured boolean default null) returns jsonb
language plpgsql security definer set search_path to '' as $$
begin
  if not coalesce(private.current_user_is_admin(), false) then raise exception 'Only SKOR admins can change the level'; end if;
  if p_tier not in ('open', 'stars', 'elite') then raise exception 'Unknown level'; end if;
  update public.street_sets set tier = p_tier, verified = coalesce(p_verified, verified), featured = coalesce(p_featured, featured), updated_at = now() where id = p_set;
  perform private.street_audit(p_set, null, 'tier_changed', jsonb_build_object('tier', p_tier, 'verified', p_verified, 'featured', p_featured));
  return jsonb_build_object('ok', true);
end $$;

-- Numbers for the landing page.
create or replace function public.skor_ballers_stats() returns jsonb
language sql stable security definer set search_path to '' as $$
  select jsonb_build_object(
    'groups', (select count(*) from public.street_sets where status = 'active'),
    'players', (select count(*) from public.street_set_members where status = 'active'),
    'games', (select count(*) from public.street_matches where status = 'finalized'),
    'goals', (select count(*) from public.street_match_events e join public.street_matches m on m.id = e.match_id where m.status = 'finalized' and not e.voided and e.event_type in ('goal', 'own_goal')));
$$;

grant execute on function public.skor_ballers_badge(text) to anon, authenticated;
grant execute on function public.skor_ballers_set_tier(uuid, text, boolean, boolean) to authenticated;
grant execute on function public.skor_ballers_stats() to anon, authenticated;
