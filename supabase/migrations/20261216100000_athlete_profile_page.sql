-- v366: the rebuilt player page (/athlete/<slug>) loads everything in one call.
-- public.athlete_profile(p_ref) returns skor_player_page (profile, totals, form, honours: same privacy rules)
-- plus every match with links and minutes, career by competition with goalkeeper and discipline columns,
-- honours with their season, the analysis dataset, a team timeline, follower count and tagged news.

-- Player privacy and display settings. Students choose these on the Manage screen.
alter table public.player_profiles
  add column if not exists show_age boolean not null default false,
  add column if not exists search_hidden boolean not null default false,
  add column if not exists cv_enabled boolean not null default true,
  add column if not exists cutout_url text;

-- Every edit to a player profile is logged: who changed which fields, and when.
create table if not exists public.player_profile_edits (
  id bigint generated always as identity primary key,
  profile_id text not null,
  edited_by uuid,
  changed jsonb not null,
  created_at timestamptz not null default now()
);
create index if not exists player_profile_edits_profile on public.player_profile_edits (profile_id, created_at desc);
alter table public.player_profile_edits enable row level security;
drop policy if exists player_profile_edits_admin_read on public.player_profile_edits;
create policy player_profile_edits_admin_read on public.player_profile_edits for select to authenticated
  using (private.current_user_is_admin());

create or replace function private.log_player_profile_edit()
returns trigger language plpgsql security definer set search_path to '' as $$
declare diff jsonb;
begin
  select coalesce(jsonb_object_agg(n.key, jsonb_build_object('from', o.value, 'to', n.value)), '{}'::jsonb) into diff
  from jsonb_each(to_jsonb(new)) n join jsonb_each(to_jsonb(old)) o using (key)
  where n.value is distinct from o.value and n.key not in ('updated_at', 'profile_completeness', 'average_rating', 'career_goals',
    'career_assists', 'career_yellow_cards', 'career_red_cards', 'career_own_goals', 'career_appearances', 'motm_awards', 'last_verified_at');
  if diff <> '{}'::jsonb then
    insert into public.player_profile_edits (profile_id, edited_by, changed) values (new.id::text, auth.uid(), diff);
  end if;
  return new;
end $$;
drop trigger if exists trg_90_log_player_profile_edit on public.player_profiles;
create trigger trg_90_log_player_profile_edit after update on public.player_profiles
  for each row execute function private.log_player_profile_edit();

-- Display form of a person's name: all-lowercase or all-capitals words get a capital first letter
-- ("Sulaimon Kareem olashile" -> "Sulaimon Kareem Olashile"); mixed-case words (McDonald) are kept.
create or replace function public.display_person_name(p_name text)
returns text language sql immutable set search_path to '' as $$
  select nullif(string_agg(
    case when w = lower(w) or w = upper(w) then initcap(w) else w end, ' ' order by i), '')
  from unnest(regexp_split_to_array(regexp_replace(trim(coalesce(p_name, '')), '\s+', ' ', 'g'), ' ')) with ordinality as x(w, i)
$$;

create or replace function public.athlete_profile(p_ref text)
returns jsonb language plpgsql stable security definer set search_path to '' as $$
declare base jsonb; pid text; p public.player_profiles; res jsonb;
begin
  base := public.skor_player_page(p_ref);  -- raises 'Player not found' / 'This profile is private'
  pid := base->'profile'->>'id';
  select * into p from public.player_profiles where id::text = pid;

  with rec as (
    select r.*, m.match_date, m.match_time, m.home_team_id, m.away_team_id,
      coalesce(m.round_name, m.stage, m.group_name) round_label, t.name tournament_name, t.slug tournament_slug, t.start_date,
      case when r.team_id = m.home_team_id then m.home_score else m.away_score end gf,
      case when r.team_id = m.home_team_id then m.away_score else m.home_score end ga,
      case when r.team_id = m.home_team_id then m.away_team_name else m.home_team_name end opponent,
      case when r.team_id = m.home_team_id then m.away_team_id else m.home_team_id end opponent_id,
      coalesce(tm.name, case when r.team_id = m.home_team_id then m.home_team_name else m.away_team_name end) team_name,
      c.slug club_slug,
      (select s.slug from public.match_public_slugs s where s.match_id = m.id and s.is_current limit 1) match_slug,
      coalesce(r.player_of_match, false) or exists (select 1 from public.match_player_awards a where a.match_id = m.id
        and a.award_type in ('motm', 'man_of_the_match', 'player_of_match')
        and (a.profile_id = pid or a.tournament_player_id = r.tournament_player_id::text)) is_motm
    from public.player_match_records r
    join public.matches m on m.id = r.match_id
    left join public.tournaments t on t.id = r.tournament_id
    left join public.teams tm on tm.id = r.team_id
    left join public.clubs c on c.id = tm.club_id
    where r.profile_id::text = pid
      and coalesce(r.appearance_confirmed, r.appearance, true)
      and lower(coalesce(m.status, '')) in ('completed', 'finished', 'ft', 'full time', 'ended')
  )
  select jsonb_build_object(
    'matches', coalesce((select jsonb_agg(jsonb_build_object(
        'match_id', match_id, 'slug', match_slug, 'date', match_date, 'opponent', opponent, 'opponent_id', opponent_id,
        'team', team_name, 'team_id', team_id, 'gf', gf, 'ga', ga,
        'res', case when gf > ga then 'W' when gf = ga then 'D' else 'L' end,
        'g', coalesce(goals, 0), 'a', coalesce(assists, 0), 'y', coalesce(yellow_cards, 0), 'r', coalesce(red_cards, 0),
        'og', coalesce(own_goals, 0), 'mins', minutes_played, 'start', is_starter, 'rating', rating, 'motm', is_motm,
        'saves', goalkeeper_saves, 'conceded', goals_conceded, 'cs', clean_sheet,
        'pens', coalesce(penalties_scored, 0), 'pens_missed', coalesce(penalties_missed, 0), 'pens_saved', coalesce(penalties_saved, 0),
        'tackles', tackles_won, 'round', round_label, 'tournament', tournament_name, 'tournament_id', tournament_id,
        'tournament_slug', tournament_slug) order by match_date desc nulls last, match_time desc nulls last) from rec), '[]'::jsonb),
    'career', coalesce((select jsonb_agg(c order by c->>'last' desc) from (
        select jsonb_build_object('tournament_id', tournament_id, 'tournament', max(tournament_name), 'tournament_slug', max(tournament_slug),
          'team', (array_agg(team_name order by match_date desc nulls last))[1], 'team_id', (array_agg(team_id order by match_date desc nulls last))[1],
          'club_slug', (array_agg(club_slug order by match_date desc nulls last))[1],
          'apps', count(distinct match_id), 'starts', count(*) filter (where coalesce(is_starter, false)),
          'g', coalesce(sum(goals), 0), 'a', coalesce(sum(assists), 0), 'y', coalesce(sum(yellow_cards), 0), 'r', coalesce(sum(red_cards), 0),
          'mins', coalesce(sum(minutes_played), 0), 'pens', coalesce(sum(penalties_scored), 0), 'pens_missed', coalesce(sum(penalties_missed), 0),
          'saves', coalesce(sum(goalkeeper_saves), 0), 'cs', count(*) filter (where coalesce(clean_sheet, false)),
          'conceded', coalesce(sum(goals_conceded), 0), 'pens_saved', coalesce(sum(penalties_saved), 0), 'tackles', sum(tackles_won),
          'rating_sum', sum(rating), 'rated', count(rating), 'motm', count(*) filter (where is_motm),
          'w', count(*) filter (where gf > ga), 'd', count(*) filter (where gf = ga), 'l', count(*) filter (where gf < ga),
          'first', min(match_date), 'last', max(match_date), 'year', extract(year from coalesce(min(start_date), min(match_date)))::int) c
        from rec group by tournament_id) q), '[]'::jsonb),
    'teams', coalesce((select jsonb_agg(x order by x->>'last' desc) from (
        select jsonb_build_object('team', max(team_name), 'team_id', team_id, 'club_slug', max(club_slug), 'apps', count(distinct match_id),
          'first', min(match_date), 'last', max(match_date)) x from rec group by team_id) q), '[]'::jsonb),
    'awards', coalesce((select jsonb_agg(h order by h->>'date' desc nulls last) from (
        select jsonb_build_object('kind', 'official', 'label', ta.label, 'value', ta.value_text, 'tournament', t.name, 'tournament_id', ta.tournament_id,
          'year', extract(year from coalesce(t.start_date, ta.created_at::date))::int, 'date', coalesce(t.end_date, t.start_date, ta.created_at::date)) h
        from public.tournament_awards ta left join public.tournaments t on t.id = ta.tournament_id
        where ta.profile_id::text = pid
        union all
        select jsonb_build_object('kind', 'motm', 'label', 'Man of the Match', 'value', 'v ' || opponent, 'tournament', tournament_name,
          'tournament_id', tournament_id, 'year', extract(year from match_date)::int, 'date', match_date, 'match_slug', coalesce(match_slug, match_id))
        from rec where is_motm
      ) hh), '[]'::jsonb),
    'best', (select jsonb_build_object('rating', rating, 'opponent', opponent, 'slug', coalesce(match_slug, match_id))
             from rec where rating is not null order by rating desc, match_date desc limit 1),
    'analysis', public.skor_player_analysis_profile(pid),
    'followers', (select count(*) from public.player_followers f where f.player_id::text = pid),
    'news', coalesce((select jsonb_agg(jsonb_build_object('slug', b.slug, 'title', b.title, 'cover', coalesce(b.cover_image, b.cover_image_url),
          'date', b.published_at, 'section', b.newsroom_section) order by b.published_at desc) from (
        select * from public.blog_posts b0 where lower(coalesce(b0.status, '')) = 'published' and b0.published_at <= now()
          and (b0.player_id::text = pid or b0.featured_player::text = pid
               or public.display_person_name(p.full_name) = any(coalesce(b0.tags, '{}'::text[])))
        order by b0.published_at desc limit 12) b), '[]'::jsonb),
    'settings', jsonb_build_object('show_age', p.show_age, 'search_hidden', p.search_hidden, 'cv_enabled', p.cv_enabled),
    'cutout', nullif(p.cutout_url, ''),
    'display_name', public.display_person_name(p.full_name),
    'institution', nullif(trim(coalesce(p.institution, '')), '')
  ) into res;

  -- Age only when the player chose to show it; contact details never leave this function.
  if not coalesce(p.show_age, false) then base := jsonb_set(base, '{profile,age}', 'null'::jsonb); end if;
  return base || res;
end $$;

revoke all on function public.athlete_profile(text) from public;
grant execute on function public.athlete_profile(text) to anon, authenticated;
grant execute on function public.display_person_name(text) to anon, authenticated;
