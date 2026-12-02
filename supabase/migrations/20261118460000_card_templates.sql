-- v298: share card designs (Part 1: full time, half time, match day, today's results).
-- Designs are drawn in the browser; the database keeps who may use them (SKOR admins, plus competitions an admin
-- switches on: IHFL Season 6 and the SKOR Africa XMAS CUP for now), each competition's default design per card type, colours and taglines,
-- and gives Card Studio the competition colour, banner and live (half-time) matches.

alter table public.share_card_settings add column if not exists templates_enabled boolean not null default false;
alter table public.share_card_settings add column if not exists templates jsonb not null default '{}'::jsonb;

insert into public.share_card_settings (tournament_id, templates_enabled)
select id, true from public.tournaments where id in ('f83b5470-8da8-4192-a4e1-da641a5fcd87', '4707b951-a18a-45e8-ae9b-f9f4dfe9d10b')  -- IHFL Season 6, SKOR Africa XMAS CUP
on conflict (tournament_id) do update set templates_enabled = true;

create or replace function public.skor_card_templates(p_tournament_id text) returns jsonb
language sql stable security definer set search_path to '' as $$
  select jsonb_build_object(
    'enabled', coalesce(public.is_admin(), false) or coalesce(s.templates_enabled, false),
    'switched_on', coalesce(s.templates_enabled, false),
    'is_admin', coalesce(public.is_admin(), false),
    'can_manage', coalesce(public.is_admin(), false) or coalesce(public.skor_can_manage_tournament(p_tournament_id), false),
    'accent', coalesce(nullif(t.accent_color, ''), '#BFFE00'),
    'banner', t.banner_url,
    'logo', coalesce(t.logo_url, c.logo_url),
    'templates', coalesce(s.templates, '{}'::jsonb),
    'live', coalesce((select jsonb_agg(jsonb_build_object('id', m.id, 'home', m.home_team_name, 'away', m.away_team_name, 'home_id', m.home_team_id, 'away_id', m.away_team_id,
        'home_score', coalesce(m.home_score, 0), 'away_score', coalesce(m.away_score, 0), 'period', m.match_period, 'status', m.status,
        'round', coalesce(m.round_name, m.group_name, m.stage), 'time', m.match_time, 'venue', m.venue, 'date', m.match_date,
        'home_logo', (select tm.logo_url from public.teams tm where tm.id = m.home_team_id), 'away_logo', (select tm.logo_url from public.teams tm where tm.id = m.away_team_id),
        'goals', coalesce((select jsonb_agg(jsonb_build_object('side', case when (e.team_id = m.home_team_id) <> (lower(e.event_type) = 'own_goal') then 'home' else 'away' end,
            'player', coalesce(e.player_name, 'Goal') || case when lower(e.event_type) = 'own_goal' then ' (OG)' when lower(e.event_type) = 'penalty_goal' then ' (P)' else '' end, 'minute', e.minute) order by e.minute nulls last)
          from public.match_events e where e.match_id = m.id and lower(e.event_type) in ('goal', 'penalty_goal', 'own_goal')), '[]'::jsonb)) order by m.match_time nulls last, m.id)
      from public.matches m where m.tournament_id = p_tournament_id and m.match_date between current_date - 1 and current_date
        and (lower(coalesce(m.status, '')) in ('live', 'in_progress', 'half_time') or m.match_period in ('FIRST_HALF', 'HALF_TIME', 'SECOND_HALF'))
        and lower(coalesce(m.status, '')) not in ('completed', 'cancelled')), '[]'::jsonb))
  from public.tournaments t left join public.competitions c on c.id = t.competition_id
  left join public.share_card_settings s on s.tournament_id = t.id
  where t.id = p_tournament_id;
$$;

-- Organiser or admin: default design per card type, colours, taglines. Only where designs are switched on.
create or replace function public.skor_card_templates_save(p_tournament_id text, p_templates jsonb) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare v jsonb; k text;
begin
  if not (coalesce(public.is_admin(), false) or coalesce(public.skor_can_manage_tournament(p_tournament_id), false)) then raise exception 'Only the organiser can change card designs'; end if;
  if not (coalesce(public.is_admin(), false) or exists (select 1 from public.share_card_settings where tournament_id = p_tournament_id and templates_enabled)) then
    raise exception 'Card designs are not switched on for this competition yet';
  end if;
  v := jsonb_build_object('defaults', '{}'::jsonb, 'taglines', '{}'::jsonb,
    'palette', case when p_templates->>'palette' in ('skor', 'grey_lime', 'mono', 'comp_dark', 'comp_grey', 'comp_light') then p_templates->>'palette' else 'skor' end);
  foreach k in array array['full_time', 'half_time', 'matchday', 'results', 'fixtures', 'lineup', 'squad', 'table'] loop
    if p_templates->'defaults'->>k ~ '^[a-z_]{2,30}$' then v := jsonb_set(v, array['defaults', k], to_jsonb(p_templates->'defaults'->>k)); end if;
    if nullif(trim(p_templates->'taglines'->>k), '') is not null then v := jsonb_set(v, array['taglines', k], to_jsonb(left(trim(p_templates->'taglines'->>k), 80))); end if;
  end loop;
  insert into public.share_card_settings (tournament_id, templates, updated_by, updated_at) values (p_tournament_id, v, auth.uid(), now())
  on conflict (tournament_id) do update set templates = excluded.templates, updated_by = excluded.updated_by, updated_at = now();
  return public.skor_card_templates(p_tournament_id);
end $$;

-- SKOR admins switch the designs on or off for a competition.
create or replace function public.skor_card_templates_enable(p_tournament_id text, p_on boolean) returns jsonb
language plpgsql security definer set search_path to '' as $$
begin
  if not coalesce(public.is_admin(), false) then raise exception 'SKOR admins only'; end if;
  insert into public.share_card_settings (tournament_id, templates_enabled, updated_by, updated_at) values (p_tournament_id, coalesce(p_on, false), auth.uid(), now())
  on conflict (tournament_id) do update set templates_enabled = coalesce(p_on, false), updated_by = auth.uid(), updated_at = now();
  return public.skor_card_templates(p_tournament_id);
end $$;

grant execute on function public.skor_card_templates(text) to anon, authenticated;
grant execute on function public.skor_card_templates_save(text, jsonb), public.skor_card_templates_enable(text, boolean) to authenticated;
revoke execute on function public.skor_card_templates_save(text, jsonb), public.skor_card_templates_enable(text, boolean) from anon;
